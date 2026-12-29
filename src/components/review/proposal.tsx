import { InlineLoader } from "generative-loaders";
import { ChatCircleTextIcon, ScalesIcon, SparkleIcon, type Icon } from "@/components/icons";
import type { Detail, DetailAction } from "@/client/serialized";
import { SYSTEM_HANDOFF_CATEGORIES } from "@/domain/proposal";
import { actionStatus, actionTitle, codeText, escalationReasons, isAnswered, type ReasonSource } from "@/presentation/labels";
import { Badge, Notice } from "../ui";
import { CaseSection } from "./case-section";

const isFromSystem = (action: DetailAction) => SYSTEM_HANDOFF_CATEGORIES.includes(action.category);

/** Records can be relied on. The agent's reading of a message can't. */
const SOURCE: Record<ReasonSource, { text: string; icon: Icon; colour: string }> = {
  records: { text: "Store records", icon: ScalesIcon, colour: "bg-mustard" },
  agent: { text: "Agent's reading", icon: ChatCircleTextIcon, colour: "bg-mustard-soft" },
};

function EscalationReasons({ action }: { action: DetailAction }) {
  const reasons = escalationReasons(action);
  if (reasons.length === 0) return null;
  return (
    <div className="mt-3">
      <h3 className="sr-only">Why it was escalated</h3>
      <ul className="flex flex-wrap gap-2">
        {reasons.map((reason) => {
          const { text, icon: SourceIcon, colour } = SOURCE[reason.source];
          return (
            <li key={reason.text} className={`flex items-center gap-3 rounded-2xl py-2.5 pr-4 pl-3.5 ${colour}`}>
              <SourceIcon aria-hidden weight="duotone" className="size-6 shrink-0" />
              <div>
                <p className="leading-5 font-bold">{reason.text}</p>
                <p className="text-xs">{text}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ProposedAction({ action, isOnly }: { action: DetailAction; isOnly: boolean }) {
  return (
    <li>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <p className={`font-bold tracking-[-0.03em] text-balance tabular-nums ${isOnly ? "text-2xl" : "text-xl"}`}>
          {actionTitle(action)}
        </p>
        <Badge label={actionStatus(action)} />
      </div>
      {action.errorCode && (
        <div className="mt-4">
          <Notice tone="bad" title={codeText(action.errorCode)}>
            {action.decision === "REFUSE" && "This is a hard rule, so a reviewer can't override it."}
          </Notice>
        </div>
      )}
      {isFromSystem(action) && <p className="mt-3 max-w-[65ch]">{action.explanation}</p>}
      <EscalationReasons action={action} />
    </li>
  );
}

function emptyText(request: Detail): string {
  if (request.run?.status === "PROCESSING") return "The agent is still working on this.";
  return isAnswered(request) ? "The agent answered. Nothing needed doing." : "The agent proposed nothing.";
}

export function Proposal({ request }: { request: Detail }) {
  const { actions, run } = request;
  return (
    <section className="pb-7">
      <h2 className="sr-only">{actions.length > 1 ? "Proposed actions" : "Proposed action"}</h2>
      {actions.length === 0 && (
        <p className="flex items-center gap-3 text-xl font-bold tracking-[-0.02em]">
          {run?.status === "PROCESSING" && <InlineLoader variant="domino" color="var(--color-tomato)" />}
          {emptyText(request)}
        </p>
      )}
      <ul className="space-y-6">
        {actions.map((action) => (
          <ProposedAction key={action.id} action={action} isOnly={actions.length === 1} />
        ))}
      </ul>
    </section>
  );
}

export function AgentExplanation({ request }: { request: Detail }) {
  const actions = request.actions.filter((action) => !isFromSystem(action));
  if (actions.length === 0) return null;
  return (
    <CaseSection
      title="AI explanation"
      hint="Written by the agent, not verified. Check it against the facts above."
      icon={<SparkleIcon aria-hidden weight="duotone" className="size-6 text-cobalt" />}
    >
      <div className="space-y-4">
        {actions.map((action) => (
          <div key={action.id}>
            {actions.length > 1 && <h3 className="font-bold">{actionTitle(action)}</h3>}
            <p className="max-w-[65ch] text-lg break-words whitespace-pre-wrap">{action.explanation}</p>
          </div>
        ))}
      </div>
    </CaseSection>
  );
}
