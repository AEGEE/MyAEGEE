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
});
