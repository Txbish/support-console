import { CUSTOMERS, REVIEWERS } from "@/db/seed-data";

/*
 * Fires simultaneous refunds and approvals at a running app, through its public
 * API only. It resets the demo data first, and needs a working LLM.
 *
 *   npm run check:concurrency -- https://<host>
 */
const APPROVALS = 20;
/** Few, because each one costs about three LLM calls. */
const REFUND_REQUESTS = 3;
const POLL_MS = 2000;
const RUN_DEADLINE_MS = 110_000;

const AUTOMATIC = { orderId: 1043, pence: 4200 };
const NEEDS_APPROVAL = { orderId: 1044, pence: 18900 };

interface Order {
  orderId: number;
  refundedPence: number;
}
interface CustomerRequest {
  id: string;
  isAgentWorking: boolean;
  actions: { type: string; orderId: number | null; outcome: string }[];
}
interface Detail {
  orders: { id: number; version: number; refundedPence: number }[];
  actions: { id: string; orderId: number | null; reviewStatus: string | null; executionStatus: string }[];
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const times = <T>(count: number, make: (index: number) => Promise<T>) =>
  Promise.all(Array.from({ length: count }, (_, index) => make(index)));

type Call = <T>(path: string, body?: object) => Promise<{ status: number; body: T & { code?: string } }>;

/** One signed-in browser, with its own cookie. */
async function signIn(host: string, role: "customer" | "reviewer", id: string): Promise<Call> {
  let cookie = "";
  const call: Call = async (path, body) => {
    const response = await fetch(new URL(path, host), {
      method: body ? "POST" : "GET",
      headers: { cookie, ...(body && { "Content-Type": "application/json" }) },
      body: body && JSON.stringify(body),
    });
    const cookies = response.headers.getSetCookie().map((line) => line.split(";")[0]);
    if (cookies.length > 0) cookie = cookies.join("; ");
    return { status: response.status, body: await response.json() };
  };
  const { status } = await call("/api/session", { role, id });
  if (status !== 200) throw new Error(`Couldn't sign in as a ${role}: ${status}`);
  return call;
}

async function submit(customer: Call, message: string): Promise<string> {
  const { status, body } = await customer<{ requestId: string }>("/api/requests", { message });
  if (status !== 202) throw new Error(`Request not accepted: ${status} ${body.code}`);
  return body.requestId;
}

/** Waits for the agent, then returns what the customer sees. */
async function settled(customer: Call, ids: string[]) {
  const deadline = Date.now() + RUN_DEADLINE_MS;
  while (Date.now() < deadline) {
    const { body } = await customer<{ requests: CustomerRequest[]; orders: Order[] }>("/api/requests");
    const requests = body.requests.filter(({ id }) => ids.includes(id));
    if (requests.length === ids.length && requests.every((request) => !request.isAgentWorking)) {
      return { requests, orders: body.orders };
    }
    await sleep(POLL_MS);
  }
  throw new Error("The agent didn't finish in time.");
}

function report(name: string, isPass: boolean, detail: string): boolean {
  console.info(`${isPass ? "PASS" : "FAIL"}  ${name}\n      ${detail}`);
  return isPass;
}

async function checkRefunds(customer: Call): Promise<boolean> {
  const { orderId, pence } = AUTOMATIC;
  const ids = await times(REFUND_REQUESTS, () => submit(customer, `I want a refund for order ${orderId}.`));
  const { requests, orders } = await settled(customer, ids);
  const paid = requests
    .flatMap(({ actions }) => actions)
    .filter(({ type, outcome }) => type === "REFUND" && outcome === "DONE").length;
  const refunded = orders.find((order) => order.orderId === orderId)?.refundedPence;
  return report(
    `${REFUND_REQUESTS} simultaneous refund requests for order ${orderId}`,
    paid === 1 && refunded === pence,
    `${paid} refund paid, ${refunded} pence returned in total`,
  );
}

async function checkApprovals(customer: Call, reviewers: Call[]): Promise<boolean> {
  const { orderId, pence } = NEEDS_APPROVAL;
  const requestId = await submit(customer, `I want a refund for order ${orderId}.`);
  await settled(customer, [requestId]);

  const read = async () =>
    (await reviewers[0]<{ request: Detail }>(`/api/review/requests/${requestId}`)).body.request;
  const before = await read();
  const action = before.actions.find((candidate) => candidate.reviewStatus === "PENDING");
  const order = before.orders.find(({ id }) => id === orderId);
  if (!action || !order) throw new Error("The agent didn't propose a refund to approve. Run this again.");

  const replies = await times(APPROVALS, (index) =>
    reviewers[index % reviewers.length](`/api/review/actions/${action.id}/approve`, {
      expectedOrderVersion: order.version,
    }),
  );
  const approved = replies.filter(({ status }) => status === 200).length;
  const conflicts = replies.filter(({ body }) => body.code === "ESCALATION_ALREADY_HANDLED").length;
  const refunded = (await read()).orders.find(({ id }) => id === orderId)?.refundedPence;
  return report(
    `${APPROVALS} simultaneous approvals by two reviewers for order ${orderId}`,
    approved === 1 && conflicts === APPROVALS - 1 && refunded === pence,
    `${approved} approved, ${conflicts} told it was already handled, ${refunded} pence returned in total`,
  );
}

async function main() {
  const host = process.argv[2];
  if (!host) throw new Error("Usage: npm run check:concurrency -- https://<host>");
  const reviewers = [
    await signIn(host, "reviewer", REVIEWERS.sam.id),
    await signIn(host, "reviewer", REVIEWERS.priya.id),
  ];
  const reset = await reviewers[0]("/api/review/reset", {});
  if (reset.status !== 200) throw new Error(`Couldn't reset the demo data: ${reset.status}`);

  const customer = await signIn(host, "customer", CUSTOMERS.maria.id);
  // Approvals second: the handoffs they can cause would hold back the automatic refund.
  const results = [await checkRefunds(customer), await checkApprovals(customer, reviewers)];
  if (results.includes(false)) process.exitCode = 1;
}

main().catch((error) => {
  console.error("The check couldn't finish:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
