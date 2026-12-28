import { test, expect, loginInBrowser } from "../support/api.ts";
import { uploadPicture } from "../support/core-data.ts";

test("a global viewer sees a private picture through the authenticated API", async ({
  api,
  page,
  otherAntenna,
}) => {
  const { id, username } = otherAntenna.member;
  await uploadPicture(api, username, "/api/core/members/me/upload");
  await loginInBrowser(page, api, "admin");
  const image = page.waitForResponse((response) =>
    response.url().endsWith(`/api/core/members/${id}/image`),
  );
  await page.goto(`/members/${id}`);
  const response = await image;
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/webp");
  await expect(page.getByRole("img", { name: /Profile picture of/ })).toHaveJSProperty(
    "naturalWidth",
    1,
  );
});
