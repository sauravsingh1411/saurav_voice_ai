import { createHmac, timingSafeEqual } from "crypto";
import { publicBaseUrl } from "./config";

export function hasExotel() {
  return Boolean(
    process.env.EXOTEL_ACCOUNT_SID?.trim() &&
      process.env.EXOTEL_API_KEY?.trim() &&
      process.env.EXOTEL_API_TOKEN?.trim(),
  );
}

export function exotelRegionBase() {
  const region = (process.env.EXOTEL_REGION || "in").toLowerCase();
  return region === "sg" || region === "singapore"
    ? "https://api.exotel.com"
    : "https://api.in.exotel.com";
}

/** Optional shared secret for Exotel webhook query (?token=). */
export function exotelWebhookToken() {
  return (
    process.env.EXOTEL_WEBHOOK_TOKEN?.trim() ||
    process.env.APP_INTERNAL_SECRET?.trim() ||
    process.env.EXOTEL_API_TOKEN?.trim() ||
    ""
  );
}

export function assertExotelWebhook(request: Request) {
  const expected = exotelWebhookToken();
  if (!expected) return { ok: true as const };
  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  if (!token) {
    return { ok: false as const, error: "Missing webhook token" };
  }
  try {
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(token, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return { ok: false as const, error: "Invalid webhook token" };
    }
  } catch {
    return { ok: false as const, error: "Invalid webhook token" };
  }
  return { ok: true as const };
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
  return {
    callSid: get("CallSid") || get("callSid") || "",
    from: get("CallFrom") || get("From") || get("from") || "unknown",
    to: get("CallTo") || get("To") || get("to") || "",
    status: get("CallStatus") || get("Status") || "",
    recordingUrl:
      get("RecordingUrl") ||
      get("Stream[RecordingUrl]") ||
      get("digits") ||
      "",
    digits: get("digits") || get("Digits") || "",
  };
}

export function exotelFlowUrls(requestUrl?: string) {
  const base = publicBaseUrl(requestUrl);
  const token = exotelWebhookToken();
  const q = token ? `?token=${encodeURIComponent(token)}` : "";
  return {
    incoming: `${base}/api/exotel/incoming${q}`,
    greeting: `${base}/api/exotel/greeting${q}`,
    complete: `${base}/api/exotel/complete${q}`,
    voicebot: `${base}/api/exotel/voicebot${q}`,
  };
}

export function signExotelState(callId: string) {
  const secret = exotelWebhookToken() || "krid";
  return createHmac("sha256", secret).update(callId).digest("hex").slice(0, 24);
}
