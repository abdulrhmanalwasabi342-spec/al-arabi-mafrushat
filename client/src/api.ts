// Standalone transport for the exact artifact UI: same action names and
// payloads the artifact client calls, POSTed as { action, args } to
// /actions on this server (Render + Supabase Postgres behind it).
import type { Actions } from "../../server/src/actions";

export type ApiResponse<A, K extends keyof A> =
  A[K] extends (...a: any[]) => Promise<infer R> ? R : never;

type ActionFn = (args?: Record<string, unknown>) => Promise<unknown>;

async function call(action: string, args: Record<string, unknown>): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch("/actions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, args }),
    });
  } catch {
    throw new Error("تعذر الاتصال بالخادم — تحقق من الإنترنت وحاول مرة أخرى");
  }
  const data = (await res.json().catch(() => null)) as
    | { result?: unknown; error?: string }
    | null;
  if (!res.ok || !data || typeof data.error === "string") {
    throw new Error(data?.error || "حدث خطأ غير متوقع — حاول مرة أخرى");
  }
  return data.result;
}

export const api = new Proxy({} as Record<string, ActionFn>, {
  get(_target, prop) {
    if (typeof prop !== "string") return undefined;
    return (args: Record<string, unknown> = {}) => call(prop, args);
  },
}) as unknown as {
  [K in keyof typeof Actions]: (
    args: Parameters<(typeof Actions)[K]["handler"]>[1],
  ) => Promise<Awaited<ReturnType<(typeof Actions)[K]["handler"]>>>;
};
