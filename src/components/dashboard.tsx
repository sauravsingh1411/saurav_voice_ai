"use client";

import { useEffect, useState, useTransition } from "react";
import {
  Phone,
  MessageSquareText,
  Mic,
  ShieldCheck,
  Sparkles,
  LoaderCircle,
  PhoneOff,
  Send,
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
  twilioVoice: boolean;
  twilioWhatsApp: boolean;
};

const emptyPersona: PersonaSettings = {
  displayName: "Saurav",
  ownerWhatsApp: "",
  greeting: "",
  aboutYou: "",
  speakingStyle: "",
  commonPhrases: "",
  canCommitTo: "",
  neverDo: "",
  escalateWhen: "",
  agentEnabled: true,
};

export function Dashboard() {
  const [persona, setPersona] = useState<PersonaSettings>(emptyPersona);
  const [integrations, setIntegrations] = useState<Integrations>({
    openai: false,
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
      if (!res.ok) throw new Error("Could not save persona");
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
        Loading StandIn…
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8">
      <header className="animate-soft-rise flex flex-col gap-5 border-b border-border/70 pb-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-heading text-4xl font-extrabold tracking-tight text-primary sm:text-5xl">
              StandIn
            </p>
            <p className="mt-2 max-w-xl text-base text-muted-foreground sm:text-lg">
              Answers your calls like you, then drops a WhatsApp brief so you
              only reconnect when it matters.
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-2xl border border-border/80 bg-card/80 px-4 py-3 shadow-sm backdrop-blur">
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
                Agent
              </p>
              <p className="font-medium">
                {persona.agentEnabled ? "Live screening" : "Paused"}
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
            {integrations.openai ? "OpenAI connected" : "OpenAI mock mode"}
          </Badge>
          <Badge variant={integrations.twilioVoice ? "default" : "secondary"}>
            {integrations.twilioVoice ? "Twilio voice ready" : "Phone via Twilio later"}
          </Badge>
          <Badge variant={integrations.twilioWhatsApp ? "default" : "secondary"}>
            {integrations.twilioWhatsApp
              ? "WhatsApp delivery live"
              : "WhatsApp mocked in-app"}
          </Badge>
        </div>
      </header>

      {error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="animate-soft-rise-delay space-y-5 rounded-3xl border border-border/80 bg-card/75 p-5 shadow-sm backdrop-blur sm:p-6">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            <h2 className="font-heading text-xl font-semibold">Your voice profile</h2>
          </div>
          <p className="text-sm text-muted-foreground">
            Teach StandIn how you sound and what it may promise on your behalf.
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Display name">
              <Input
                value={persona.displayName}
                onChange={(e) =>
                  setPersona((p) => ({ ...p, displayName: e.target.value }))
                }
              />
            </Field>
            <Field label="Your WhatsApp (E.164)">
              <Input
                placeholder="+9198XXXXXXXX"
                value={persona.ownerWhatsApp}
                onChange={(e) =>
                  setPersona((p) => ({ ...p, ownerWhatsApp: e.target.value }))
                }
              />
            </Field>
          </div>

          <Field label="Opening greeting">
            <Textarea
              rows={2}
              value={persona.greeting}
              onChange={(e) =>
                setPersona((p) => ({ ...p, greeting: e.target.value }))
              }
            />
          </Field>
          <Field label="About you">
            <Textarea
              rows={3}
              value={persona.aboutYou}
              onChange={(e) =>
                setPersona((p) => ({ ...p, aboutYou: e.target.value }))
              }
            />
          </Field>
          <Field label="Speaking style">
            <Textarea
              rows={2}
              value={persona.speakingStyle}
              onChange={(e) =>
                setPersona((p) => ({ ...p, speakingStyle: e.target.value }))
              }
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phrases you use">
              <Textarea
                rows={3}
                value={persona.commonPhrases}
                onChange={(e) =>
                  setPersona((p) => ({ ...p, commonPhrases: e.target.value }))
                }
              />
            </Field>
            <Field label="Escalate when">
              <Textarea
                rows={3}
                value={persona.escalateWhen}
                onChange={(e) =>
                  setPersona((p) => ({ ...p, escalateWhen: e.target.value }))
                }
              />
            </Field>
            <Field label="Allowed to commit">
              <Textarea
                rows={3}
                value={persona.canCommitTo}
                onChange={(e) =>
                  setPersona((p) => ({ ...p, canCommitTo: e.target.value }))
                }
              />
            </Field>
            <Field label="Never do">
              <Textarea
                rows={3}
                value={persona.neverDo}
                onChange={(e) =>
                  setPersona((p) => ({ ...p, neverDo: e.target.value }))
                }
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={savePersona} disabled={saveState === "saving"}>
              {saveState === "saving" ? "Saving…" : "Save persona"}
            </Button>
            {saveState === "saved" ? (
              <span className="text-sm text-primary">Saved</span>
            ) : null}
          </div>
        </section>

        <section className="animate-soft-rise space-y-5 rounded-3xl border border-border/80 bg-card/75 p-5 shadow-sm backdrop-blur sm:p-6">
          <div className="flex items-center gap-2">
            <Mic className="size-4 text-primary" />
            <h2 className="font-heading text-xl font-semibold">Demo call</h2>
          </div>
          <p className="text-sm text-muted-foreground">
            Simulate a caller. When you hang up, StandIn writes a summary and
            queues a WhatsApp brief.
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
                Start screened call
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
                    Demo · {activeCall.transcript.length} turns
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
                        {m.role === "caller" ? "Caller" : "StandIn"}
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
                End call & send WhatsApp brief
              </Button>
            </div>
          )}

          <Separator />

          <div className="space-y-2 text-sm text-muted-foreground">
            <div className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
              <p>
                Real phones: point a Twilio number voice webhook to{" "}
                <code className="rounded bg-secondary px-1 py-0.5 text-xs">
                  /api/voice/incoming
                </code>{" "}
                and status callback to{" "}
                <code className="rounded bg-secondary px-1 py-0.5 text-xs">
                  /api/voice/status
                </code>
                .
              </p>
            </div>
          </div>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-border/80 bg-card/75 p-5 shadow-sm backdrop-blur sm:p-6">
          <div className="mb-4 flex items-center gap-2">
            <Phone className="size-4 text-primary" />
            <h2 className="font-heading text-xl font-semibold">Call log</h2>
          </div>
          {calls.length === 0 ? (
            <EmptyState text="No calls yet. Run a demo call to see summaries appear here." />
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
                        {call.summary.actionNeeded ? " · action needed" : ""}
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
              WhatsApp briefs
            </h2>
          </div>
          {inbox.length === 0 ? (
            <EmptyState text="After a call ends, the conversation brief shows up here — and sends for real once Twilio WhatsApp is configured." />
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
