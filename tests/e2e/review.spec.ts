import { expect, test as base, type Browser, type Page } from "@playwright/test";
import { recordAnswer } from "@/actions/answer";
import { proposeAction, recordHandoff } from "@/actions/propose";
import { finishRun } from "@/agent/run-lifecycle";
import { createDb } from "@/db/create-db";
import { resetDemoData } from "@/db/seed";
import { cancellation, completeRun, countRefunds, escalate, refund, shipOrder, startRun } from "../helpers/fixtures";
import { E2E_DATABASE_URL } from "./env";

const { db, pool } = createDb(E2E_DATABASE_URL);
const ORDER = 1044;
const APPROVE = "Approve and refund £189.00";
const DETAIL_API = "**/api/review/requests/*";

/** Each person gets a browser of their own, not a tab. */
const test = base.extend<{ enter: (name: string, path?: string) => Promise<Page> }>({
  enter: async ({ playwright, baseURL }, provide) => {
    const browsers: Browser[] = [];
    await provide(async (name, path) => {
      const browser = await playwright.chromium.launch({ channel: "chrome" });
      browsers.push(browser);
      const page = await (await browser.newContext({ baseURL })).newPage();
      await page.goto("/");
      await page.getByRole("button", { name }).click();
      await page.waitForURL(/\/(review|requests)$/);
      if (path) await page.goto(path);
      return page;
    });
    await Promise.all(browsers.map((browser) => browser.close()));
  },
});

test.beforeEach(() => resetDemoData(db));
test.afterAll(() => pool.end());

const escalateRefund = () => escalate(db, pool, "maria", refund(ORDER, 18900, { explanation: "Changed her mind." }));
const message = (page: Page) => page.getByTestId("decision-message");
const decision = (page: Page) => page.getByRole("complementary", { name: "Decision" });
const approveButton = (page: Page) => page.getByRole("button", { name: APPROVE });

async function expectPaidOnScreen(page: Page) {
  await expect(decision(page).getByText("Approved and executed")).toBeVisible();
  await expect(decision(page).getByText("Resolved", { exact: true })).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: /^£189\.00$/ })).toHaveCount(2);
  await expect(approveButton(page)).toHaveCount(0);
}

/** Holds this page's updates, so its screen stays as it was. */
const freeze = (page: Page) => page.route(DETAIL_API, (route) => route.abort());

test("two reviewers approve at the same moment: one refund, both screens right", async ({ enter }) => {
  const { requestId } = await escalateRefund();
  const pages = [
    await enter("Sam Taylor", `/review/${requestId}`),
    await enter("Priya Shah", `/review/${requestId}`),
  ];
  for (const page of pages) await expect(approveButton(page)).toBeEnabled();

  // Hold both clicks at the network until both are in flight, then release together.
  let release = () => {};
  const bothClicked = new Promise<void>((resolve) => (release = resolve));
  let clicks = 0;
  for (const page of pages) {
    await page.route("**/approve", async (route) => {
      clicks += 1;
      if (clicks === pages.length) release();
      await bothClicked;
      await route.continue();
    });
  }
  const replies = Promise.all(pages.map((page) => page.waitForResponse("**/approve")));
  await Promise.all(pages.map((page) => approveButton(page).click()));

  expect((await replies).map((reply) => reply.status()).sort()).toEqual([200, 409]);
  const titles = await Promise.all(pages.map((page) => message(page).locator("p").first().innerText()));
  expect(titles).toContainEqual("Refund made");
  expect(titles).toContainEqual(expect.stringMatching(/^Approved by (Sam Taylor|Priya Shah) on /));
  for (const page of pages) await expectPaidOnScreen(page);
  expect(await countRefunds(pool, ORDER)).toBe(1);

  for (const page of pages) {
    await page.reload();
    await expectPaidOnScreen(page);
  }
});

test("approving from an out-of-date screen changes nothing and shows who decided", async ({ enter }) => {
  const { requestId } = await escalateRefund();
  const sam = await enter("Sam Taylor", `/review/${requestId}`);
  const priya = await enter("Priya Shah", `/review/${requestId}`);
  await expect(approveButton(priya)).toBeEnabled();
  await freeze(priya);

  await approveButton(sam).click();
  await expect(message(sam)).toContainText("£189.00 was refunded");
  await approveButton(priya).click();

  await expect(message(priya)).toContainText("Approved by Sam Taylor");
  await expect(message(priya)).toContainText("Your click changed nothing");
  await expect(message(priya)).toBeFocused();
  await expectPaidOnScreen(priya);
  expect(await countRefunds(pool, ORDER)).toBe(1);
});

test("one reviewer signed in on two browsers still pays once", async ({ enter }) => {
  const { requestId } = await escalateRefund();
  const laptop = await enter("Sam Taylor", `/review/${requestId}`);
  const desktop = await enter("Sam Taylor", `/review/${requestId}`);
  await expect(approveButton(desktop)).toBeEnabled();
  await freeze(desktop);

  await approveButton(laptop).click();
  await expect(message(laptop)).toContainText("Refund made");
  await approveButton(desktop).click();

  await expect(message(desktop)).toContainText("Approved by you");
  await expect(message(desktop)).toContainText("Your earlier click was saved. This one changed nothing.");
  await expectPaidOnScreen(desktop);
  expect(await countRefunds(pool, ORDER)).toBe(1);
});

test("an answered customer can still ask for a person", async ({ enter }) => {
  const context = await startRun(pool, "maria");
  await recordAnswer(db, context);
  await finishRun(db, context, { ok: true, response: "You have five orders." });
  const maria = await enter("Maria Lopez");
  const chat = maria.getByRole("log", { name: "Your requests" });
  await expect(chat.getByText("You have five orders.").last()).toBeVisible();
  const sidebar = maria.getByRole("navigation", { name: "Your requests" });
  await expect(sidebar).toHaveCount(0);
  const sam = await enter("Sam Taylor", `/review/${context.requestId}?tab=ALL`);
  await expect(sam.getByText("The agent answered. Nothing needed doing.")).toBeVisible();

  await maria.getByRole("button", { name: "I still need help" }).click();
  await expect(chat.getByText("With our team")).toBeVisible();
  await expect(sidebar.getByText("With our team")).toBeVisible();
  await expect(maria.getByRole("button", { name: "I still need help" })).toHaveCount(0);
  await expect(sam.getByText("Customer asked for a person").first()).toBeVisible();
  await expect(sam.getByRole("button", { name: "Mark resolved" })).toBeVisible();
});

test("a watching reviewer sees the decision without clicking", async ({ enter }) => {
  const { requestId } = await escalateRefund();
  const priya = await enter("Priya Shah", `/review/${requestId}`);
  const sam = await enter("Sam Taylor", "/review");
  const link = { name: /Refund £189\.00 on order 1044/ };
  const row = sam.getByRole("row").filter({ has: sam.getByRole("link", link) });
  await expect(row).toContainText("Over the £50.00 limit");
  await row.click();
  await approveButton(sam).click();

  await expect(decision(priya).getByText("Approved by Sam Taylor")).toBeVisible();
  await expectPaidOnScreen(priya);
  await sam.getByRole("link", { name: "Back to needs review" }).click();
  await expect(sam.getByText("Nothing needs a decision")).toBeVisible();
  await sam.getByRole("link", { name: "Executed" }).click();
  await expect(row).toContainText("Approved and executed");
});

test("facts that change must be checked before approving", async ({ enter }) => {
  const { requestId } = await escalate(db, pool, "maria", refund(1042, 2800));
  const sam = await enter("Sam Taylor", `/review/${requestId}`);
  const approve = sam.getByRole("button", { name: "Approve and refund £28.00" });
  await expect(approve).toBeEnabled();
  await pool.query("UPDATE orders SET status = 'DELIVERED', delivered_at = now() WHERE id = 1042");

  await expect(sam.getByText("Order 1042 changed while you were here")).toBeVisible();
  await expect(sam.getByText("Status: Shipped, not delivered → Delivered")).toBeVisible();
  await expect(approve).toBeDisabled();
  await sam.getByRole("button", { name: "I've checked the new details" }).click();
  await approve.click();
  await expect(message(sam)).toContainText("Refund made");
});

test("a change the screen missed stops the approval, and asks again", async ({ enter }) => {
  const { requestId } = await escalate(db, pool, "maria", refund(1042, 2800));
  const sam = await enter("Sam Taylor", `/review/${requestId}`);
  const approve = sam.getByRole("button", { name: "Approve and refund £28.00" });
  await expect(approve).toBeEnabled();
  await freeze(sam);
  await pool.query("UPDATE orders SET status = 'DELIVERED', delivered_at = now() WHERE id = 1042");
  await approve.click();

  await expect(message(sam)).toContainText("The order changed, so nothing ran");
  await expect(approve).toBeDisabled();
  expect(await countRefunds(pool, 1042)).toBe(0);
  await sam.getByRole("button", { name: "I've checked the new details" }).click();
  await approve.click();
  await expect(message(sam)).toContainText("Refund made");
  expect(await countRefunds(pool, 1042)).toBe(1);
});

test("an action that became impossible loses its approve button", async ({ enter }) => {
  const { requestId } = await escalate(db, pool, "aisha", cancellation(1050));
  const sam = await enter("Sam Taylor", `/review/${requestId}`);
  const approve = sam.getByRole("button", { name: "Approve, cancel order and refund £640.00" });
  await expect(approve).toBeEnabled();
  await shipOrder(pool, 1050);
  await expect(sam.getByText("This can no longer be approved")).toBeVisible();
  await expect(approve).toHaveCount(0);
});

test("a lost reply is reported as unknown, then settled by the real state", async ({ enter }) => {
  const { requestId } = await escalateRefund();
  const sam = await enter("Sam Taylor", `/review/${requestId}`);
  await expect(approveButton(sam)).toBeEnabled();
  await freeze(sam);
  // The server does the work, but the browser never hears back.
  await sam.route("**/approve", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await approveButton(sam).click();
  await expect(message(sam)).toContainText("We don't know if that was saved");
  await expect(sam.getByText("Can't reach the server")).toBeVisible();

  await sam.unroute(DETAIL_API);
  await expectPaidOnScreen(sam);
  await expect(message(sam)).toHaveCount(0);
  expect(await countRefunds(pool, ORDER)).toBe(1);
});

test("rejecting needs a note, and doesn't settle the customer's request", async ({ enter }) => {
  const { requestId } = await escalateRefund();
  const sam = await enter("Sam Taylor", `/review/${requestId}`);
  await sam.getByRole("button", { name: "Reject", exact: true }).click();
  const moveToFollowUp = sam.getByRole("button", { name: "Reject and move to Follow-ups" });
  await moveToFollowUp.click();
  await expect(sam.getByText("Add a note first")).toBeVisible();
  await sam.getByLabel("Why are you rejecting this?").fill("Offer a repair.");
  await moveToFollowUp.click();

  await expect(decision(sam).getByText("Rejected by you")).toBeVisible();
  await expect(decision(sam).getByText("Needs follow-up")).toBeVisible();
  await sam.getByLabel("What did you do, or what happens next?").fill("Repair booked.");
  await sam.getByRole("button", { name: "Mark resolved" }).click();
  await expect(decision(sam).getByText("Resolved", { exact: true })).toBeVisible();
  await expect(decision(sam).getByText("Rejected", { exact: true }).first()).toBeVisible();
  expect(await countRefunds(pool, ORDER)).toBe(0);
});

test("a handoff has no approve button, and the customer sees how it ends", async ({ enter }) => {
  const context = await startRun(pool, "aisha");
  await recordHandoff(db, context, { orderId: 1051, category: "REPLACEMENT", explanation: "SECRET" });
  await completeRun(pool, context);
  const aisha = await enter("Aisha Rahman");
  const chat = aisha.getByRole("log", { name: "Your requests" });
  await expect(chat.getByText("With our team")).toBeVisible();
  await expect(aisha.getByText("SECRET")).toHaveCount(0);

  const sam = await enter("Sam Taylor", `/review/${context.requestId}`);
  await expect(sam.getByText("There is nothing here to approve.")).toBeVisible();
  await expect(sam.getByRole("button", { name: /Approve/ })).toHaveCount(0);
  await sam.getByLabel("What did you do, or what happens next?").fill("Sent a new vase.");
  await sam.getByRole("button", { name: "Mark resolved" }).click();
  await expect(chat.getByText("Done", { exact: true }).last()).toBeVisible();
});

test("follow-up notes are kept, and a repeated request points to the first", async ({ enter }) => {
  const ids: string[] = [];
  for (let sent = 0; sent < 2; sent += 1) {
    const context = await startRun(pool, "aisha");
    await recordHandoff(db, context, { orderId: 1051, category: "REPLACEMENT", explanation: "Smashed" });
    await completeRun(pool, context);
    ids.push(context.requestId);
  }
  const sam = await enter("Sam Taylor", `/review/${ids[0]}`);
  const note = sam.getByLabel("What did you do, or what happens next?");
  await note.fill("Checking stock.");
  await sam.getByRole("button", { name: "Keep open for follow-up" }).click();
  await expect(decision(sam).getByText("Kept open for follow-up by you")).toBeVisible();

  const priya = await enter("Priya Shah", `/review/${ids[1]}`);
  const related = priya.getByRole("region", { name: "Other requests from this customer" });
  await expect(related.getByText("Same message")).toBeVisible();
  await related.getByRole("link").click();
  await priya.waitForURL(`**/review/${ids[0]}**`);
  await expect(decision(priya).getByText("Checking stock.")).toBeVisible();
  await priya.getByLabel("What did you do, or what happens next?").fill("Vase sent.");
  await priya.getByRole("button", { name: "Mark resolved" }).click();
  await expect(decision(priya).getByText("Vase sent.")).toBeVisible();
  await expect(decision(priya).getByText("Checking stock.")).toBeVisible();
});

test("a reply that has just arrived keeps its line breaks", async ({ enter }) => {
  const context = await startRun(pool, "maria");
  const maria = await enter("Maria Lopez");
  const chat = maria.getByRole("log", { name: "Your requests" });
  await expect(chat.getByText("Looking into it")).toBeVisible();

  await recordAnswer(db, context);
  await finishRun(db, context, { ok: true, response: "Your orders:\n\nOrder 1041: mug\nOrder 1042: lamp" });
  const animated = chat.getByTestId("animated-reply");
  await expect(animated).toBeVisible();
  const lines = await animated.evaluate((element: HTMLElement) => element.innerText.replaceAll("\u00a0", " ").split("\n").map((line) => line.trim()).filter(Boolean));
  expect(lines).toEqual(["Your orders:", "Order 1041: mug", "Order 1042: lamp"]);
});

test("a customer is told when the agent stopped before replying", async ({ enter }) => {
  const context = await startRun(pool, "maria");
  const maria = await enter("Maria Lopez");
  const chat = maria.getByRole("log", { name: "Your requests" });
  await expect(chat.getByText("Looking into it")).toBeVisible();

  await finishRun(db, context, { ok: false, code: "AGENT_FAILED" });
  const explanation = chat.getByText("We couldn't finish this automatically, so we've passed it to our team.");
  await expect(explanation).toBeVisible();
  await maria.reload();
  await expect(explanation).toBeVisible();
});

test("a request with no order shows the customer's orders", async ({ enter }) => {
  const context = await startRun(pool, "aisha");
  await recordHandoff(db, context, { orderId: null, category: "REPLACEMENT", explanation: "Desk or vase?" });
  await completeRun(pool, context);
  const sam = await enter("Sam Taylor", `/review/${context.requestId}`);
  await expect(sam.getByText("No order was linked.")).toBeVisible();
  const vase = sam.getByRole("listitem").filter({ hasText: "Order 1051" });
  await expect(vase).toContainText("Glass vase");
  await expect(vase).toContainText("£32.00");
});

test("a request opens from anywhere on its row, and goes back to its own queue", async ({ enter }) => {
  const { requestId } = await escalateRefund();
  await pool.query("UPDATE support_requests SET status = 'FOLLOW_UP' WHERE id = $1", [requestId]);
  const sam = await enter("Sam Taylor");
  await sam.getByRole("link", { name: /^Follow-ups/ }).click();
  await sam.getByRole("cell", { name: "Over the £50.00 limit" }).click();
  await expect(approveButton(sam)).toBeVisible();
  await expect(sam.getByRole("link", { name: /^Follow-ups/ })).toHaveAttribute("aria-current", "page");
  await sam.getByRole("link", { name: "Back to follow-ups" }).click();
  await expect(sam.getByRole("heading", { name: "Follow-ups" })).toBeVisible();
});

test("a customer's order shows its new status without a reload", async ({ enter }) => {
  const maria = await enter("Maria Lopez");
  const order = maria.getByRole("complementary").getByRole("listitem").filter({ hasText: "Order 1041" });
  await expect(order.getByText("Not shipped yet")).toBeVisible();
  const context = await startRun(pool, "maria");
  await proposeAction(db, context, cancellation(1041));
  await completeRun(pool, context);
  await expect(order.getByText("Cancelled").first()).toBeVisible();
});

test("customers can't open reviewer pages", async ({ enter }) => {
  const maria = await enter("Maria Lopez", "/review");
  await expect(maria).toHaveURL(/\/requests$/);
});

test("a tab reloads when another tab signs in as someone else", async ({ enter }) => {
  const { requestId } = await escalateRefund();
  const sam = await enter("Sam Taylor", `/review/${requestId}`);
  await expect(approveButton(sam)).toBeEnabled();
  const other = await sam.context().newPage();
  await other.goto("/");
  await other.getByRole("button", { name: "Sign out" }).click();
  await other.getByRole("button", { name: "Priya Shah" }).click();
  await other.waitForURL(/\/review$/);
  await sam.bringToFront();
  await expect(sam.getByRole("group", { name: "Signed in as" }).getByText("Priya Shah")).toBeVisible();
});

test("when someone else decides, the next approve button doesn't move", async ({ enter }) => {
  const context = await startRun(pool, "maria");
  await proposeAction(db, context, refund(ORDER, 18900));
  await proposeAction(db, context, refund(1042, 2800));
  await completeRun(pool, context);
  const path = `/review/${context.requestId}`;
  const [sam, priya] = [await enter("Sam Taylor", path), await enter("Priya Shah", path)];
  const second = sam.getByRole("button", { name: "Approve and refund £28.00" });
  const before = await second.boundingBox();
  await approveButton(priya).click();
  await expect(decision(sam).getByText("Approved by Priya Shah")).toBeVisible();
  expect((await second.boundingBox())?.y).toBe(before?.y);
});

test("a long note from someone else doesn't move it either", async ({ enter }) => {
  const context = await startRun(pool, "maria");
  await proposeAction(db, context, refund(ORDER, 18900));
  await proposeAction(db, context, refund(1042, 2800));
  await completeRun(pool, context);
  const path = `/review/${context.requestId}`;
  const [sam, priya] = [await enter("Sam Taylor", path), await enter("Priya Shah", path)];
  const second = sam.getByRole("button", { name: "Approve and refund £28.00" });
  const before = await second.boundingBox();
  const note = "The photos show heavy use. ".repeat(20).trim();
  await priya.getByRole("button", { name: "Reject", exact: true }).first().click();
  await priya.getByLabel("Why are you rejecting this?").fill(note);
  await priya.getByRole("button", { name: "Reject this refund only" }).click();
  await expect(decision(sam).getByText(note)).toBeVisible();
  expect((await second.boundingBox())?.y).toBe(before?.y);
});

test("a returning customer on a phone can pick an order without losing their message", async ({ enter }) => {
  await escalateRefund();
  const maria = await enter("Maria Lopez");
  await maria.setViewportSize({ width: 390, height: 844 });
  const field = maria.getByLabel("How can we help?");
  await field.fill("It arrived broken.");
  await maria.getByRole("button", { name: "Your orders" }).click();
  const list = maria.getByRole("dialog", { name: "Your orders" });
  await list.getByText("Espresso machine").first().click();
  await expect(list.getByText("Placed").filter({ visible: true })).toBeVisible();
  await list.getByRole("button", { name: "Ask about this order" }).click();
  await expect(field).toHaveValue("Order 1044 (Espresso machine): It arrived broken.");
});

test("resetting fills the queue with sample requests", async ({ enter }) => {
  const sam = await enter("Sam Taylor");
  await expect(sam.getByText("Hannah Fischer")).toHaveCount(0);
  await sam.getByRole("button", { name: "Reset demo data" }).click();
  await sam.getByRole("button", { name: "Delete and reset" }).click();
  await expect(sam.getByText("Hannah Fischer").first()).toBeVisible();
  await expect(sam.getByRole("button", { name: "Delete and reset" })).toHaveCount(0);
});

test("a request removed by a reset says so, and keeps saying so", async ({ enter }) => {
  const { requestId } = await escalateRefund();
  const sam = await enter("Sam Taylor", `/review/${requestId}`);
  await expect(approveButton(sam)).toBeEnabled();
  await resetDemoData(db);
  await expect(sam.getByText("This request doesn't exist")).toBeVisible();
  await expect(approveButton(sam)).toHaveCount(0);
  await sam.reload();
  await expect(sam.getByText("This request doesn't exist")).toBeVisible();
  const asked: string[] = [];
  sam.on("request", (request) => asked.push(request.url()));
  await sam.waitForTimeout(3500);
  expect(asked.filter((url) => url.includes(requestId))).toEqual([]);
});
