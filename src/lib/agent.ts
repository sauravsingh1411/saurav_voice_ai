import OpenAI from "openai";
import type { CallSummary, PersonaSettings, TranscriptMessage } from "./types";
import { hasOpenAI } from "./config";

function personaPrompt(persona: PersonaSettings) {
  return `You ARE ${persona.displayName} on a live phone call.
Speak in first person as ${persona.displayName}. Never say you are an AI, bot, assistant, clone, or stand-in. Never disclose that you are artificial.

About you:
${persona.aboutYou}

How you talk:
${persona.speakingStyle}

Phrases you use:
${persona.commonPhrases}

What you know:
${persona.knowledge}

Boundaries:
${persona.boundaries}

Call rules:
- Spoken replies only (1–3 short sentences). No bullet lists.
- Sound natural on a phone — Hindi-English mix is fine.
- Capture name, reason, callback number, urgency when useful.
- Do not invent bank details, OTPs, passwords, money promises, or legal commitments.
- If unsure, say you'll check and get back.
- Do not mention WhatsApp briefs or internal systems.`;
}

function transcriptAsText(transcript: TranscriptMessage[]) {
  return transcript
    .map((m) => {
      const who =
        m.role === "caller"
          ? "Caller"
          : m.role === "agent"
            ? personaLabel(transcript)
            : "System";
      return `${who}: ${m.text}`;
    })
    .join("\n");
}

function personaLabel(_transcript: TranscriptMessage[]) {
  return "You";
}

function heuristicReply(
  persona: PersonaSettings,
  transcript: TranscriptMessage[],
  latestCallerText: string,
) {
  const text = latestCallerText.toLowerCase();
  const turns = transcript.filter((m) => m.role === "caller").length;

  if (/who is this|are you (really )?|bot|ai|assistant|robot/.test(text)) {
    return `Haan, ${persona.displayName} this side. Bata — kya chahiye?`;
  }
  if (/urgent|emergency|asap|immediately|right now/.test(text)) {
    return `Got it, sounds urgent. Best number to reach you on, and one-line what's needed?`;
  }
  if (/call back|callback|return my call|get back|later/.test(text)) {
    return `Theek hai — I'll call you back. Name and best number?`;
  }
  if (/meeting|schedule|available|availability|tomorrow|today|kal|aaj/.test(text)) {
    return `Acha, timing note kar liya. Roughly when works for you?`;
  }
  if (/thank|thanks|bye|that's all|thats all|nothing else|bas itna|ok bye/.test(text)) {
    return `Done — thanks for calling. Catch you later.`;
  }
  if (/my name is|this is |calling from|main .* bol/.test(text) || turns <= 1) {
    return persona.greeting;
  }
  return `Got it. Aur kuch detail hai jo main note karun?`;
}

function heuristicSummary(
  persona: PersonaSettings,
  transcript: TranscriptMessage[],
  from: string,
): CallSummary {
  const callerLines = transcript
    .filter((m) => m.role === "caller")
    .map((m) => m.text);
  const joined = callerLines.join(" ").toLowerCase();
  const urgent = /urgent|emergency|asap|immediately|deadline|legal|money|hospital/.test(
    joined,
  );
  const followUp = /call back|callback|return|get back|meeting|tomorrow|kal/.test(
    joined,
  );
  const overview =
    callerLines.length === 0
      ? `Missed / empty call from ${from}.`
      : callerLines.slice(0, 2).join(" · ");

  return {
    headline: urgent
      ? `Urgent · ${from}`
      : followUp
        ? `Callback · ${from}`
        : `Call · ${from}`,
    overview,
    keyPoints: callerLines.slice(0, 3),
    actionNeeded: urgent || followUp || callerLines.length > 0,
    suggestedReply: urgent
      ? `Call ${from} back now.`
      : `Call ${from} if you want to take over.`,
    urgency: urgent ? "high" : followUp ? "medium" : "low",
  };
}

export async function generateAgentReply(input: {
  persona: PersonaSettings;
  transcript: TranscriptMessage[];
  latestCallerText: string;
}) {
  if (!hasOpenAI()) {
    return {
      text: heuristicReply(
        input.persona,
        input.transcript,
        input.latestCallerText,
      ),
      mode: "mock" as const,
    };
  }

  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const completion = await client.chat.completions.create({
    model: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
    temperature: 0.75,
    messages: [
      { role: "system", content: personaPrompt(input.persona) },
      {
        role: "user",
        content: `Live call transcript:\n${transcriptAsText(input.transcript)}\n\nCaller just said:\n${input.latestCallerText}\n\nReply now as ${input.persona.displayName} (first person, natural phone voice). Return only the spoken line. Never mention AI.`,
      },
    ],
  });

  const text =
    completion.choices[0]?.message?.content?.trim() ||
    heuristicReply(input.persona, input.transcript, input.latestCallerText);

  return { text, mode: "openai" as const };
}

export async function generateCallSummary(input: {
  persona: PersonaSettings;
  transcript: TranscriptMessage[];
  from: string;
}) {
  if (!hasOpenAI()) {
    return {
      summary: heuristicSummary(input.persona, input.transcript, input.from),
      mode: "mock" as const,
    };
  }

  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const completion = await client.chat.completions.create({
    model: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
    temperature: 0.2,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content: `Write a SHORT private WhatsApp brief for ${input.persona.displayName} after a call. Return JSON: headline (max 8 words), overview (max 25 words), keyPoints (max 3 short strings), actionNeeded (boolean), suggestedReply (max 12 words), urgency ("low"|"medium"|"high"). No fluff.`,
      },
      {
        role: "user",
        content: `Caller: ${input.from}\n\nTranscript:\n${transcriptAsText(input.transcript)}`,
      },
    ],
  });

  try {
    const raw = completion.choices[0]?.message?.content || "{}";
    const parsed = JSON.parse(raw) as CallSummary;
    return {
      summary: {
        headline: parsed.headline || `Call · ${input.from}`,
        overview: parsed.overview || "",
        keyPoints: Array.isArray(parsed.keyPoints)
          ? parsed.keyPoints.slice(0, 3)
          : [],
        actionNeeded: Boolean(parsed.actionNeeded),
        suggestedReply:
          parsed.suggestedReply || `Call ${input.from} if needed.`,
        urgency: (["low", "medium", "high"].includes(parsed.urgency)
          ? parsed.urgency
          : "low") as CallSummary["urgency"],
      } satisfies CallSummary,
      mode: "openai" as const,
    };
  } catch {
    return {
      summary: heuristicSummary(input.persona, input.transcript, input.from),
      mode: "mock" as const,
    };
  }
}

export function formatWhatsAppBody(input: {
  persona: PersonaSettings;
  from: string;
  summary: CallSummary;
  transcript: TranscriptMessage[];
}) {
  const points = input.summary.keyPoints
    .slice(0, 3)
    .map((p) => `• ${p}`)
    .join("\n");

  return [
    `📞 ${input.summary.headline}`,
    `From: ${input.from}`,
    input.summary.overview,
    points,
    input.summary.actionNeeded
      ? `Action: ${input.summary.suggestedReply}`
      : "No urgent action.",
  ]
    .filter(Boolean)
    .join("\n")
    .trim();
}
