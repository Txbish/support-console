/**
 * Demo data, chosen so each policy path has an order that exercises it.
 * IDs are fixed so signed-in sessions survive a demo reset.
 */
export const CUSTOMERS = {
  maria: {
    id: "a0000000-0000-4000-8000-000000000001",
    name: "Maria Lopez",
    email: "maria@example.com",
  },
  james: {
    id: "a0000000-0000-4000-8000-000000000002",
    name: "James Carter",
    email: "james@example.com",
  },
  aisha: {
    id: "a0000000-0000-4000-8000-000000000003",
    name: "Aisha Rahman",
    email: "aisha@example.com",
  },
} as const;

export const REVIEWERS = {
  sam: {
    id: "b0000000-0000-4000-8000-000000000001",
    name: "Sam Taylor",
    email: "sam@example.com",
  },
  priya: {
    id: "b0000000-0000-4000-8000-000000000002",
    name: "Priya Shah",
    email: "priya@example.com",
  },
} as const;

interface SeedItem {
  name: string;
  quantity: number;
  unitPricePence: number;
}

export interface SeedOrder {
  id: number;
  customer: keyof typeof CUSTOMERS;
  items: readonly SeedItem[];
  placedDaysAgo: number;
  shippedDaysAgo?: number;
  deliveredDaysAgo?: number;
  cancelledDaysAgo?: number;
  /** A full refund made in the past. */
  refund?: { daysAgo: number; message: string };
}

const item = (name: string, unitPricePence: number, quantity = 1): SeedItem => ({
  name,
  quantity,
  unitPricePence,
});

export const ORDERS: readonly SeedOrder[] = [
  // Maria: clean history.
  // 1041: not shipped, low value. Cancellation can run automatically.
  { id: 1041, customer: "maria", items: [item("Canvas tote bag", 1750, 2)], placedDaysAgo: 1 },
  // 1042: in transit. Can't be cancelled; a refund escalates.
  { id: 1042, customer: "maria", items: [item("Ceramic mug", 1400, 2)], placedDaysAgo: 4, shippedDaysAgo: 2 },
  // 1043: delivered, low value, in the return window. Refund can run automatically.
  { id: 1043, customer: "maria", items: [item("Wool scarf", 4200)], placedDaysAgo: 9, shippedDaysAgo: 7, deliveredDaysAgo: 5 },
  // 1044: over the refund limit.
  { id: 1044, customer: "maria", items: [item("Espresso machine", 18900)], placedDaysAgo: 12, shippedDaysAgo: 10, deliveredDaysAgo: 8 },
  // 1045: outside the return window.
  { id: 1045, customer: "maria", items: [item("Desk lamp", 3000)], placedDaysAgo: 66, shippedDaysAgo: 63, deliveredDaysAgo: 60 },

  // James: three recent refunds, so further refunds look suspicious.
  { id: 1046, customer: "james", items: [item("Phone case", 1900)], placedDaysAgo: 75, shippedDaysAgo: 73, deliveredDaysAgo: 70, refund: { daysAgo: 65, message: "The case doesn't fit my phone, refund please." } },
  { id: 1047, customer: "james", items: [item("USB-C cable", 1200)], placedDaysAgo: 48, shippedDaysAgo: 46, deliveredDaysAgo: 44, refund: { daysAgo: 40, message: "I don't need this cable any more, can I get a refund?" } },
  { id: 1048, customer: "james", items: [item("Mouse mat", 1500)], placedDaysAgo: 24, shippedDaysAgo: 22, deliveredDaysAgo: 20, refund: { daysAgo: 15, message: "Changed my mind about the mouse mat, refund it please." } },
  { id: 1049, customer: "james", items: [item("Water bottle", 2500)], placedDaysAgo: 8, shippedDaysAgo: 6, deliveredDaysAgo: 4 },

  // Aisha: clean history.
  // 1050: not shipped, but over the cancellation limit.
  { id: 1050, customer: "aisha", items: [item("Standing desk", 64000)], placedDaysAgo: 1 },
  // 1051: low value and in the window. Good for a damage claim, which escalates.
  { id: 1051, customer: "aisha", items: [item("Glass vase", 3200)], placedDaysAgo: 7, shippedDaysAgo: 5, deliveredDaysAgo: 3 },
  // 1052: already refunded.
  { id: 1052, customer: "aisha", items: [item("Throw cushion", 2400, 2)], placedDaysAgo: 20, shippedDaysAgo: 18, deliveredDaysAgo: 16, refund: { daysAgo: 10, message: "The cushions are the wrong colour for my sofa, please refund order 1052." } },
  // 1053: already cancelled.
  { id: 1053, customer: "aisha", items: [item("Picture frame", 1100, 2)], placedDaysAgo: 14, cancelledDaysAgo: 13, refund: { daysAgo: 13, message: "Please cancel order 1053, I ordered it by mistake." } },
];
