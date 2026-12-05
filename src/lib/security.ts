import { createHmac, timingSafeEqual } from "crypto";
import twilio from "twilio";
import { requireIdentity } from "../../cursor/identity";
import { hasTwilio } from "./config";

type RateBucket = { count: number; resetAt: number };

declare global {
  // eslint-disable-next-line no-var
  var __twinRateLimits: Map<string, RateBucket> | undefined;
}

function rateMap() {
  if (!globalThis.__twinRateLimits) {
    globalThis.__twinRateLimits = new Map();
  }
  return globalThis.__twinRateLimits;
}

/** Require a signed-in Cursor viewer (private/team app gate). */
export async function requireAppUser(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) {
    return identity;
  }
  if (identity.kind === "key") {
    // Do not allow API keys to read call briefs / change WhatsApp destination
    // unless we explicitly expand later.
    return Response.json(
      { error: "API keys cannot access owner call data." },
      { status: 403, headers: { "Cache-Control": "private, no-store" } },
    );
  }
  return identity;
}

export function privateJson(data: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  headers.set("Cache-Control", "private, no-store");
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return Response.json(data, { ...init, headers });
}

export function checkRateLimit(input: {
  key: string;
  limit: number;
  windowMs: number;
}) {
  const now = Date.now();
  const map = rateMap();
  const current = map.get(input.key);
  if (!current || current.resetAt <= now) {
    map.set(input.key, { count: 1, resetAt: now + input.windowMs });
    return { ok: true as const, remaining: input.limit - 1 };
  }
  if (current.count >= input.limit) {
    return {
      ok: false as const,
      retryAfterSec: Math.ceil((current.resetAt - now) / 1000),
    };
  }
  current.count += 1;
  map.set(input.key, current);
  return { ok: true as const, remaining: input.limit - current.count };
}

function signingSecret() {
  return (
    process.env.APP_INTERNAL_SECRET?.trim() ||
    process.env.TWILIO_AUTH_TOKEN?.trim() ||
    process.env.OPENAI_API_KEY?.trim() ||
    ""
  );
}

export function signAudioAccess(audioId: string, expiresAtSec: number) {
  const secret = signingSecret();
  if (!secret) return null;
  const payload = `${audioId}.${expiresAtSec}`;
  const sig = createHmac("sha256", secret).update(payload).digest("hex");
  return sig;
}

export function verifyAudioAccess(
  audioId: string,
  expiresAtSec: number,
  signature: string,
) {
  const secret = signingSecret();
  if (!secret || !signature || !Number.isFinite(expiresAtSec)) return false;
  if (expiresAtSec * 1000 < Date.now() - 30_000) return false;
  const expected = signAudioAccess(audioId, expiresAtSec);
  if (!expected) return false;
  try {
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(signature, "utf8");
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function audioPlayUrl(base: string, audioId: string) {
  const exp = Math.floor(Date.now() / 1000) + 15 * 60;
  const sig = signAudioAccess(audioId, exp);
  if (!sig) return null;
  return `${base}/api/audio/${audioId}?exp=${exp}&sig=${sig}`;
}

/** Validate Twilio webhook authenticity. */
export async function requireTwilioSignature(request: Request) {
  if (!hasTwilio()) {
    return privateJson(
      { error: "Phone webhooks are not configured." },
      { status: 503 },
    );
  }

  const signature = request.headers.get("x-twilio-signature") || "";
  if (!signature) {
    return privateJson(
      { error: "Missing Twilio signature." },
      { status: 401 },
    );
  }

  const url = new URL(request.url);
  const configuredBase = process.env.APP_BASE_URL?.trim()?.replace(/\/$/, "");
  const fullUrl = configuredBase
    ? `${configuredBase}${url.pathname}${url.search}`
    : request.url;

  const contentType = request.headers.get("content-type") || "";
  let params: Record<string, string> = {};

  if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    form.forEach((value, key) => {
      if (typeof value === "string") params[key] = value;
    });
  }

  const valid = twilio.validateRequest(
    process.env.TWILIO_AUTH_TOKEN!,
    signature,
    fullUrl,
    params,
  );

  if (!valid) {
    return privateJson(
      { error: "Invalid Twilio signature." },
      { status: 403 },
    );
  }

  return { ok: true as const, params };
}
