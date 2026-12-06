"use client";

import { useEffect, useState, useTransition } from "react";
import {
  Phone,
  PhoneOff,
  Send,
  LoaderCircle,
  X,
  Pencil,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import { callOutcome } from "@/lib/call-outcome";
import type {
  CallRecord,
  CallStats,
  PersonaSettings,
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
  profileSaved: false,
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
      throw new Error("Sign in to Cursor to use Krid.");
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

function summaryText(call: CallRecord) {
  return (
    call.whatsappPreview ||
    (call.summary
      ? [
          call.summary.headline,
          call.summary.overview,
          ...(call.summary.keyPoints || []).map((p) => `• ${p}`),
          call.summary.actionNeeded
            ? `Action: ${call.summary.suggestedReply}`
            : "",
        ]
          .filter(Boolean)
          .join("\n")
      : "")
  );
}

export function Dashboard() {
  const [tab, setTab] = useState<Tab>("dashboard");
  const [persona, setPersona] = useState<PersonaSettings>(emptyPersona);
  const [draftPersona, setDraftPersona] = useState<PersonaSettings>(emptyPersona);
  const [editingProfile, setEditingProfile] = useState(false);
  const [stats, setStats] = useState<CallStats>({
    received: 0,
    picked: 0,
    missed: 0,
  });
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [selectedCall, setSelectedCall] = useState<CallRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [pending, startTransition] = useTransition();

  const [activeCall, setActiveCall] = useState<CallRecord | null>(null);
  const [callerNumber, setCallerNumber] = useState("+91 98765 43210");
  const [draft, setDraft] = useState("");
  const [turnBusy, setTurnBusy] = useState(false);
  const [phoneSetup, setPhoneSetup] = useState<{
    configured: boolean;
    needsSecret?: boolean;
    flow: Record<string, string>;
    note: string;
  } | null>(null);

  async function refreshAll() {
    const [settings, callsJson, setup] = await Promise.all([
      apiFetch<{
        persona: PersonaSettings;
        stats: CallStats;
        integrations?: { exotel?: boolean };
      }>("/api/settings"),
      apiFetch<{ calls: CallRecord[] }>("/api/calls"),
      apiFetch<{
        configured: boolean;
        needsSecret?: boolean;
        flow: Record<string, string>;
        note: string;
      }>("/api/exotel/setup").catch(() => null),
    ]);
    setPersona(settings.persona);
    setDraftPersona(settings.persona);
    setStats(settings.stats);
    setCalls(callsJson.calls);
    if (setup) setPhoneSetup(setup);
    if (!settings.persona.profileSaved) {
      setEditingProfile(true);
    }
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

  async function saveProfile() {
    setSaveState("saving");
    setError(null);
    try {
      const data = await apiFetch<{ persona: PersonaSettings; stats: CallStats }>(
        "/api/settings",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            displayName: draftPersona.displayName,
            personalPhone: draftPersona.personalPhone,
            ownerWhatsApp: draftPersona.ownerWhatsApp,
            twinPhone: draftPersona.twinPhone,
            voiceGender: draftPersona.voiceGender,
            agentEnabled: draftPersona.agentEnabled,
          }),
        },
      );
      setPersona(data.persona);
      setDraftPersona(data.persona);
      setStats(data.stats);
      setEditingProfile(false);
      setSaveState("saved");
      setTimeout(() => setSaveState("idle"), 1200);
    } catch (e) {
      setSaveState("idle");
      setError(e instanceof Error ? e.message : "Save failed");
    }
  }

  async function toggleAgent(checked: boolean) {
    setPersona((p) => ({ ...p, agentEnabled: checked }));
    setDraftPersona((p) => ({ ...p, agentEnabled: checked }));
    try {
      const data = await apiFetch<{ persona: PersonaSettings; stats: CallStats }>(
        "/api/settings",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ agentEnabled: checked }),
        },
      );
      setPersona(data.persona);
      setDraftPersona(data.persona);
      setStats(data.stats);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update agent");
    }
  }

  async function startDemo() {
    setError(null);
    setTurnBusy(true);
    try {
      if (!persona.agentEnabled) await toggleAgent(true);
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
      // Refresh stats/calls — test calls must not change real dashboard numbers.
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
      await apiFetch("/api/demo/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callId: activeCall.id }),
      });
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
        Loading Krid…
      </div>
    );
  }

  return (
    <div className="relative mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-6 sm:px-6">
      <header className="mb-6 flex items-center justify-between gap-4 border-b border-border/70 pb-4">
        <div>
          <p className="font-heading text-3xl font-extrabold tracking-tight text-primary">
            Krid
          </p>
          <p className="text-xs text-muted-foreground">AI call assistant</p>
        </div>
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
          <section className="flex items-center justify-between rounded-2xl border border-border/80 bg-card/90 px-5 py-4 shadow-sm">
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
          <p className="text-xs text-muted-foreground">
            Counts real phone calls only. Test calls never change these numbers.
          </p>

          {phoneSetup ? (
            <section className="rounded-2xl border border-border/80 bg-card/90 p-5 shadow-sm">
              <h2 className="font-heading text-lg font-semibold">
                Live phone — 3 steps in Exotel
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Your Flow Builder has no Play button. Use Greeting. WhatsApp
                later — this only gets the agent speaking on a real call.
              </p>
              {phoneSetup.needsSecret ? (
                <p className="mt-3 rounded-xl bg-secondary/80 px-3 py-2 text-sm">
                  First add secret{" "}
                  <code className="text-xs">EXOTEL_WEBHOOK_TOKEN</code> (any
                  random password) in Grok Build Secrets, then refresh this
                  page. The URLs below need it.
                </p>
              ) : null}
              <ol className="mt-3 list-decimal space-y-3 pl-5 text-sm">
                <li>
                  <span className="font-medium">Click Passthru</span> (already
                  on Call Start) → paste this URL → Method GET → Apply
                  <code className="mt-1 block break-all rounded-lg bg-secondary/70 px-2 py-1.5 text-xs">
                    {phoneSetup.flow.passthruUrl}
                  </code>
                </li>
                <li>
                  <span className="font-medium">Drag Greeting</span> under
                  Passthru → pick “Read text like a robot” / dynamic URL → paste
                  this → Apply
                  <code className="mt-1 block break-all rounded-lg bg-secondary/70 px-2 py-1.5 text-xs">
                    {phoneSetup.flow.greetingUrl}
                  </code>
                </li>
                <li>
                  <span className="font-medium">Drag Hangup</span> after Greeting
                  → click <span className="font-medium">SAVE</span> → call your
                  Exotel trial number.
                </li>
              </ol>
              <p className="mt-3 text-xs text-muted-foreground">
                {phoneSetup.note}
              </p>
            </section>
          ) : null}

          <section className="rounded-2xl border border-border/80 bg-card/90 p-5 shadow-sm">
            <h2 className="font-heading text-lg font-semibold">Test call</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Practice voice and replies. Does not appear in the call log.
            </p>

            {!activeCall ? (
              <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                <Input
                  className="flex-1"
                  value={callerNumber}
                  onChange={(e) => setCallerNumber(e.target.value)}
                  placeholder="Caller number"
                />
                <Button
                  className="gap-2 sm:w-auto"
                  onClick={startDemo}
                  disabled={turnBusy}
                >
                  <Phone className="size-4" />
                  Start
                </Button>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <p className="text-sm font-medium">Live · {activeCall.from}</p>
                <ScrollArea className="h-40 rounded-xl border border-border/70 bg-background/60 p-3">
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
                  End test
                </Button>
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="font-heading text-lg font-semibold">Calls</h2>
            {calls.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                No real calls yet. When someone dials your Krid number, it shows
                here.
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-border/80 bg-card/90">
                {calls.map((call, i) => {
                  const outcome = callOutcome(call);
                  const brief = summaryText(call);
                  return (
                    <div
                      key={call.id}
                      className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm ${
                        i > 0 ? "border-t border-border/60" : ""
                      }`}
                    >
                      <p className="min-w-[8rem] flex-1 font-medium tabular-nums">
                        {call.from}
                      </p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          outcome === "picked"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {outcome}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {call.answeredBy === "me" ? "me" : "agent"}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        className="ml-auto h-8"
                        disabled={!brief}
                        onClick={() => setSelectedCall(call)}
                      >
                        WhatsApp summary
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="rounded-2xl border border-border/80 bg-card/90 p-5 shadow-sm">
          <div className="mb-5 flex items-start justify-between gap-3">
            <div>
              <h2 className="font-heading text-xl font-semibold">Profile</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Your numbers and voice for Krid.
              </p>
            </div>
            {persona.profileSaved && !editingProfile ? (
              <Button
                variant="outline"
                className="gap-2"
                onClick={() => {
                  setDraftPersona(persona);
                  setEditingProfile(true);
                }}
              >
                <Pencil className="size-4" />
                Edit
              </Button>
            ) : null}
          </div>

          {!editingProfile && persona.profileSaved ? (
            <div className="space-y-4">
              <ProfileRow label="Name" value={persona.displayName || "—"} />
              <ProfileRow
                label="Mobile where agent runs"
                value={persona.personalPhone || "—"}
              />
              <ProfileRow
                label="WhatsApp for briefs"
                value={persona.ownerWhatsApp || "—"}
              />
              <ProfileRow
                label="Forwarding / Twin number"
                value={persona.twinPhone || "—"}
              />
              <ProfileRow
                label="Voice"
                value={persona.voiceGender === "female" ? "Female" : "Male"}
              />
            </div>
          ) : (
            <div className="space-y-4">
              <Field label="Your name">
                <Input
                  value={draftPersona.displayName}
                  onChange={(e) =>
                    setDraftPersona((p) => ({
                      ...p,
                      displayName: e.target.value,
                    }))
                  }
                />
              </Field>
              <Field label="Mobile where agent should run">
                <Input
                  placeholder="+91…"
                  value={draftPersona.personalPhone}
                  onChange={(e) =>
                    setDraftPersona((p) => ({
                      ...p,
                      personalPhone: e.target.value,
                    }))
                  }
                />
              </Field>
              <Field label="WhatsApp for briefs">
                <Input
                  placeholder="+91…"
                  value={draftPersona.ownerWhatsApp}
                  onChange={(e) =>
                    setDraftPersona((p) => ({
                      ...p,
                      ownerWhatsApp: e.target.value,
                    }))
                  }
                />
              </Field>
              <Field label="Your Exotel trial number">
                <Input
                  placeholder="+91… (Exotel)"
                  value={draftPersona.twinPhone}
                  onChange={(e) =>
                    setDraftPersona((p) => ({
                      ...p,
                      twinPhone: e.target.value,
                    }))
                  }
                />
              </Field>
              <div className="space-y-2">
                <Label className="text-xs uppercase tracking-[0.12em] text-muted-foreground">
                  Voice
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  <GenderButton
                    active={draftPersona.voiceGender === "male"}
                    label="Male"
                    onClick={() =>
                      setDraftPersona((p) => ({
                        ...p,
                        voiceGender: "male",
                        openaiTtsVoice: "onyx",
                      }))
                    }
                  />
                  <GenderButton
                    active={draftPersona.voiceGender === "female"}
                    label="Female"
                    onClick={() =>
                      setDraftPersona((p) => ({
                        ...p,
                        voiceGender: "female",
                        openaiTtsVoice: "coral",
                      }))
                    }
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-2">
                <Button
                  className="flex-1"
                  onClick={() => void saveProfile()}
                  disabled={saveState === "saving"}
                >
                  {saveState === "saving"
                    ? "Saving…"
                    : saveState === "saved"
                      ? "Saved"
                      : "Save profile"}
                </Button>
                {persona.profileSaved ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setDraftPersona(persona);
                      setEditingProfile(false);
                    }}
                  >
                    Cancel
                  </Button>
                ) : null}
              </div>
            </div>
          )}
        </div>
      )}

      {selectedCall ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 bg-black/30"
            aria-label="Close summary"
            onClick={() => setSelectedCall(null)}
          />
          <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-border bg-background shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <p className="font-heading text-lg font-semibold">
                  WhatsApp summary
                </p>
                <p className="text-xs text-muted-foreground">
                  {selectedCall.from}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSelectedCall(null)}
              >
                <X className="size-4" />
              </Button>
            </div>
            <ScrollArea className="flex-1 p-4">
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">
                {summaryText(selectedCall) || "No summary for this call yet."}
              </pre>
            </ScrollArea>
          </aside>
        </>
      ) : null}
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
    <div className="rounded-2xl border border-border/80 bg-card/90 px-3 py-4 text-center shadow-sm">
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

function ProfileRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-b border-border/50 pb-3 last:border-0 last:pb-0">
      <p className="text-xs uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-sm font-medium">{value}</p>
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
