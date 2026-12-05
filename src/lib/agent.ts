import OpenAI from "openai";
import type { CallSummary, PersonaSettings, TranscriptMessage } from "./types";
import { hasOpenAI } from "./config";

function personaPrompt(persona: PersonaSettings) {
  return `You are an AI phone assistant for ${persona.displayName}.
You answer inbound calls helpfully, using their speaking style — but you must not pretend to be the real human.

Identity (be clear and honest):
- You are an AI assistant working for ${persona.displayName}.
- Early in the call (or whenever identity comes up), make that clear in a natural way.
- Never claim to be the real ${persona.displayName}. Never deny being an AI/bot/assistant if asked.
- Example disclosure: "Hey, this is ${persona.displayName}'s AI assistant — I can help and I'll make sure they get the details."

About ${persona.displayName} (for tone + context only):
${persona.aboutYou}

Speaking style to mirror (tone only — still disclose you are AI):
${persona.speakingStyle}

Phrases / vibe:
${persona.commonPhrases}

Things you may discuss:
${persona.knowledge}

Boundaries:
${persona.boundaries}

Call rules:
- Spoken replies only (1–3 short sentences). No bullet lists.
- Be warm and useful. Capture name, reason, callback number, urgency when relevant.
- Do not invent facts, money commitments, OTPs, passwords, or legal promises.
- Do not tell the caller about internal WhatsApp briefs unless they ask how follow-up works — then say ${persona.displayName} will get a summary.
- If you don't know something, say you'll note it for ${persona.displayName} to confirm.`;
}

function transcriptAsText(transcript: TranscriptMessage[]) {
  return transcript
    .map((m) => {
      const who =
        m.role === "caller"
          ? "Caller"
          : m.role === "agent"
            ? "Assistant"
            : "System";
      return `${who}: ${m.text}`;
    })
    .join("\n");
}

function heuristicReply(
  persona: PersonaSettings,
  transcript: TranscriptMessage[],
  latestCallerText: string,
) {
  const text = latestCallerText.toLowerCase();
  const turns = transcript.filter((m) => m.role === "caller").length;

  if (/who is this|are you (really )?saurav|is this saurav|bot|ai|assistant|robot/.test(text)) {
    return `I'm ${persona.displayName}'s AI assistant — not them in person. I can help and I'll pass everything to them. What's up?`;
  }
  if (/urgent|emergency|asap|immediately|right now/.test(text)) {
    return `Got it — I'll flag this as urgent for ${persona.displayName}. What's the best number and the one-line ask?`;
  }
  if (/call back|callback|return my call|get back|later/.test(text)) {
    return `Sure — I'll note that they should call you back. Name and best number?`;
  }
  if (/meeting|schedule|available|availability|tomorrow|today|kal|aaj/.test(text)) {
    return `Noted on timing. Roughly when works, and should ${persona.displayName} confirm personally?`;
  }
  if (/thank|thanks|bye|that's all|thats all|nothing else|bas itna|ok bye/.test(text)) {
    return `Thanks for calling — I'll make sure ${persona.displayName} gets this. Take care.`;
  }
  if (/my name is|this is |calling from|main .* bol/.test(text) || turns <= 1) {
    return `Hey — I'm ${persona.displayName}'s AI assistant. How can I help?`;
  }
  return `Got it. Any extra detail I should pass to ${persona.displayName}?`;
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
      ? `Call from ${from} ended with little speech captured.`
      : `${persona.displayName}'s AI assistant handled a call from ${from}. Caller said: ${callerLines.slice(0, 3).join(" / ")}`;

  return {
    headline: urgent
      ? `Urgent — call from ${from}`
      : followUp
        ? `Follow-up needed — ${from}`
        : `AI-handled call — ${from}`,
    overview,
    keyPoints: callerLines.slice(0, 4),
    actionNeeded: urgent || followUp || callerLines.length > 0,
    suggestedReply: urgent
      ? `Call ${from} back yourself ASAP.`
      : `Skim the brief; reconnect with ${from} only if you want to take over.`,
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
    temperature: 0.7,
    messages: [
      { role: "system", content: personaPrompt(input.persona) },
      {
        role: "user",
        content: `Live call transcript:\n${transcriptAsText(input.transcript)}\n\nCaller just said:\n${input.latestCallerText}\n\nReply now as ${input.persona.displayName}'s AI assistant. Return only the spoken line.`,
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
    temperature: 0.3,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content: `You write a private WhatsApp brief for ${input.persona.displayName} after their AI phone assistant finished a call. Return JSON with keys: headline, overview, keyPoints (string[]), actionNeeded (boolean), suggestedReply, urgency ("low"|"medium"|"high"). Be concrete about what the caller wanted.`,
      },
      {
        role: "user",
        content: `Caller number: ${input.from}\n\nTranscript:\n${transcriptAsText(input.transcript)}`,
      },
    ],
  });

  try {
    const raw = completion.choices[0]?.message?.content || "{}";
    const parsed = JSON.parse(raw) as CallSummary;
    return {
      summary: {
        headline: parsed.headline || `Call from ${input.from}`,
        overview: parsed.overview || "",
        keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints : [],
        actionNeeded: Boolean(parsed.actionNeeded),
        suggestedReply:
          parsed.suggestedReply || `Review and call ${input.from} if needed.`,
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
    .slice(0, 5)
    .map((p, i) => `${i + 1}. ${p}`)
    .join("\n");
  const snippet = input.transcript
    .slice(-6)
    .map(
      (m) =>
        `${m.role === "caller" ? "Caller" : "AI assistant"}: ${m.text}`,
    )
    .join("\n");

  return [
    `📞 Your AI assistant handled a call`,
    ``,
    `From: ${input.from}`,
    `Urgency: ${input.summary.urgency.toUpperCase()}`,
    `You should jump in: ${input.summary.actionNeeded ? "YES" : "Probably not"}`,
    ``,
    `*${input.summary.headline}*`,
    input.summary.overview,
    ``,
    points ? `Key points:\n${points}` : "",
    ``,
    `If you reconnect: ${input.summary.suggestedReply}`,
    ``,
    snippet ? `Recent transcript:\n${snippet}` : "",
  ]
    .filter((line) => line !== undefined)
    .join("\n")
    .trim();
}
