// Checks the builders the mocked-API suite uses for the discounts pages
// (ui/support/factories/discounts.ts) against what the discounts service really answers. See
// tests/core-contract.spec.ts for how the comparison works.
import type { Envelope } from "../support/api.ts";
import { test, expect, expectStatus } from "../support/api.ts";
import { expectShape } from "../support/contract.ts";
import { addCodes, createCategory, createIntegration } from "../support/discounts-data.ts";
import {
  discount,
  discountCategory,
  discountCode,
  integration,
  managedCode,
  myDiscountCode,
} from "../ui/support/factories/discounts.ts";

type Row = Record<string, unknown> & { id: number };

test.describe("discounts factories match the real API", () => {
  test("a category and its discounts", async ({ api }) => {
    const [category, cleanup] = await createCategory(api);
    try {
      const one = await api.call<Envelope<Row & { discounts: unknown[] }>>(
        "member",
        "GET",
        `/api/discounts/categories/${category.id}`,
      );
      expectStatus(one, 200);
      expectShape("discountCategory", discountCategory(), one.body.data);
      expectShape("discount", discount(), one.body.data.discounts[0]);

      const all = await api.call<Envelope<Row[]>>("member", "GET", "/api/discounts/categories");
      expectStatus(all, 200);
      expectShape(
        "discountCategory",
        discountCategory(),
        all.body.data.find((row) => row.id === category.id),
      );
    } finally {
      await cleanup();
    }
  });

  test("an integration, a claimed code and the member's codes", async ({ api, otherAntenna }) => {
    const created = await createIntegration(api);
    const expiry = new Date(Date.now() + 86400000).toISOString();
    const [toClaim, toArchive] = await addCodes(api, created, 2, expiry);

    const archive = await api.call<Envelope<{ count: number }>>(
      "admin",
      "PATCH",
      `/api/discounts/integrations/${created.id}/codes`,
      { values: [toArchive], archived: true },
    );
    expectStatus(archive, 200);
    expect(archive.body.data.count).toBe(1);

    const one = await api.call<Envelope<Row>>(
      "member",
      "GET",
      `/api/discounts/integrations/${created.id}`,
    );
    expectStatus(one, 200);
    expectShape("integration", integration(), one.body.data);
    const all = await api.call<Envelope<Row[]>>("member", "GET", "/api/discounts/integrations");
    expectStatus(all, 200);
    expectShape(
      "integration",
      integration(),
      all.body.data.find((row) => row.id === created.id),
    );

    const { member } = otherAntenna;
    const claimed = await api.call<Envelope<Row>>(
      member.username,
      "POST",
      `/api/discounts/integrations/${created.id}/claim`,
    );
    expectStatus(claimed, 200);
    expectShape("discountCode", discountCode({ expires_at: expiry }), claimed.body.data);

    const mine = await api.call<Envelope<Row[]>>(
      member.username,
      "GET",
      "/api/discounts/codes/mine",
    );
    expectStatus(mine, 200);
    expect(mine.body.data).toHaveLength(1);
    expectShape("myDiscountCode", myDiscountCode({ expires_at: expiry }), mine.body.data[0]);

    const codes = await api.call<Envelope<Row[]>>(
      "admin",
      "GET",
      `/api/discounts/integrations/${created.id}/codes`,
    );
    expectStatus(codes, 200);
    expectShape(
      "managedCode",
      managedCode({ expires_at: expiry, claimed_at: expiry, claimed: true }),
      codes.body.data.find((row) => row.value === toClaim),
    );
    expectShape(
      "managedCode",
      managedCode({ expires_at: expiry, archived_at: expiry }),
      codes.body.data.find((row) => row.value === toArchive),
    );
    expect(codes.body.data.map((row) => row.state)).toEqual(["claimed", "archived"]);
    expect(codes.body.data.map((row) => row.claimed)).toEqual([true, false]);
    expect(codes.body.meta).toEqual({
      counts: { free: 0, claimed: 1, expired: 0, archived: 1 },
      page: 1,
      total_pages: 1,
    });
  });
});
