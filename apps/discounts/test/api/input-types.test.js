const { startServer, stopServer } = require("../../lib/server");
const { request } = require("../scripts/helpers");
const mock = require("../scripts/mock");
const generator = require("../scripts/generator");
const { Integration, Category } = require("../../models");

// A value of the wrong kind is a validation error on its field. Without a check, Postgres
// stores `true` and 5 in a text column as the texts "true" and "5".
const WRONG_TEXTS = [true, false, 5, 0, ["text"], { a: 1 }];

const send = (method, path, body) =>
  request({ path, method, headers: { "X-Auth-Token": "blablabla" }, body });

describe("Values of the wrong kind", () => {
  beforeAll(async () => {
    await startServer();
  });

  afterAll(async () => {
    await stopServer();
  });

  beforeEach(async () => {
    mock.mockAll();
  });

  afterEach(async () => {
    mock.cleanAll();
    await generator.clearAll();
  });

  // Sends the value to the routes that create and edit, and expects both to refuse it.
  const expectRefused = async (kind, field, value, message) => {
    const { path, generate, row } = kind;

    for (const res of [
      await send("POST", path, generate({ [field]: value })),
      await send("PUT", `${path}/${row.id}`, { [field]: value }),
    ]) {
      expect({ value, status: res.statusCode }).toEqual({ value, status: 422 });
      expect(Object.keys(res.body.errors)).toEqual([field]);
      expect(res.body.errors[field]).toContain(message);
    }
  };

  describe("integrations", () => {
    let kind;

    beforeEach(async () => {
      kind = {
        path: "/integrations",
        generate: generator.generateIntegration,
        row: await generator.createIntegration({ description: "Text" }),
      };
    });

    test.each([
      ["name", "Name should be a text."],
      ["code", "Code should be a text."],
      ["description", "Description should be a text."],
      ["quota_period", "Quota period should be a text."],
    ])("should refuse a %s that is not a text", async (field, message) => {
      for (const value of WRONG_TEXTS) {
        await expectRefused(kind, field, value, message);
      }

      expect(await Integration.count()).toEqual(1);
      expect((await kind.row.reload())[field]).toEqual(kind.row[field]);
    });

    test("should refuse a quota period that is a list with a valid period", async () => {
      await expectRefused(kind, "quota_period", ["month"], "Quota period should be a text.");
    });

    test.each([[[1]], [3_000_000_000], ["3000000000"], [1e300], [1.5], [true], [{ a: 1 }]])(
      "should refuse %j as the quota amount",
      async (value) => {
        await expectRefused(
          kind,
          "quota_amount",
          value,
          "Quota amount should be a whole number of at most 2147483647.",
        );
      },
    );

    test("should still accept a quota amount as a text, the highest one, and no description", async () => {
      for (const fields of [
        { quota_amount: "5" },
        { quota_amount: 2_147_483_647 },
        { description: "" },
        { description: null },
      ]) {
        const res = await send("PUT", `/integrations/${kind.row.id}`, fields);

        expect(res.statusCode).toEqual(200);
      }
    });
  });

  test("a category should refuse a name that is not a text", async () => {
    const kind = {
      path: "/categories",
      generate: generator.generateCategory,
      row: await generator.createCategory({ name: "Name" }),
    };

    for (const value of WRONG_TEXTS) {
      await expectRefused(kind, "name", value, "Name should be a text.");
    }

    expect(await Category.count()).toEqual(1);
    expect((await kind.row.reload()).name).toEqual("Name");
  });

  const getRoutes = async () => {
    const integration = await generator.createIntegration();
    const category = await generator.createCategory();

    return [
      ["POST", "/integrations", generator.generateIntegration()],
      ["PUT", `/integrations/${integration.id}`, { name: "New" }],
      ["POST", "/categories", generator.generateCategory()],
      ["PUT", `/categories/${category.id}`, { name: "New" }],
    ];
  };

  test("a list as the body answers 400", async () => {
    for (const [method, path, body] of await getRoutes()) {
      for (const list of [[], [1], [body]]) {
        const res = await send(method, path, list);

        expect(res.statusCode).toEqual(400);
        expect(res.body).toEqual({ success: false, message: "The body should be an object." });
      }
    }
  });

  test("no body answers like an empty one", async () => {
    for (const [method, path] of await getRoutes()) {
      const res = await send(method, path);

      expect(res.statusCode).toEqual(method === "POST" ? 422 : 200);
    }
  });

  test("the character U+0000 answers 400, also inside a list of discounts", async () => {
    const routes = await getRoutes();
    const discounts = [generator.generateDiscount({ name: "a\u0000b" })];

    for (const [method, path, body] of [
      ...routes.map((route) => [route[0], route[1], { ...route[2], name: "a\u0000b" }]),
      ["POST", "/categories", generator.generateCategory({ discounts })],
      ["POST", `${routes[1][1]}/codes`, ["a\u0000b"]],
      ["PATCH", `${routes[1][1]}/codes`, { values: ["a\u0000b"], archived: true }],
    ]) {
      const res = await send(method, path, body);

      expect(res.statusCode).toEqual(400);
      expect(res.body.message).toEqual("The body should not contain the character U+0000.");
    }
  });

  test("a body that is nested too deeply answers 400", async () => {
    let discounts = [];
    for (let depth = 0; depth < 100; depth++) {
      discounts = [discounts];
    }

    const res = await send("POST", "/categories", generator.generateCategory({ discounts }));

    expect(res.statusCode).toEqual(400);
    expect(res.body.message).toEqual("The body is nested too deeply.");
  });

  test("an object that cannot be read as a text answers without an error of JavaScript", async () => {
    const name = { toString: 1, valueOf: 1 };

    const res = await send("POST", "/integrations", generator.generateIntegration({ name }));

    expect(res.statusCode).toEqual(422);
    expect(Object.keys(res.body.errors)).toEqual(["name"]);
    expect(res.body.errors.name).toContain("Name should be a text.");
    expect(res.body.errors.name.join(" ")).not.toMatch(/cannot convert/i);
  });
});
