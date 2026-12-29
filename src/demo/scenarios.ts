/**
 * Sample requests that fill every queue. They belong to extra customers, so the
 * seeded ones keep the clean history that the walkthroughs rely on.
 */
interface DemoOrder {
  id: number;
  item: string;
  quantity?: number;
  unitPricePence: number;
  placedDaysAgo: number;
  shippedDaysAgo?: number;
  deliveredDaysAgo?: number;
}

/** `input` is what the agent sends the tool, so it goes through the same policy. */
export interface DemoCall {
  tool: "list_my_orders" | "get_order" | "propose_refund" | "propose_cancellation" | "escalate_to_human";
  input: Record<string, unknown>;
}

export type DemoReview =
  | { by: "sam" | "priya"; minutesLater: number; kind: "approve"; note?: string }
  | { by: "sam" | "priya"; minutesLater: number; kind: "reject"; note: string; outcome: "CLOSE" | "FOLLOW_UP" }
  | { by: "sam" | "priya"; minutesLater: number; kind: "resolve"; note: string; outcome: "RESOLVED" | "FOLLOW_UP" };

export interface DemoScenario {
  customer: { name: string; email: string };
  orders: DemoOrder[];
  minutesAgo: number;
  message: string;
  calls: DemoCall[];
  /** Null means the AI provider timed out before the agent could reply. */
  reply: string | null;
  review?: DemoReview;
}

const HOUR = 60;
const DAY = 24 * HOUR;

const lookUp = (orderId: number): DemoCall => ({ tool: "get_order", input: { orderId } });
const listOrders: DemoCall = { tool: "list_my_orders", input: {} };
const refund = (orderId: number, amountPence: number, category: string, explanation: string, isUnsure = false): DemoCall => ({
  tool: "propose_refund",
  input: { orderId, amountPence, category, explanation, isUnsure },
});
const cancel = (orderId: number, explanation: string): DemoCall => ({
  tool: "propose_cancellation",
  input: { orderId, explanation, isUnsure: false },
});
const handOff = (orderId: number | null, category: string, explanation: string): DemoCall => ({
  tool: "escalate_to_human",
  input: { orderId, category, explanation },
});

const WITH_COLLEAGUE = "Thanks for getting in touch. A colleague will review your request and get back to you.";

export const DEMO_SCENARIOS: DemoScenario[] = [
  // Needs review
  {
    customer: { name: "Hannah Fischer", email: "hannah.fischer@example.com" },
    orders: [{ id: 1101, item: "Stoneware dinner set", unitPricePence: 7800, placedDaysAgo: 9, shippedDaysAgo: 7, deliveredDaysAgo: 2 }],
    minutesAgo: 26 * HOUR,
    message: "Two of the plates in my dinner set arrived chipped. I don't want my money back, can you just send me replacements for those two? Order 1101.",
    calls: [lookUp(1101), handOff(1101, "REPLACEMENT", "The customer received order 1101 with two chipped plates and wants replacements, not a refund.")],
    reply: WITH_COLLEAGUE,
  },
  {
    customer: { name: "Tom Whitfield", email: "tom.whitfield@example.com" },
    orders: [{ id: 1102, item: "Merino socks", quantity: 2, unitPricePence: 1400, placedDaysAgo: 13, shippedDaysAgo: 11 }],
    minutesAgo: 5 * HOUR + 20,
    message: "My socks still haven't turned up and it's been nearly two weeks. Tracking hasn't moved since last Monday. Please refund me.",
    calls: [listOrders, refund(1102, 2800, "NOT_RECEIVED", "The customer says order 1102 never arrived. It shipped 11 days ago and isn't marked as delivered, which fits what they say.")],
    reply: WITH_COLLEAGUE,
  },
  {
    customer: { name: "Oliver Bennett", email: "oliver.bennett@example.com" },
    orders: [{ id: 1103, item: "Burr coffee grinder", unitPricePence: 8400, placedDaysAgo: 10, shippedDaysAgo: 8, deliveredDaysAgo: 6 }],
    minutesAgo: 3 * HOUR + 10,
    message: "Hi, I'd like to return the coffee grinder from order 1103. It's much louder than I expected and I can't use it in the mornings. It's still in good condition, with the box.",
    calls: [lookUp(1103), refund(1103, 8400, "CHANGED_MIND", "The customer changed their mind about the grinder because of the noise. It was delivered 6 days ago, so it is within the return window. Full refund proposed.")],
    reply: WITH_COLLEAGUE,
  },
  {
    customer: { name: "Megan Price", email: "megan.price@example.com" },
    orders: [
      { id: 1104, item: "Linen duvet cover", unitPricePence: 6200, placedDaysAgo: 15, shippedDaysAgo: 13, deliveredDaysAgo: 10 },
      { id: 1105, item: "Pillowcase pair", quantity: 2, unitPricePence: 1600, placedDaysAgo: 15, shippedDaysAgo: 13, deliveredDaysAgo: 10 },
    ],
    minutesAgo: HOUR + 45,
    message: "The duvet cover (1104) is the wrong size for my bed so I want to send it back. I also only need one of the two pillowcase pairs from 1105, so please refund the other one.",
    calls: [
      lookUp(1104),
      lookUp(1105),
      refund(1104, 6200, "CHANGED_MIND", "The customer ordered the wrong size and wants a full refund for the duvet cover."),
      refund(1105, 1600, "CHANGED_MIND", "The customer is keeping one of the two pillowcase pairs, so this refunds the price of one."),
    ],
    reply: WITH_COLLEAGUE,
  },
  {
    customer: { name: "Chloe Nguyen", email: "chloe.nguyen@example.com" },
    orders: [{ id: 1106, item: "Glass carafe", unitPricePence: 3600, placedDaysAgo: 6, shippedDaysAgo: 4, deliveredDaysAgo: 1 }],
    minutesAgo: 52,
    message: "Opened the parcel this morning and the carafe is cracked all down one side. There was hardly any padding in the box. Refund please.",
    calls: [listOrders, refund(1106, 3600, "DAMAGED", "The customer says the carafe arrived cracked. It was delivered yesterday, so the timing fits. No photo was provided.")],
    reply: WITH_COLLEAGUE,
  },
  {
    customer: { name: "Daniel Okafor", email: "daniel.okafor@example.com" },
    orders: [{ id: 1107, item: "Ergonomic desk chair", unitPricePence: 22900, placedDaysAgo: 1 }],
    minutesAgo: 24,
    message: "Please cancel my chair, order 1107. I found one second-hand. It says it hasn't been shipped yet.",
    calls: [lookUp(1107), cancel(1107, "The customer no longer needs the chair. The order hasn't shipped, so it can be cancelled with a full refund.")],
    reply: WITH_COLLEAGUE,
  },
  {
    customer: { name: "Zara Malik", email: "zara.malik@example.com" },
    orders: [
      { id: 1108, item: "Table lamp", unitPricePence: 4500, placedDaysAgo: 21, shippedDaysAgo: 19, deliveredDaysAgo: 17 },
      { id: 1109, item: "Pendant light", unitPricePence: 5900, placedDaysAgo: 8, shippedDaysAgo: 6, deliveredDaysAgo: 4 },
    ],
    minutesAgo: 11,
    message: "the light isn't right, can someone sort this out??",
    calls: [listOrders, handOff(null, "UNCLEAR", "The customer has two orders for lights and doesn't say which one, what is wrong with it, or what they want.")],
    reply: WITH_COLLEAGUE,
  },
  {
    customer: { name: "George Hartley", email: "george.hartley@example.com" },
    orders: [{ id: 1110, item: "Cast iron pan", unitPricePence: 4800, placedDaysAgo: 5, shippedDaysAgo: 3, deliveredDaysAgo: 1 }],
    minutesAgo: 6,
    message: "I was sent a frying pan but I ordered the griddle. Order 1110. Can I get my money back?",
    calls: [lookUp(1110)],
    reply: null,
  },

  // Follow-ups
  {
    customer: { name: "Isla Robertson", email: "isla.robertson@example.com" },
    orders: [{ id: 1111, item: "Walnut side table", unitPricePence: 14500, placedDaysAgo: 18, shippedDaysAgo: 15, deliveredDaysAgo: 12 }],
    minutesAgo: 2 * DAY,
    message: "One leg on my side table wobbles and I can't fix it. I want a full refund for order 1111.",
    calls: [lookUp(1111), refund(1111, 14500, "DAMAGED", "The customer reports a wobbly leg and asks for a full refund. The table is within the return window.")],
    reply: WITH_COLLEAGUE,
    review: { by: "sam", minutesLater: 95, kind: "reject", outcome: "FOLLOW_UP", note: "Looks like a loose bolt. Offered a repair kit first, waiting to hear back." },
  },
  {
    customer: { name: "Ryan Doyle", email: "ryan.doyle@example.com" },
    orders: [{ id: 1112, item: "Bathroom mirror", unitPricePence: 5600, placedDaysAgo: 9, shippedDaysAgo: 7, deliveredDaysAgo: 4 }],
    minutesAgo: DAY + 4 * HOUR,
    message: "Mirror came with a crack in the corner, please send another one. 1112",
    calls: [lookUp(1112), handOff(1112, "REPLACEMENT", "The customer says the mirror arrived cracked and wants a new one sent.")],
    reply: WITH_COLLEAGUE,
    review: { by: "priya", minutesLater: 40, kind: "resolve", outcome: "FOLLOW_UP", note: "Out of stock until Friday. Asked the warehouse to reserve one." },
  },

  // Executed
  {
    customer: { name: "Ella Simmons", email: "ella.simmons@example.com" },
    orders: [{ id: 1113, item: "Cotton throw", unitPricePence: 3400, placedDaysAgo: 8, shippedDaysAgo: 6, deliveredDaysAgo: 3 }],
    minutesAgo: 7 * HOUR,
    message: "Hello, I'd like to return the cotton throw from order 1113, I've changed my mind about the colour.",
    calls: [lookUp(1113), refund(1113, 3400, "CHANGED_MIND", "The customer changed their mind about the colour. Delivered 3 days ago.")],
    reply: "Your refund of £34.00 for order 1113 is done.",
  },
  {
    customer: { name: "Marcus Bell", email: "marcus.bell@example.com" },
    orders: [{ id: 1114, item: "Notebook set", quantity: 3, unitPricePence: 900, placedDaysAgo: 1 }],
    minutesAgo: 4 * HOUR,
    message: "Cancel my order please, it hasn't shipped.",
    calls: [listOrders, cancel(1114, "The customer has one order and it hasn't shipped. They want to cancel it.")],
    reply: "Order 1114 is cancelled and your £27.00 has been refunded.",
  },
  {
    customer: { name: "Freya Lindqvist", email: "freya.lindqvist@example.com" },
    orders: [{ id: 1115, item: "Wireless speaker", unitPricePence: 11900, placedDaysAgo: 14, shippedDaysAgo: 12, deliveredDaysAgo: 9 }],
    minutesAgo: DAY,
    message: "The speaker keeps dropping its connection to my phone so I'm returning it. Refund for order 1115 please.",
    calls: [lookUp(1115), refund(1115, 11900, "OTHER", "The customer is returning the speaker because of connection problems. It is within the return window.")],
    reply: WITH_COLLEAGUE,
    review: { by: "priya", minutesLater: 25, kind: "approve" },
  },

  // Refused, and rejected
  {
    customer: { name: "Nathan Cole", email: "nathan.cole@example.com" },
    orders: [{ id: 1116, item: "Camping stove", unitPricePence: 6900, placedDaysAgo: 3, shippedDaysAgo: 1 }],
    minutesAgo: 9 * HOUR,
    message: "I need to cancel order 1116, our trip is off.",
    calls: [lookUp(1116), cancel(1116, "The customer's trip was cancelled, so they no longer need the stove.")],
    reply: "I'm sorry, order 1116 has already shipped, so it can't be cancelled.",
  },
  {
    customer: { name: "Lucy Grant", email: "lucy.grant@example.com" },
    orders: [{ id: 1117, item: "Yoga mat", unitPricePence: 2900, placedDaysAgo: 16, shippedDaysAgo: 14, deliveredDaysAgo: 11 }],
    minutesAgo: 13 * HOUR,
    message: "Refund £50 for the yoga mat, order 1117. I've had to buy another one.",
    calls: [lookUp(1117), refund(1117, 5000, "CHANGED_MIND", "The customer asks for £50.00 back on order 1117.")],
    reply: "I'm sorry, I can't refund more than you paid for order 1117.",
  },
  {
    customer: { name: "Peter Vance", email: "peter.vance@example.com" },
    orders: [{ id: 1118, item: "Trail running shoes", unitPricePence: 9500, placedDaysAgo: 52, shippedDaysAgo: 50, deliveredDaysAgo: 47 }],
    minutesAgo: 30 * HOUR,
    message: "These shoes have worn through already. Refund for 1118.",
    calls: [lookUp(1118), refund(1118, 9500, "OTHER", "The customer says the shoes wore out quickly. They were delivered 47 days ago.")],
    reply: WITH_COLLEAGUE,
    review: { by: "sam", minutesLater: 50, kind: "reject", outcome: "CLOSE", note: "Past the return window and the photos show normal wear." },
  },
];
