import type { OrderView } from "@/agent/order-lookup";
import type { CustomerRequest } from "@/requests/customer-view";
import type { Queue } from "@/requests/queue";
import type { ReviewDetail } from "@/requests/review-detail";

/** The same type after a trip through JSON, which turns dates into strings. */
type Serialized<T> = T extends Date
  ? string
  : T extends readonly (infer Item)[]
    ? Serialized<Item>[]
    : T extends object
      ? { [Key in keyof T]: Serialized<T[Key]> }
      : T;

export type QueueData = Serialized<Queue>;
export type QueueRow = QueueData["requests"][number];
export type Detail = Serialized<ReviewDetail>;
export type DetailAction = Detail["actions"][number];
export type DetailOrder = Detail["orders"][number];
export type CustomerRequestData = Serialized<CustomerRequest>;
export type CustomerOrder = Serialized<OrderView>;
