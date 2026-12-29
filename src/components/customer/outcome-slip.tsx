import { AnimatePresence, motion } from "framer-motion";
import { actionText, itemNames, OUTCOME, type CustomerAction, type OrderSummary } from "@/presentation/customer";
import { money } from "@/presentation/format";
import { Receipt, ReceiptHeading, type ReceiptLine } from "../receipt";
import { Badge } from "../ui";

/** Only a refund or cancellation that ran gets one, as on the reviewer's copy. */
const stampFor = ({ type, outcome }: CustomerAction) =>
  outcome === "DONE" && type !== "HANDOFF"
    ? ({ text: type === "CANCELLATION" ? "Cancelled" : "Refunded", tone: "good" } as const)
    : undefined;

function orderLines({ outcome, amountPence }: CustomerAction, order: OrderSummary): ReceiptLine[] {
  const isPaidBack = outcome === "DONE" && amountPence !== null;
  return [
    { name: itemNames(order), value: "" },
    { name: "Order total", value: money(order.paidPence) },
    ...(isPaidBack ? [{ name: "Refunded", value: money(amountPence) }] : []),
  ];
}

/** Prints again when the outcome changes, but not when the page first opens. */
export function OutcomeSlip({ action, order, isNew }: {
  action: CustomerAction;
  order: OrderSummary | undefined;
  isNew: boolean;
}) {
  const stamp = stampFor(action);
  return (
    // Hides the paper until it slides out, and holds the old slip in place as it fades.
    <div className="relative max-w-88 overflow-hidden">
      <AnimatePresence mode="popLayout" initial={isNew}>
        <motion.div
          key={action.outcome}
          initial={{ y: "-100%" }}
          animate={{ y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          className="w-full"
        >
          <Receipt
            className="bg-pink"
            stamp={stamp}
            heading={
              <>
                <ReceiptHeading
                  amount={action.amountPence === null ? null : money(action.amountPence)}
                  text={actionText(action)}
                />
                <div className={stamp ? "sr-only" : "mt-3"}>
                  <Badge label={OUTCOME[action.outcome]} />
                </div>
              </>
            }
            groups={order ? [orderLines(action, order)] : []}
          />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
