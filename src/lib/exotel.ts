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

export function exotelBasicAuthHeader() {
  const key = process.env.EXOTEL_API_KEY?.trim() || "";
  const token = process.env.EXOTEL_API_TOKEN?.trim() || "";
  if (!key || !token) return "";
  return `Basic ${Buffer.from(`${key}:${token}`).toString("base64")}`;
}

/** Webhooks are public HTTPS endpoints Exotel must reach; do not put secrets in URLs. */
export function assertExotelWebhook(_request: Request) {
  if (!hasExotel()) {
    return { ok: false as const, error: "Exotel not configured" };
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

  // Exotel sometimes nests RecordingUrl under Recording[Url] etc.
  const recordingUrl =
    get("RecordingUrl") ||
    get("Recording[Url]") ||
    get("recording_url") ||
    get("Stream[RecordingUrl]") ||
    "";

  return {
    callSid: get("CallSid") || get("callSid") || get("CallSid") || "",
    from: get("CallFrom") || get("From") || get("from") || "unknown",
    to: get("CallTo") || get("To") || get("to") || "",
    status: get("CallStatus") || get("Status") || "",
    recordingUrl,
    digits: get("digits") || get("Digits") || "",
  };
}

export function exotelFlowUrls(requestUrl?: string) {
  const base = publicBaseUrl(requestUrl);
  return {
    incoming: `${base}/api/exotel/incoming`,
    greeting: `${base}/api/exotel/greeting`,
    turn: `${base}/api/exotel/turn`,
    reply: `${base}/api/exotel/reply`,
    complete: `${base}/api/exotel/complete`,
  };
}

export async function fetchExotelRecording(recordingUrl: string) {
  const auth = exotelBasicAuthHeader();
  const res = await fetch(recordingUrl, {
    headers: auth ? { Authorization: auth } : {},
  });
  if (!res.ok) {
    throw new Error(`Could not download recording (${res.status})`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const contentType = res.headers.get("content-type") || "audio/mpeg";
  return { buf, contentType };
}
