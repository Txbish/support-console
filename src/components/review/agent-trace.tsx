import type { Detail } from "@/client/serialized";
import { formatDateTime } from "@/presentation/format";
import { codeText } from "@/presentation/labels";

type Run = NonNullable<Detail["run"]>;

const RUN_STATUS: Record<Run["status"], string> = {
  PROCESSING: "Working",
  COMPLETED: "Finished",
  FAILED: "Failed",
  EXPIRED: "Stopped responding",
};

const Json = ({ name, value }: { name: string; value: unknown }) => (
  <div className="mt-1.5">
    <p className="text-sm text-muted">{name}</p>
    <pre className="mt-0.5 max-h-80 overflow-auto rounded bg-canvas p-3 font-mono text-[0.8125rem] whitespace-pre-wrap">
      {JSON.stringify(value, null, 2)}
    </pre>
  </div>
);

export function AgentTrace({ run }: { run: Detail["run"] }) {
  if (!run) return null;
  const count = run.toolCalls.length;
  return (
    <details className="border-t border-line px-5 py-4 sm:px-6">
      <summary className="cursor-pointer rounded font-semibold">
        What the agent did ({count} tool {count === 1 ? "call" : "calls"})
      </summary>
      <p className="mt-3 text-sm">
        {RUN_STATUS[run.status]}, started {formatDateTime(run.startedAt)}, model {run.model}
        {run.errorCode && `. ${codeText(run.errorCode)}`}
      </p>
      <ol className="mt-4 space-y-5">
        {run.toolCalls.map((call) => (
          <li key={call.sequence}>
            <p className="font-medium">
              {call.sequence}. <code className="font-mono text-sm">{call.toolName}</code>
              {call.durationMs !== null && (
                <span className="ml-2 text-sm font-normal text-muted tabular-nums">{call.durationMs} ms</span>
              )}
            </p>
            {call.errorCode && <p className="text-sm text-bad">{codeText(call.errorCode)}</p>}
            <Json name="Input" value={call.input} />
            <Json name="Result" value={call.output} />
          </li>
        ))}
      </ol>
      {run.reply && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold">Reply shown to the customer</h3>
          <p className="mt-1 max-w-[75ch] whitespace-pre-wrap">{run.reply}</p>
        </div>
      )}
    </details>
  );
}
