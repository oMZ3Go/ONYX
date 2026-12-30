import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import {
  isAbusive,
  pauseReply,
  blockedInstruction,
  deadline,
} from "@/modules/design-studio/rabbit/policy";
import { isDestination, safeText } from "@/modules/design-studio/rabbit/dialog";
import { interpret, providerEnabled } from "./provider";
export const runtime = "nodejs";
const visitors = new Map<
  string,
  { expires: number; window: number; count: number; until: number; busy: boolean }
>();
const cookie = "onyx_chat_id";
const respond = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
async function limitedBody(req: NextRequest) {
  const reader = req.body?.getReader();
  if (!reader || Number(req.headers.get("content-length")) > 4096) throw Error();
  const data = new Uint8Array(4096);
  let pos = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.length > 4096 - pos) throw Error();
      data.set(value, pos);
      pos += value.length;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data.subarray(0, pos)));
  } finally {
    await reader.cancel().catch(() => {});
  }
}
export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (
    !origin ||
    origin !== req.nextUrl.protocol + "//" + req.headers.get("host") ||
    req.headers.get("sec-fetch-site") === "cross-site" ||
    req.headers.get("content-type") !== "application/json"
  )
    return respond({}, 403);
  const body = await limitedBody(req).catch(() => null);
  const violation = body?.violation === true && Object.keys(body).length === 1;
  if (
    !violation &&
    (!body ||
      typeof body.text !== "string" ||
      body.text.length > 500 ||
      !body.text.trim() ||
      typeof body.cloud !== "boolean" ||
      !Array.isArray(body.topics) ||
      body.topics.length > 8 ||
      !body.topics.every(isDestination) ||
      Object.keys(body).some((k) => !["text", "cloud", "topics", "context"].includes(k)))
  )
    return respond({}, 400);
  const now = Date.now();
  for (const [id, v] of visitors) if (v.expires < now && !v.busy) visitors.delete(id);
  let id = req.cookies.get(cookie)?.value ?? "";
  if (!visitors.has(id)) {
    if (visitors.size >= 4096) return respond({}, 429);
    id = randomUUID();
    visitors.set(id, {
      expires: now + 1800000,
      window: now,
      count: 0,
      until: 0,
      busy: false,
    });
  }
  const v = visitors.get(id)!;
  v.expires = now + 1800000;
  const reply = (payload: object, status = 200) => {
    const response = respond(payload, status);
    response.cookies.set(cookie, id, {
      httpOnly: true,
      sameSite: "strict",
      secure: req.nextUrl.protocol === "https:",
      path: "/api/rabbit",
      maxAge: 1800,
    });
    return response;
  };
  if (v.until > now) return reply({ wait: v.until - now, until: v.until }, 429);
  if (violation || isAbusive(body.text)) {
    v.until = deadline(v, now).until;
    return reply({ reply: pauseReply, wait: v.until - now, until: v.until });
  }
  if (now >= v.window + 60000) {
    v.window = now;
    v.count = 0;
  }
  if (++v.count > 24 || v.busy) return reply({ limited: true }, 429);
  if (blockedInstruction(body.text) || !safeText(body.text) || !body.cloud)
    return reply({ local: true, reason: body.cloud ? "privacy" : "consent" });
  v.busy = true;
  try {
    const answer = await interpret(body.text, body.topics, req.signal, body.context);
    if (v.until > Date.now()) return reply({ wait: v.until - Date.now(), until: v.until }, 429);
    const ok = !!answer.result;
    if (process.env.NODE_ENV === "development")
      console.info("[rabbit]", ok ? "ok" : answer.reason, answer.usage);
    return reply(
      ok
        ? { answer: answer.result, usage: answer.usage }
        : { unavailable: true, usage: answer.usage },
    );
  } finally {
    v.busy = false;
  }
}

export async function GET(req: NextRequest) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return respond({}, 403);
  const now = Date.now();
  const v = visitors.get(req.cookies.get(cookie)?.value ?? "");
  return respond({
    available: providerEnabled(),
    wait: v ? Math.max(0, v.until - now) : 0,
    until: v?.until ?? 0,
  });
}
