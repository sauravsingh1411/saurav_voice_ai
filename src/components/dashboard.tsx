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

  async function refreshAll() {
    const [settingsRes, callsRes, inboxRes] = await Promise.all([
      fetch("/api/settings"),
      fetch("/api/calls"),
      fetch("/api/whatsapp/inbox"),
    ]);
    if (!settingsRes.ok || !callsRes.ok || !inboxRes.ok) {
      throw new Error("Failed to load dashboard data");
    }
    const settings = await settingsRes.json();
    const callsJson = await callsRes.json();
    const inboxJson = await inboxRes.json();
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
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(persona),
      });
      if (!res.ok) throw new Error("Could not save profile");
      const data = await res.json();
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
    setTurnBusy(true);
    try {
      const res = await fetch("/api/demo/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from: callerNumber }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not start demo call");
      setActiveCall(data.call);
      setDraft("");
      playSpeech(data.audio as SpeechPayload);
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
      const res = await fetch("/api/demo/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callId: activeCall.id, text: draft.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Turn failed");
      setActiveCall(data.call);
      setDraft("");
      playSpeech(data.audio as SpeechPayload);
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
      const res = await fetch("/api/demo/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callId: activeCall.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not end call");
      setActiveCall(null);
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
              Phase 1: replace yourself on the call. Your twin answers as you —
              same vibe, your cloned voice — and only you get the WhatsApp
              brief afterwards.
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-2xl border border-border/80 bg-card/80 px-4 py-3 shadow-sm backdrop-blur">
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
                Twin
              </p>
              <p className="font-medium">
                {persona.agentEnabled ? "Answering as you" : "Paused"}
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
              : "WhatsApp brief mocked"}
          </Badge>
        </div>
      </header>

      {error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <section className="animate-soft-rise rounded-3xl border border-border/80 bg-card/75 p-5 shadow-sm backdrop-blur sm:p-6">
        <div className="mb-3 flex items-center gap-2">
          <Phone className="size-4 text-primary" />
          <h2 className="font-heading text-xl font-semibold">
            How your number activates the twin
          </h2>
        </div>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Your personal SIM cannot run AI audio by itself — the mobile network
          only connects two phones. Phase 1 uses{" "}
          <strong className="font-medium text-foreground">call forwarding</strong>:
          when someone dials your number, the call is forwarded to your Twin
          line. The twin talks as you (ChatGPT brain + your cloned voice). After
          hang-up, only you get the WhatsApp summary.
        </p>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-2">
          <Step label="Caller dials your phone" value={persona.personalPhone || "your number"} />
          <ArrowRight className="hidden size-4 text-muted-foreground sm:block" />
          <Step label="Forwarded to Twin line" value={persona.twinPhone || "Twilio / VoIP number"} />
          <ArrowRight className="hidden size-4 text-muted-foreground sm:block" />
          <Step label="Talks as you" value="ChatGPT + voice clone" />
          <ArrowRight className="hidden size-4 text-muted-foreground sm:block" />
          <Step label="Private brief" value="WhatsApp → you" />
        </div>
        <p className="mt-4 text-xs text-muted-foreground">
          Twilio (or Telnyx / Vapi) is just the phone pipe that receives the
          forwarded call — not a replacement for your identity. Without a
          telephony pipe, there is nowhere for the carrier to send the audio.
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="animate-soft-rise-delay space-y-5 rounded-3xl border border-border/80 bg-card/75 p-5 shadow-sm backdrop-blur sm:p-6">
          <div className="flex items-center gap-2">
            <AudioLines className="size-4 text-primary" />
            <h2 className="font-heading text-xl font-semibold">Be you</h2>
          </div>
          <p className="text-sm text-muted-foreground">
            No “I&apos;m busy / taking a message” energy. On the call, the twin{" "}
            <em>is</em> you.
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
                Brain = ChatGPT. Voice = OpenAI TTS (clone later). Phone =
                call-forward when ready. WhatsApp brief = private, for you only.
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
            Simulate a caller. Replies must feel like you — not a screening bot.
            Ending the call drafts your private WhatsApp brief.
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
                disabled={turnBusy || !persona.agentEnabled}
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
                    You are {persona.displayName} · {activeCall.transcript.length}{" "}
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
                        {m.role === "caller" ? "Caller" : persona.displayName}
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
                End call → WhatsApp brief to you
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
                        WhatsApp: {call.whatsappStatus}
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
