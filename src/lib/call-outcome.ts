import type { CallRecord } from "./types";

export function callOutcome(call: CallRecord): "picked" | "missed" {
  const callerTurns = call.transcript.filter((m) => m.role === "caller").length;
  if (call.status === "failed") return "missed";
  if (call.status === "ringing" && callerTurns === 0) return "missed";
  if (call.status === "completed" && callerTurns === 0) return "missed";
  return "picked";
}
