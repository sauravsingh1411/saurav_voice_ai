"use client";

import { useEffect, useState, useTransition } from "react";
import {
  Phone,
  PhoneOff,
  Send,
  LoaderCircle,
  MessageSquareText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import type {
  CallRecord,
  CallStats,
  PersonaSettings,
  WhatsAppMessage,
} from "@/lib/types";

type Tab = "dashboard" | "profile";

type SpeechPayload = {
  mimeType: string;
  base64: string;
} | null;

const emptyPersona: PersonaSettings = {
  displayName: "",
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
  openaiTtsVoice: "onyx",
  voiceGender: "male",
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
            ? "Invalid server response. Refresh and try again."
            : `Request failed (${res.status}). Sign in if asked.`,
        );
      }
    } else if (/sign.?up|sign.?in|log.?in/i.test(raw) || res.status === 401) {
      throw new Error("Sign in to Cursor to use Twin.");
    } else {
      throw new Error(`Request failed (${res.status}).`);
    }
  }
  if (!res.ok) {
    throw new Error(
      typeof data.error === "string" ? data.error : `Request failed (${res.status})`,
    );
  }
  return data as T;
}

function playSpeech(audio: SpeechPayload) {
  if (!audio?.base64) return;
  const el = new Audio(`data:${audio.mimeType};base64,${audio.base64}`);
  void el.play().catch(() => undefined);
}

export function Dashboard() {
  const [tab, setTab] = useState<Tab>("dashboard");
  const [persona, setPersona] = useState<PersonaSettings>(emptyPersona);
  const [stats, setStats] = useState<CallStats>({
    received: 0,
    picked: 0,
    missed: 0,
  });
  const [inbox, setInbox] = useState<WhatsAppMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [pending, startTransition] = useTransition();

  const [activeCall, setActiveCall] = useState<CallRecord | null>(null);
  const [callerNumber, setCallerNumber] = useState("+91 98765 43210");
  const [draft, setDraft] = useState("");
  const [turnBusy, setTurnBusy] = useState(false);
  const [lastBrief, setLastBrief] = useState<string | null>(null);

  async function refreshAll() {
    const [settings, inboxJson] = await Promise.all([
      apiFetch<{ persona: PersonaSettings; stats: CallStats }>("/api/settings"),
      apiFetch<{ messages: WhatsAppMessage[] }>("/api/whatsapp/inbox"),
    ]);
    setPersona(settings.persona);
    setStats(settings.stats);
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

  async function saveProfile(patch?: Partial<PersonaSettings>) {
    setSaveState("saving");
    setError(null);
    const body = patch ?? {
      displayName: persona.displayName,
      personalPhone: persona.personalPhone,
      ownerWhatsApp: persona.ownerWhatsApp,
      twinPhone: persona.twinPhone,
      voiceGender: persona.voiceGender,
      agentEnabled: persona.agentEnabled,
    };
    try {
      const data = await apiFetch<{ persona: PersonaSettings; stats: CallStats }>(
        "/api/settings",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      setPersona(data.persona);
      setStats(data.stats);
      setSaveState("saved");
      setTimeout(() => setSaveState("idle"), 1400);
    } catch (e) {
      setSaveState("idle");
      setError(e instanceof Error ? e.message : "Save failed");
    }
  }

  async function toggleAgent(checked: boolean) {
    setPersona((p) => ({ ...p, agentEnabled: checked }));
    await saveProfile({ agentEnabled: checked });
  }

  async function startDemo() {
    setError(null);
    setLastBrief(null);
    setTurnBusy(true);
    try {
      if (!persona.agentEnabled) {
        await toggleAgent(true);
      }
      const data = await apiFetch<{ call: CallRecord; audio: SpeechPayload }>(
        "/api/demo/start",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ from: callerNumber }),
        },
      );
      setActiveCall(data.call);
      setDraft("");
      playSpeech(data.audio);
      await refreshAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start test call");
    } finally {
      setTurnBusy(false);
    }
  }

  async function sendTurn() {
    if (!activeCall || !draft.trim()) return;
    setTurnBusy(true);
    setError(null);
    try {
      const data = await apiFetch<{ call: CallRecord; audio: SpeechPayload }>(
        "/api/demo/turn",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ callId: activeCall.id, text: draft.trim() }),
        },
      );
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
        delivery: { body?: string };
      }>("/api/demo/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callId: activeCall.id }),
      });
      setActiveCall(null);
      setLastBrief(
        data.delivery?.body || data.call?.whatsappPreview || "Brief ready.",
      );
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
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-6 sm:px-6">
      <header className="mb-6 flex items-center justify-between gap-4 border-b border-border/70 pb-4">
        <p className="font-heading text-3xl font-extrabold tracking-tight text-primary">
          Twin
        </p>
        <nav className="flex gap-1 rounded-full bg-secondary/80 p-1">
          <TabButton
            active={tab === "dashboard"}
            onClick={() => setTab("dashboard")}
            label="Dashboard"
          />
          <TabButton
            active={tab === "profile"}
            onClick={() => setTab("profile")}
            label="Profile"
          />
        </nav>
      </header>

      {error ? (
        <div className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {tab === "dashboard" ? (
        <div className="space-y-6">
          <section className="flex items-center justify-between rounded-2xl border border-border/80 bg-card/80 px-5 py-4">
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
                Agent
              </p>
              <p className="font-heading text-xl font-semibold">
                {persona.agentEnabled ? "On" : "Off"}
              </p>
            </div>
            <Switch
              checked={persona.agentEnabled}
              onCheckedChange={(checked) => void toggleAgent(checked)}
            />
          </section>

          <section className="grid grid-cols-3 gap-3">
            <StatCard label="Calls got" value={stats.received} />
            <StatCard label="Picked" value={stats.picked} />
            <StatCard label="Missed" value={stats.missed} />
          </section>

          {lastBrief ? (
            <section className="rounded-2xl border border-primary/25 bg-[#e7f8ef] p-4 text-sm text-[#0b3d2c]">
              <div className="mb-2 flex items-center gap-2 font-medium">
                <MessageSquareText className="size-4" />
                WhatsApp brief
              </div>
              <pre className="whitespace-pre-wrap font-sans leading-relaxed">
                {lastBrief}
              </pre>
            </section>
          ) : null}

          <section className="rounded-2xl border border-border/80 bg-card/80 p-5">
            <h2 className="font-heading text-lg font-semibold">Test call</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Practice before real calls. Twin uses your style and discloses it is
              AI. Voice follows male/female.
            </p>

            {!activeCall ? (
              <div className="mt-4 space-y-3">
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
                  Start test call
                </Button>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <p className="text-sm font-medium">Live · {activeCall.from}</p>
                <ScrollArea className="h-52 rounded-xl border border-border/70 bg-background/60 p-3">
                  <div className="space-y-2 pr-2">
                    {activeCall.transcript.map((m) => (
                      <div
                        key={m.id}
                        className={`max-w-[90%] rounded-xl px-3 py-2 text-sm ${
                          m.role === "caller"
                            ? "ml-auto bg-accent text-accent-foreground"
                            : "bg-secondary"
                        }`}
                      >
                        <p className="mb-0.5 text-[10px] uppercase opacity-60">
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
                  End call → WhatsApp brief
                </Button>
              </div>
            )}
          </section>

          {inbox.length > 0 ? (
            <section className="space-y-3">
              <h2 className="font-heading text-lg font-semibold">
                Recent briefs
              </h2>
              {inbox.slice(0, 5).map((msg) => (
                <article
                  key={msg.id}
                  className="rounded-xl border border-border/70 bg-[#e7f8ef] p-3 text-sm text-[#0b3d2c]"
                >
                  <p className="mb-1 text-[10px] uppercase opacity-60">
                    {msg.status} · {msg.to}
                  </p>
                  <pre className="whitespace-pre-wrap font-sans">{msg.body}</pre>
                </article>
              ))}
            </section>
          ) : null}
        </div>
      ) : (
        <div className="space-y-5 rounded-2xl border border-border/80 bg-card/80 p-5">
          <div>
            <h2 className="font-heading text-xl font-semibold">Profile</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Only these fields. Tone and answers are pre-built.
            </p>
          </div>

          <Field label="Your name">
            <Input
              value={persona.displayName}
              onChange={(e) =>
                setPersona((p) => ({ ...p, displayName: e.target.value }))
              }
            />
          </Field>

          <Field label="Mobile where agent should run">
            <Input
              placeholder="+91…"
              value={persona.personalPhone}
              onChange={(e) =>
                setPersona((p) => ({ ...p, personalPhone: e.target.value }))
              }
            />
          </Field>

          <Field label="WhatsApp for briefs">
            <Input
              placeholder="+91…"
              value={persona.ownerWhatsApp}
              onChange={(e) =>
                setPersona((p) => ({ ...p, ownerWhatsApp: e.target.value }))
              }
            />
          </Field>

          <Field label="Forwarding / Twin number">
            <Input
              placeholder="Exotel or Twilio number"
              value={persona.twinPhone}
              onChange={(e) =>
                setPersona((p) => ({ ...p, twinPhone: e.target.value }))
              }
            />
          </Field>

          <div className="space-y-2">
            <Label className="text-xs uppercase tracking-[0.12em] text-muted-foreground">
              Voice
            </Label>
            <div className="grid grid-cols-2 gap-2">
              <GenderButton
                active={persona.voiceGender === "male"}
                label="Male"
                onClick={() =>
                  setPersona((p) => ({
                    ...p,
                    voiceGender: "male",
                    openaiTtsVoice: "onyx",
                  }))
                }
              />
              <GenderButton
                active={persona.voiceGender === "female"}
                label="Female"
                onClick={() =>
                  setPersona((p) => ({
                    ...p,
                    voiceGender: "female",
                    openaiTtsVoice: "coral",
                  }))
                }
              />
            </div>
          </div>

          <Button
            className="w-full"
            onClick={() => void saveProfile()}
            disabled={saveState === "saving"}
          >
            {saveState === "saving"
              ? "Saving…"
              : saveState === "saved"
                ? "Saved"
                : "Save profile"}
          </Button>
        </div>
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
        active
          ? "bg-background text-foreground shadow-sm"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
    </button>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-border/80 bg-card/80 px-3 py-4 text-center">
      <p className="font-heading text-3xl font-bold tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{label}</p>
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

function GenderButton({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl border px-4 py-3 text-sm font-medium transition ${
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-background text-foreground hover:bg-secondary"
      }`}
    >
      {label}
    </button>
  );
}
