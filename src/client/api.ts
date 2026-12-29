import { ERROR_CODES, type ErrorCode } from "@/domain/codes";
import type { CustomerOrder, CustomerRequestData, Detail, QueueData } from "./serialized";
import type { QueueTab } from "@/requests/queue";

const TIMEOUT_MS = 20_000;

/** NO_RESPONSE means we can't know whether the server did the work. */
export type ApiErrorCode = ErrorCode | "NO_RESPONSE";

export class ApiError extends Error {
  constructor(readonly code: ApiErrorCode) {
    super(`Request failed: ${code}`);
    this.name = "ApiError";
  }
}

export const apiErrorCode = (error: unknown): ApiErrorCode =>
  error instanceof ApiError ? error.code : "NO_RESPONSE";

type Reply<T> = ({ ok: true } & T) | ({ ok: false; code: ErrorCode } & Partial<T>);

const isReply = (body: unknown): body is Reply<object> => {
  if (typeof body !== "object" || body === null || !("ok" in body)) return false;
  if (body.ok === true) return true;
  return "code" in body && ERROR_CODES.some((code) => code === body.code);
};

/** Our own routes always answer in this shape. Anything else came from in between. */
async function send<T extends object>(path: string, init: RequestInit = {}): Promise<Reply<T>> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  const body: unknown = await fetch(path, { ...init, signal, cache: "no-store" })
    .then((response) => response.json())
    .catch(() => undefined);
  if (!isReply(body)) throw new ApiError("NO_RESPONSE");
  return body as Reply<T>;
}

async function read<T extends object>(path: string, init?: RequestInit): Promise<T> {
  const reply = await send<T>(path, init);
  if (!reply.ok) throw new ApiError(reply.code);
  return reply;
}

const post = (body: object = {}): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

type SessionData = { account: { role: "customer" | "reviewer"; id: string; name: string } | null };

export const fetchSession = (signal?: AbortSignal) => read<SessionData>("/api/session", { signal });
export const signIn = (account: { role: string; id: string }) =>
  read<SessionData>("/api/session", post(account));
export const signOut = () => read("/api/session", { method: "DELETE" });

export const fetchQueue = (tab: QueueTab, signal?: AbortSignal) =>
  read<QueueData>(`/api/review/requests?tab=${tab}`, { signal });
export const fetchDetail = async (id: string, signal?: AbortSignal) =>
  (await read<{ request: Detail }>(`/api/review/requests/${id}`, { signal })).request;
export const resetDemo = () => read("/api/review/reset", post());

export const fetchCustomerRequests = (signal?: AbortSignal) =>
  read<{ requests: CustomerRequestData[]; orders: CustomerOrder[] }>("/api/requests", { signal });
export const submitMessage = (message: string) =>
  read<{ requestId: string }>("/api/requests", post({ message }));

/** Sends an answered request to a person. */
export const askForPerson = (requestId: string) => read(`/api/requests/${requestId}/help`, post());

export type ReviewCommand =
  | { kind: "approve"; actionId: string; expectedOrderVersion: number }
  | { kind: "reject"; actionId: string; note: string; outcome: "CLOSE" | "FOLLOW_UP" }
  | {
      kind: "resolve";
      requestId: string;
      note: string;
      expectedStatus: "OPEN" | "FOLLOW_UP";
      outcome: "RESOLVED" | "CLOSED" | "FOLLOW_UP";
    };
export type ReviewReply = Reply<{ request: Detail | null }>;

/**
 * Conflicts are a normal answer here, because they carry the current state.
 * These two aren't: neither says for certain whether the decision was saved.
 */
export async function sendReview(command: ReviewCommand): Promise<ReviewReply> {
  const reply = await sendCommand(command);
  if (!reply.ok && reply.code === "INTERNAL_ERROR") throw new ApiError("NO_RESPONSE");
  if (!reply.ok && reply.code === "UNAUTHORIZED") throw new ApiError("UNAUTHORIZED");
  return reply;
}

function sendCommand(command: ReviewCommand): Promise<ReviewReply> {
  switch (command.kind) {
    case "approve": {
      const { actionId, expectedOrderVersion } = command;
      return send(`/api/review/actions/${actionId}/approve`, post({ expectedOrderVersion }));
    }
    case "reject": {
      const { actionId, note, outcome } = command;
      return send(`/api/review/actions/${actionId}/reject`, post({ note, outcome }));
    }
    case "resolve": {
      const { requestId, note, expectedStatus, outcome } = command;
      return send(`/api/review/requests/${requestId}/resolve`, post({ note, expectedStatus, outcome }));
    }
  }
}
