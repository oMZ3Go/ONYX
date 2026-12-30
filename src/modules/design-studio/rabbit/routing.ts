import { type Destination } from "./dialog";
import { decodeAnswer } from "./contract";
import { cleanBrief } from "./brief";
import type { Cooldown } from "./policy";
import { persistBreak } from "./memory";

export function syncBreak(answer: { wait?: number; until?: number }): Cooldown | undefined {
  if (!answer?.wait || !Number.isFinite(answer.wait) || answer.wait < 1 || answer.wait > 120000)
    return;
  const now = Date.now();
  const until =
    answer.until && Math.abs(answer.until - now - answer.wait) < 2000
      ? answer.until
      : now + answer.wait;
  const value = { until };
  persistBreak(value);
  return value;
}
// Per-tab, content-free counters. Missing usage is deliberately not a zero-token response.
export const counts = { local: 0, requests: 0, input: 0, output: 0, measured: 0 };
export async function requestHelp(
  text: string,
  topics: Destination[],
  brief: ReturnType<typeof cleanBrief>,
  signal: AbortSignal,
) {
  counts.requests++;
  const response = await fetch("/api/rabbit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.any([signal, AbortSignal.timeout(11000)]),
    body: JSON.stringify({ text, cloud: true, topics: topics.slice(-3), context: brief }),
  });
  const answer = await response.json();
  if (Number.isSafeInteger(answer?.usage?.input) && Number.isSafeInteger(answer.usage.output)) {
    counts.input += answer.usage.input;
    counts.output += answer.usage.output;
    counts.measured++;
  }
  if (signal.aborted) throw Error("cancelled");
  const restriction = syncBreak(answer);
  if (restriction) return { restriction };
  if (response.status === 429) return { limited: true };
  if (!response.ok || !answer.answer) {
    throw Error("unavailable");
  }
  const parsed = decodeAnswer(answer.answer, text, brief.side);
  if (!parsed) throw Error("contract");
  return parsed;
}
// Only a flag from this tab is needed to apply the same restriction on the site.
export async function reportBreak() {
  const response = await fetch("/api/rabbit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(4000),
    keepalive: true,
    body: JSON.stringify({ violation: true }),
  });
  return syncBreak(await response.json());
}
