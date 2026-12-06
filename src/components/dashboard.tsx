"use client";

import { useEffect, useState, useTransition } from "react";
import {
  Phone,
  MessageSquareText,
  Mic,
  LoaderCircle,
  PhoneOff,
  Send,
  AudioLines,
  ArrowRight,
  Brain,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import type {
  CallRecord,
  PersonaSettings,
  WhatsAppMessage,
} from "@/lib/types";

type Integrations = {
  openai: boolean;
  openaiTts: boolean;
  elevenLabs: boolean;
  twilioVoice: boolean;
  twilioWhatsApp: boolean;
};

type SpeechPayload = {
  mimeType: string;
  base64: string;
  voice?: string;
} | null;

type BriefDelivery = {
  status?: string;
  body?: string;
  error?: string;
  note?: string;
};

const TTS_VOICES = [
  "coral",
  "verse",
  "alloy",
  "ash",
  "ballad",
  "echo",
  "fable",
  "nova",
  "onyx",
  "sage",
  "shimmer",
] as const;

const emptyPersona: PersonaSettings = {
  displayName: "Saurav",
  ownerWhatsApp: "",
  personalPhone: "",
  twinPhone: "",
  greeting: "",
  aboutYou: "",
  speakingStyle: "",
  commonPhrases: "",
  knowledge: "",
  boundaries: "",
  elevenLabsVoiceId: "",
  openaiTtsVoice: "coral",
  agentEnabled: true,
};

async function apiFetch<T>(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(input, init);
  const contentType = res.headers.get("content-type") || "";
  const raw = await res.text();

  let data: Record<string, unknown> = {};
  if (raw.trim()) {
    if (contentType.includes("application/json") || raw.trim().startsWith("{")) {
      try {
        data = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        throw new Error(
          res.ok
            ? "Server returned invalid JSON. Refresh and try again."
            : `Request failed (${res.status}). Refresh and sign in if asked.`,
        );
      }
    } else if (
      /sign.?up|sign.?in|log.?in|create account/i.test(raw) ||
      res.status === 401 ||
      res.status === 403
    ) {
      throw new Error(
        "Sign in to Cursor is required for this private Twin app. Open the app while signed in, then retry.",
      );
    } else if (!res.ok) {
      throw new Error(`Request failed (${res.status}). Try again.`);
    } else {
      throw new Error("Unexpected server response. Refresh and try again.");
    }
  }

  if (!res.ok) {
    const err =
      typeof data.error === "string"
        ? data.error
        : `Request failed (${res.status})`;
    throw new Error(err);
  }

  return data as T;
}

function playSpeech(audio: SpeechPayload) {
  if (!audio?.base64) return;
  const src = `data:${audio.mimeType};base64,${audio.base64}`;
  const el = new Audio(src);
  void el.play().catch(() => {
    // Autoplay may be blocked until the user clicks; ignore.
  });
}

export function Dashboard() {
  const [persona, setPersona] = useState<PersonaSettings>(emptyPersona);
  const [integrations, setIntegrations] = useState<Integrations>({
    openai: false,
    openaiTts: false,
    elevenLabs: false,
    twilioVoice: false,
    twilioWhatsApp: false,
  });
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [inbox, setInbox] = useState<WhatsAppMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [pending, startTransition] = useTransition();

  const [activeCall, setActiveCall] = useState<CallRecord | null>(null);
  const [callerNumber, setCallerNumber] = useState("+91 98765 43210");
  const [draft, setDraft] = useState("");
  const [turnBusy, setTurnBusy] = useState(false);
  const [lastBrief, setLastBrief] = useState<{
    delivery: BriefDelivery;
    call: CallRecord | null;
  } | null>(null);

  async function refreshAll() {
    const [settings, callsJson, inboxJson] = await Promise.all([
      apiFetch<{ persona: PersonaSettings; integrations: Integrations }>(
        "/api/settings",
      ),
      apiFetch<{ calls: CallRecord[] }>("/api/calls"),
      apiFetch<{ messages: WhatsAppMessage[] }>("/api/whatsapp/inbox"),
    ]);
    setPersona(settings.persona);
    setIntegrations(settings.integrations);
    setCalls(callsJson.calls);
    setInbox(inboxJson.messages);
  }

  useEffect(() => {
    startTransition(async () => {
      try {
        await refreshAll();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Load failed");
      } finally {
        setLoading(false);
      }
    });
  }, []);

  async function savePersona() {
    setSaveState("saving");
    setError(null);
    try {
      const data = await apiFetch<{
        persona: PersonaSettings;
        integrations: Integrations;
      }>("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(persona),
      });
      setPersona(data.persona);
      setIntegrations(data.integrations);
      setSaveState("saved");
      setTimeout(() => setSaveState("idle"), 1600);
    } catch (e) {
      setSaveState("idle");
      setError(e instanceof Error ? e.message : "Save failed");
    }
  }

  async function startDemo() {
    setError(null);
    setLastBrief(null);
    setTurnBusy(true);
    try {
      const data = await apiFetch<{
        call: CallRecord;
        audio: SpeechPayload;
      }>("/api/demo/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from: callerNumber }),
      });
      setActiveCall(data.call);
      setPersona((p) => ({ ...p, agentEnabled: true }));
      setDraft("");
      playSpeech(data.audio);
      await refreshAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Demo start failed");
    } finally {
      setTurnBusy(false);
    }
  }

  async function sendTurn() {
    if (!activeCall || !draft.trim()) return;
    setTurnBusy(true);
    setError(null);
    try {
      const data = await apiFetch<{
        call: CallRecord;
        audio: SpeechPayload;
      }>("/api/demo/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callId: activeCall.id, text: draft.trim() }),
      });
      setActiveCall(data.call);
      setDraft("");
      playSpeech(data.audio);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Turn failed");
    } finally {
      setTurnBusy(false);
    }
  }

  async function endDemo() {
    if (!activeCall) return;
    setTurnBusy(true);
    setError(null);
    try {
      const data = await apiFetch<{
        call: CallRecord;
        delivery: BriefDelivery;
      }>("/api/demo/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callId: activeCall.id }),
      });
      setActiveCall(null);
      setLastBrief({
        delivery: data.delivery || {},
        call: data.call || null,
      });
      await refreshAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : "End call failed");
    } finally {
      setTurnBusy(false);
    }
  }

  if (loading || pending) {
    return (
      <div className="flex flex-1 items-center justify-center gap-3 p-10 text-muted-foreground">
        <LoaderCircle className="size-5 animate-spin" />
        Loading Twin…
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8">
      <header className="animate-soft-rise flex flex-col gap-5 border-b border-border/70 pb-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-heading text-4xl font-extrabold tracking-tight text-primary sm:text-5xl">
              Twin
            </p>
            <p className="mt-2 max-w-2xl text-base text-muted-foreground sm:text-lg">
              Your AI assistant answers in your style, clearly says it is AI,
              and only you get the WhatsApp brief afterwards.
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-2xl border border-border/80 bg-card/80 px-4 py-3 shadow-sm backdrop-blur">
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
                Twin
              </p>
              <p className="font-medium">
                {persona.agentEnabled ? "AI assistant on" : "Paused"}
              </p>
            </div>
            <Switch
              checked={persona.agentEnabled}
              onCheckedChange={(checked) =>
                setPersona((p) => ({ ...p, agentEnabled: checked }))
              }
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant={integrations.openai ? "default" : "secondary"}>
            {integrations.openai ? "ChatGPT brain on" : "ChatGPT key needed"}
          </Badge>
          <Badge variant={integrations.openaiTts ? "default" : "secondary"}>
            {integrations.openaiTts
              ? "OpenAI voice on"
              : "OpenAI voice needs key"}
          </Badge>
          <Badge variant="secondary">Voice clone later (optional)</Badge>
          <Badge variant={integrations.twilioVoice ? "default" : "secondary"}>
            {integrations.twilioVoice
              ? "Phone line connected"
              : "Phone line via call forward"}
          </Badge>
          <Badge variant={integrations.twilioWhatsApp ? "default" : "secondary"}>
            {integrations.twilioWhatsApp
              ? "WhatsApp live"
              : "WhatsApp brief in Twin inbox"}
          </Badge>
        </div>
      </header>

      {error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {lastBrief ? (
        <section className="animate-soft-rise rounded-3xl border border-primary/30 bg-[#e7f8ef] p-5 text-[#0b3d2c] shadow-sm sm:p-6">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <MessageSquareText className="size-4" />
              <h2 className="font-heading text-xl font-semibold">
                Private brief ready
              </h2>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="text-[#0b3d2c]"
              onClick={() => setLastBrief(null)}
            >
              <X className="size-4" />
            </Button>
          </div>
          <p className="mb-3 text-sm opacity-80">
            {lastBrief.delivery.status === "sent"
              ? "Sent to your WhatsApp."
              : lastBrief.delivery.note ||
                "Saved in Twin inbox below. Phone WhatsApp needs TWILIO_WHATSAPP_FROM."}
            {lastBrief.delivery.error
              ? ` (${lastBrief.delivery.error})`
              : ""}
          </p>
          <pre className="whitespace-pre-wrap rounded-2xl bg-white/70 p-4 font-sans text-sm leading-relaxed">
            {lastBrief.delivery.body ||
              lastBrief.call?.whatsappPreview ||
              "Brief generated."}
          </pre>
        </section>
      ) : null}

      <section className="animate-soft-rise rounded-3xl border border-border/80 bg-card/75 p-5 shadow-sm backdrop-blur sm:p-6">
        <div className="mb-3 flex items-center gap-2">
          <Phone className="size-4 text-primary" />
          <h2 className="font-heading text-xl font-semibold">
            How your number activates the twin
          </h2>
        </div>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Practice mode works now without a Twilio phone number. Real friend
          calls need call forwarding to a Twin VoIP line when your Twilio account
          can issue one.
        </p>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-2">
          <Step label="Caller dials your phone" value={persona.personalPhone || "your number"} />
          <ArrowRight className="hidden size-4 text-muted-foreground sm:block" />
          <Step label="Forwarded to Twin line" value={persona.twinPhone || "Twilio / VoIP number"} />
          <ArrowRight className="hidden size-4 text-muted-foreground sm:block" />
          <Step label="Talks as AI for you" value="ChatGPT + OpenAI voice" />
          <ArrowRight className="hidden size-4 text-muted-foreground sm:block" />
          <Step label="Private brief" value="Twin inbox → WhatsApp" />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="animate-soft-rise-delay space-y-5 rounded-3xl border border-border/80 bg-card/75 p-5 shadow-sm backdrop-blur sm:p-6">
          <div className="flex items-center gap-2">
            <AudioLines className="size-4 text-primary" />
            <h2 className="font-heading text-xl font-semibold">Your style</h2>
          </div>
          <p className="text-sm text-muted-foreground">
            Teach the assistant your tone and knowledge. It must tell callers it
            is an AI working for you — not pretend to be you.
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Your name">
              <Input
                value={persona.displayName}
                onChange={(e) =>
                  setPersona((p) => ({ ...p, displayName: e.target.value }))
                }
              />
            </Field>
            <Field label="WhatsApp for private briefs">
              <Input
                placeholder="+9198XXXXXXXX"
                value={persona.ownerWhatsApp}
                onChange={(e) =>
                  setPersona((p) => ({ ...p, ownerWhatsApp: e.target.value }))
                }
              />
            </Field>
            <Field label="Your personal phone">
              <Input
                placeholder="+91…"
                value={persona.personalPhone}
                onChange={(e) =>
                  setPersona((p) => ({ ...p, personalPhone: e.target.value }))
                }
              />
            </Field>
            <Field label="Twin line (forward target)">
              <Input
                placeholder="Twilio number once issued"
                value={persona.twinPhone}
                onChange={(e) =>
                  setPersona((p) => ({ ...p, twinPhone: e.target.value }))
                }
              />
            </Field>
          </div>

          <Field label="How you pick up">
            <Textarea
              rows={2}
              value={persona.greeting}
              onChange={(e) =>
                setPersona((p) => ({ ...p, greeting: e.target.value }))
              }
            />
          </Field>
          <Field label="Who you are">
            <Textarea
              rows={3}
              value={persona.aboutYou}
              onChange={(e) =>
                setPersona((p) => ({ ...p, aboutYou: e.target.value }))
              }
            />
          </Field>
          <Field label="How you talk">
            <Textarea
              rows={2}
              value={persona.speakingStyle}
              onChange={(e) =>
                setPersona((p) => ({ ...p, speakingStyle: e.target.value }))
              }
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phrases you actually use">
              <Textarea
                rows={3}
                value={persona.commonPhrases}
                onChange={(e) =>
                  setPersona((p) => ({ ...p, commonPhrases: e.target.value }))
                }
              />
            </Field>
            <Field label="Knowledge the twin can use">
              <Textarea
                rows={3}
                value={persona.knowledge}
                onChange={(e) =>
                  setPersona((p) => ({ ...p, knowledge: e.target.value }))
                }
              />
            </Field>
          </div>
          <Field label="Boundaries (still in character)">
            <Textarea
              rows={2}
              value={persona.boundaries}
              onChange={(e) =>
                setPersona((p) => ({ ...p, boundaries: e.target.value }))
              }
            />
          </Field>

          <Separator />

          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Mic className="size-4 text-primary" />
              <h3 className="font-heading text-lg font-semibold">
                Voice (OpenAI TTS for now)
              </h3>
            </div>
            <p className="text-sm text-muted-foreground">
              Using OpenAI speech — natural, included with your key. Not your
              exact clone yet; we can add cloning later if the project works.
            </p>
            <Field label="OpenAI TTS voice">
              <select
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                value={persona.openaiTtsVoice || "coral"}
                onChange={(e) =>
                  setPersona((p) => ({
                    ...p,
                    openaiTtsVoice: e.target.value,
                  }))
                }
              >
                {TTS_VOICES.map((voice) => (
                  <option key={voice} value={voice}>
                    {voice}
                  </option>
                ))}
              </select>
            </Field>
            <div className="flex items-start gap-2 rounded-2xl bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
              <Brain className="mt-0.5 size-3.5 shrink-0" />
              <p>
                Brain = ChatGPT. Voice = OpenAI TTS. Practice works without a
                phone line. WhatsApp brief always lands in Twin inbox; phone
                delivery needs Twilio WhatsApp.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={savePersona} disabled={saveState === "saving"}>
              {saveState === "saving" ? "Saving…" : "Save twin profile"}
            </Button>
            {saveState === "saved" ? (
              <span className="text-sm text-primary">Saved</span>
            ) : null}
          </div>
        </section>

        <section className="animate-soft-rise space-y-5 rounded-3xl border border-border/80 bg-card/75 p-5 shadow-sm backdrop-blur sm:p-6">
          <div className="flex items-center gap-2">
            <Mic className="size-4 text-primary" />
            <h2 className="font-heading text-xl font-semibold">Practice as you</h2>
          </div>
          <p className="text-sm text-muted-foreground">
            Simulate a caller. Ending the call always creates your private brief
            in Twin — even when phone WhatsApp is not configured yet.
          </p>

          {!activeCall ? (
            <div className="space-y-4">
              <Field label="Caller number">
                <Input
                  value={callerNumber}
                  onChange={(e) => setCallerNumber(e.target.value)}
                />
              </Field>
              <Button
                className="w-full gap-2"
                onClick={startDemo}
                disabled={turnBusy}
              >
                <Phone className="size-4" />
                Start practice call
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="relative flex items-center gap-3 rounded-2xl bg-secondary/70 px-4 py-3">
                <div className="live-ring relative flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Phone className="size-4" />
                </div>
                <div>
                  <p className="font-medium">Live with {activeCall.from}</p>
                  <p className="text-xs text-muted-foreground">
                    AI for {persona.displayName} · {activeCall.transcript.length}{" "}
                    turns
                  </p>
                </div>
              </div>

              <ScrollArea className="h-64 rounded-2xl border border-border/70 bg-background/60 p-3">
                <div className="space-y-3 pr-3">
                  {activeCall.transcript.map((m) => (
                    <div
                      key={m.id}
                      className={`max-w-[90%] rounded-2xl px-3 py-2 text-sm ${
                        m.role === "caller"
                          ? "ml-auto bg-accent text-accent-foreground"
                          : "bg-secondary text-secondary-foreground"
                      }`}
                    >
                      <p className="mb-1 text-[10px] uppercase tracking-wide opacity-70">
                        {m.role === "caller" ? "Caller" : "AI assistant"}
                      </p>
                      {m.text}
                    </div>
                  ))}
                </div>
              </ScrollArea>

              <div className="flex gap-2">
                <Input
                  placeholder="Caller says…"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void sendTurn();
                    }
                  }}
                />
                <Button
                  size="icon"
                  onClick={sendTurn}
                  disabled={turnBusy || !draft.trim()}
                >
                  <Send className="size-4" />
                </Button>
              </div>
              <Button
                variant="outline"
                className="w-full gap-2"
                onClick={endDemo}
                disabled={turnBusy}
              >
                <PhoneOff className="size-4" />
                End call → private brief
              </Button>
            </div>
          )}
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-border/80 bg-card/75 p-5 shadow-sm backdrop-blur sm:p-6">
          <div className="mb-4 flex items-center gap-2">
            <Phone className="size-4 text-primary" />
            <h2 className="font-heading text-xl font-semibold">Calls you handled</h2>
          </div>
          {calls.length === 0 ? (
            <EmptyState text="No calls yet. Practice once to see how the private brief looks." />
          ) : (
            <div className="space-y-3">
              {calls.map((call) => (
                <article
                  key={call.id}
                  className="rounded-2xl border border-border/70 bg-background/50 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">{call.from}</p>
                    <div className="flex gap-2">
                      <Badge variant="secondary">{call.source}</Badge>
                      <Badge
                        variant={
                          call.summary?.urgency === "high"
                            ? "destructive"
                            : "outline"
                        }
                      >
                        {call.status}
                      </Badge>
                    </div>
                  </div>
                  {call.summary ? (
                    <div className="mt-2 space-y-1 text-sm">
                      <p className="font-medium">{call.summary.headline}</p>
                      <p className="text-muted-foreground">
                        {call.summary.overview}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Brief: {call.whatsappStatus}
                        {call.summary.actionNeeded ? " · you may want to jump in" : ""}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-sm text-muted-foreground">
                      In progress…
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-3xl border border-border/80 bg-card/75 p-5 shadow-sm backdrop-blur sm:p-6">
          <div className="mb-4 flex items-center gap-2">
            <MessageSquareText className="size-4 text-primary" />
            <h2 className="font-heading text-xl font-semibold">
              Private WhatsApp briefs
            </h2>
          </div>
          {inbox.length === 0 ? (
            <EmptyState text="After each call, only you see this brief — the caller never hears that it exists." />
          ) : (
            <div className="space-y-3">
              {inbox.map((msg) => (
                <article
                  key={msg.id}
                  className="rounded-2xl border border-border/70 bg-[#e7f8ef] p-4 text-sm text-[#0b3d2c]"
                >
                  <div className="mb-2 flex items-center justify-between gap-2 text-xs uppercase tracking-wide opacity-70">
                    <span>To {msg.to || "you"}</span>
                    <span>{msg.status}</span>
                  </div>
                  <pre className="whitespace-pre-wrap font-sans leading-relaxed">
                    {msg.body}
                  </pre>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Step({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 flex-1 rounded-2xl border border-border/70 bg-background/50 px-3 py-2">
      <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </p>
      <p className="truncate text-sm font-medium">{value}</p>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label className="text-xs uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-background/40 px-4 py-8 text-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}
