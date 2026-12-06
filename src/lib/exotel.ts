import { timingSafeEqual } from "crypto";
import { publicBaseUrl } from "./config";

export function hasExotel() {
  return Boolean(
    process.env.EXOTEL_ACCOUNT_SID?.trim() &&
      process.env.EXOTEL_API_KEY?.trim() &&
      process.env.EXOTEL_API_TOKEN?.trim(),
  );
}

/** Dedicated webhook shared secret — never the Exotel API token. */
export function exotelWebhookSecret() {
  return (
    process.env.EXOTEL_WEBHOOK_TOKEN?.trim() ||
    process.env.APP_INTERNAL_SECRET?.trim() ||
    ""
  );
}

export function exotelRegionBase() {
  const region = (process.env.EXOTEL_REGION || "in").toLowerCase();
  return region === "sg" || region === "singapore"
    ? "https://api.exotel.com"
    : "https://api.in.exotel.com";
}

export function exotelBasicAuthHeader() {
  const key = process.env.EXOTEL_API_KEY?.trim() || "";
  const token = process.env.EXOTEL_API_TOKEN?.trim() || "";
  if (!key || !token) return "";
  return `Basic ${Buffer.from(`${key}:${token}`).toString("base64")}`;
}

function safeEqualString(a: string, b: string) {
  try {
    const left = Buffer.from(a, "utf8");
    const right = Buffer.from(b, "utf8");
    if (left.length !== right.length) return false;
    return timingSafeEqual(left, right);
  } catch {
    return false;
  }
}

/**
 * Require a dedicated webhook secret from query `k` or header.
 * Fail closed when the secret is unset.
 */
export function assertExotelWebhook(request: Request) {
  if (!hasExotel()) {
    return { ok: false as const, error: "Exotel not configured" };
  }
  const expected = exotelWebhookSecret();
  if (!expected) {
    return {
      ok: false as const,
      error: "Webhook secret not configured",
    };
  }

  const url = new URL(request.url);
  const provided =
    url.searchParams.get("k") ||
    request.headers.get("x-krid-exotel-token") ||
    request.headers.get("x-exotel-webhook-token") ||
    "";

  if (!provided || !safeEqualString(provided, expected)) {
    return { ok: false as const, error: "Unauthorized webhook" };
  }
  return { ok: true as const };
}

export function isAllowedExotelRecordingUrl(raw: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "0.0.0.0" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return false;
  }

  // Block literal IPs (including cloud metadata ranges).
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) {
    return false;
  }

  if (host === "exotel.com" || host.endsWith(".exotel.com")) return true;
  if (host === "exotel.in" || host.endsWith(".exotel.in")) return true;
  // Exotel often stores recordings on their S3 buckets.
  if (host.includes("exotel") && host.endsWith(".amazonaws.com")) return true;

  return false;
}

function shouldAttachExotelBasicAuth(hostname: string) {
  const host = hostname.toLowerCase();
  return (
    host === "exotel.com" ||
    host.endsWith(".exotel.com") ||
    host === "exotel.in" ||
    host.endsWith(".exotel.in")
  );
}

export function exotelParams(request: Request, form?: FormData) {
  const url = new URL(request.url);
  const get = (key: string) => {
    const fromQuery = url.searchParams.get(key);
    if (fromQuery) return fromQuery;
    if (!form) return "";
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };

  const recordingUrl =
    get("RecordingUrl") ||
    get("Recording[Url]") ||
    get("recording_url") ||
    get("Stream[RecordingUrl]") ||
    "";

  return {
    callSid: get("CallSid") || get("callSid") || "",
    from: get("CallFrom") || get("From") || get("from") || "unknown",
    to: get("CallTo") || get("To") || get("to") || "",
    status: get("CallStatus") || get("Status") || "",
    recordingUrl,
    digits: get("digits") || get("Digits") || "",
  };
}

export function exotelFlowUrls(requestUrl?: string) {
  const base = publicBaseUrl(requestUrl);
  const secret = exotelWebhookSecret();
  const q = secret ? `?k=${encodeURIComponent(secret)}` : "";
  return {
    incoming: `${base}/api/exotel/incoming${q}`,
    greeting: `${base}/api/exotel/greeting${q}`,
    turn: `${base}/api/exotel/turn${q}`,
    reply: `${base}/api/exotel/reply${q}`,
    complete: `${base}/api/exotel/complete${q}`,
    webhookSecretConfigured: Boolean(secret),
  };
}

export async function fetchExotelRecording(recordingUrl: string) {
  if (!isAllowedExotelRecordingUrl(recordingUrl)) {
    throw new Error("Recording URL host is not allowed");
  }

  const parsed = new URL(recordingUrl);
  const headers: HeadersInit = {};
  if (shouldAttachExotelBasicAuth(parsed.hostname)) {
    const auth = exotelBasicAuthHeader();
    if (auth) headers.Authorization = auth;
  }

  const res = await fetch(recordingUrl, {
    headers,
    redirect: "error",
  });
  if (!res.ok) {
    throw new Error(`Could not download recording (${res.status})`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const contentType = res.headers.get("content-type") || "audio/mpeg";
  return { buf, contentType };
}
