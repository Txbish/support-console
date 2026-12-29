import type { Detail } from "@/client/serialized";
import { CaretRightIcon } from "@/components/icons";
import { formatDateTime } from "@/presentation/format";
import { codeText } from "@/presentation/labels";

type Run = NonNullable<Detail["run"]>;
type ToolCall = Run["toolCalls"][number];

const RUN_STATUS: Record<Run["status"], string> = {
  PROCESSING: "Working",
  COMPLETED: "Finished",
  FAILED: "Failed",
  EXPIRED: "Stopped responding",
};

const Json = ({ name, value }: { name: string; value: unknown }) => (
  <div className="min-w-0">
    <p className="text-sm font-bold text-ox-pale">{name}</p>
    <pre className="mt-1 max-h-80 overflow-auto rounded-xl bg-ox-deep p-3 receipt-type text-xs leading-5 text-white break-words whitespace-pre-wrap">
      {JSON.stringify(value, null, 2)}
    </pre>
  </div>
);

const Chevron = ({ className }: { className: string }) => (
  <CaretRightIcon aria-hidden weight="bold" className={`size-4 shrink-0 transition-transform duration-300 ease-spring ${className}`} />
);

function ToolCallRow({ call }: { call: ToolCall }) {
  return (
    <li>
      <details className="group/call">
        <summary className="flex cursor-pointer flex-wrap items-center gap-x-2.5 rounded-xl px-3 py-2.5 hover:bg-ox-lift focus-visible:outline-mustard">
          <Chevron className="group-open/call:rotate-90" />
          <span className="text-ox-pale tabular-nums">{call.sequence}</span>
          <code className="receipt-type text-xs">{call.toolName}</code>
          {call.errorCode && <span className="rounded-full bg-crimson-soft px-2.5 text-sm font-bold text-crimson">{codeText(call.errorCode)}</span>}
          {call.durationMs !== null && (
            <span className="ml-auto text-sm text-ox-pale tabular-nums">{call.durationMs} ms</span>
          )}
        </summary>
        <div className="grid gap-3 px-3 pt-1 pb-3 sm:grid-cols-2">
          <Json name="Input" value={call.input} />
          <Json name="Result" value={call.output} />
        </div>
      </details>
    </li>
  );
}

export function AgentTrace({ run }: { run: Detail["run"] }) {
  if (!run) return null;
  const count = run.toolCalls.length;
  return (
    <details className="group/trace border-t-2 border-line">
      <summary className="flex cursor-pointer items-center gap-2.5 rounded-xl py-5 hover:text-tomato-deep">
        <Chevron className="group-open/trace:rotate-90" />
        <h2 className="text-lg font-bold tracking-[-0.01em]">What the agent did</h2>
        <span className="ml-auto text-muted">
          {count} tool {count === 1 ? "call" : "calls"}
        </span>
      </summary>
      <div className="animate-rise space-y-5 pb-6">
        <p className="text-muted">
          {RUN_STATUS[run.status]}, started {formatDateTime(run.startedAt)}, model {run.model}
          {run.errorCode && `. ${codeText(run.errorCode)}`}
        </p>
        {count > 0 && (
          <ol className="rounded-2xl bg-ox p-2 text-white">
            {run.toolCalls.map((call) => (
              <ToolCallRow key={call.sequence} call={call} />
            ))}
          </ol>
        )}
        {run.reply && (
          <div>
            <h3 className="font-bold">Reply shown to the customer</h3>
            <p className="mt-1 max-w-[65ch] whitespace-pre-wrap">{run.reply}</p>
          </div>
        )}
      </div>
    </details>
  );
}
