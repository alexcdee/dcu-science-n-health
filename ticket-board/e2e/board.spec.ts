import { expect, test, type Page } from "@playwright/test";

const SELLER = "e2e-seller@example.com";
const BUYER = "e2e-buyer@example.com";

async function registerInterest(page: Page) {
  await page.goto("/tickets");
  await page.getByRole("button", { name: "I'm interested" }).click();
  await page.getByLabel("Your email or phone number").fill(BUYER);
  await page.getByLabel(/shown to this seller/).check();
  await page.getByRole("button", { name: "Send to seller" }).click();
  await expect(page.getByText("The seller can now see your contact.")).toBeVisible();
}

test("seller posts, buyer registers once, seller sees them and deletes", async ({ browser }) => {
  const seller = await browser.newPage();
  await seller.goto("/tickets");
  await seller.getByRole("radio", { name: "Selling" }).check();
  await seller.getByLabel("Email or phone number").fill(SELLER);
  await seller.getByLabel(/shown to people who ask/).check();
  await seller.getByRole("button", { name: "Post", exact: true }).click();
  const manageUrl = await seller.getByLabel("Your private manage link").inputValue();
  await expect(seller.getByText(/Your post expires/)).toBeVisible();

  const buyer = await (await browser.newContext()).newPage();
  await registerInterest(buyer);
  await registerInterest(buyer);
  await buyer.reload();
  await expect(buyer.getByTestId("interest-count")).toHaveText("1 interested");

  // Nothing public may carry a contact: HTML, server-component payload or list API.
  const html = await (await buyer.request.get("/tickets")).text();
  const payload = await (await buyer.request.get("/tickets", { headers: { RSC: "1" } })).text();
  const list = await (await buyer.request.get("/tickets/api/posts")).text();
  expect(payload).toContain("interest-count");
  for (const body of [html, payload, list]) {
    expect(body).not.toContain(SELLER);
    expect(body).not.toContain(BUYER);
  }

  await buyer.getByRole("button", { name: "Show contact" }).click();
  await expect(buyer.getByRole("link", { name: SELLER })).toBeVisible();

  const response = await seller.goto(manageUrl);
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(seller.getByText(BUYER)).toBeVisible();

  const admin = await (await browser.newContext()).newPage();
  await admin.goto("/tickets/admin");
  await expect(admin.getByText(SELLER)).toHaveCount(0);
  await admin.getByLabel("Password").fill("e2e-local-admin-password");
  await admin.getByRole("button", { name: "Sign in" }).click();
  await expect(admin.getByText(`Interested: ${BUYER}`)).toBeVisible();

  await seller.getByRole("button", { name: "Delete my post" }).click();
  await seller.getByRole("button", { name: "Yes, delete it for good" }).click();
  await expect(seller.getByText(/are deleted/)).toBeVisible();
  await buyer.reload();
  await expect(buyer.getByTestId("post")).toHaveCount(0);
});

test("a box opened while the CAPTCHA script is still loading still works", async ({ page }) => {
  const created = await page.request.post("/tickets/api/posts", {
    data: {
      type: "sell",
      contact: "slow-seller@example.com",
      consent: true,
      turnstileToken: "XXXX.DUMMY.TOKEN.XXXX",
    },
  });
  expect(created.ok()).toBe(true);

  await page.route("**/turnstile/v0/api.js*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await route.continue();
  });
  await page.goto("/tickets");
  await page.getByRole("button", { name: "I'm interested" }).click();
  await page.getByRole("button", { name: "Show contact" }).click();
  await expect(page.getByRole("link", { name: "slow-seller@example.com" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send to seller" })).toBeEnabled();
});
