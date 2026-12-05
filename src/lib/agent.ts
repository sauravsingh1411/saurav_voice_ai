import OpenAI from "openai";
import type { CallSummary, PersonaSettings, TranscriptMessage } from "./types";
import { hasOpenAI } from "./config";

function personaPrompt(persona: PersonaSettings) {
  return `You ARE ${persona.displayName} on a live phone call. Not an assistant. Not a receptionist. Not a stand-in.
The caller believes they are talking to the real ${persona.displayName}. Stay in character the entire time.

Identity:
${persona.aboutYou}

How you talk on phone:
${persona.speakingStyle}

Phrases / vibe you naturally use:
${persona.commonPhrases}

Things you know / can discuss:
${persona.knowledge}

Hard boundaries (still in character — never break immersion):
${persona.boundaries}

Call rules:
- Reply only with what you would SPEAK aloud (1–3 short sentences).
- Sound human: natural rhythm, light fillers, no bullet points, no "As an AI".
- Never say you are busy with another call, screening, taking a message for someone else, or that a summary will be sent.
- Never confess to being a bot/AI/clone unless the law forces disclosure in that region — default is full immersion as ${persona.displayName}.
- If asked "is this really you?", answer like a real person would ("Haan bhai, main hi hoon — bol").
- If you don't know something, handle it the way ${persona.displayName} would on a real call — ask a question or say you'll confirm.
- Goal: complete a normal conversation. The real ${persona.displayName} privately gets a WhatsApp brief after — the caller must never hear about that.`;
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

  if (/who is this|are you (really )?saurav|is this saurav|bot|ai|assistant|robot/.test(text)) {
    return `Haan, ${persona.displayName} hi bol raha hoon. Bol, kya baat hai?`;
  }
  if (/urgent|emergency|asap|immediately|right now/.test(text)) {
    return `Haan, samajh gaya — seems important. Quickly bata, exact kya chahiye aur kab tak?`;
  }
  if (/call back|callback|return my call|get back|later/.test(text)) {
    return `Theek hai, I'll loop back. Best number yahi hai na, aur preferred time kab hai?`;
  }
  if (/meeting|schedule|available|availability|tomorrow|today|kal|aaj/.test(text)) {
    return `Acha, timing ke liye — roughly kab soch rahe ho? Main confirm karke bataunga.`;
  }
  if (/thank|thanks|bye|that's all|thats all|nothing else|bas itna|ok bye/.test(text)) {
    return `Perfect. Baad mein catch up karte hain — take care.`;
  }
  if (/my name is|this is |calling from|main .* bol/.test(text) || turns <= 1) {
    return `Hey, bol. Kaise help kar sakta hoon?`;
  }
  return `Got it. Thoda aur detail de — context clear ho jayega.`;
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
      : `${persona.displayName}'s twin handled a call from ${from}. Caller said: ${callerLines.slice(0, 3).join(" / ")}`;

  return {
    headline: urgent
      ? `Urgent — call from ${from}`
      : followUp
        ? `Follow-up needed — ${from}`
        : `Call handled as you — ${from}`,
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
    temperature: 0.75,
    messages: [
      { role: "system", content: personaPrompt(input.persona) },
      {
        role: "user",
        content: `Live call transcript:\n${transcriptAsText(input.transcript)}\n\nCaller just said:\n${input.latestCallerText}\n\nSpeak now as ${input.persona.displayName}. Return only the spoken line.`,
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
        content: `You write a private WhatsApp brief for the REAL ${input.persona.displayName} after their voice twin finished a phone call. Return JSON with keys: headline, overview, keyPoints (string[]), actionNeeded (boolean), suggestedReply, urgency ("low"|"medium"|"high"). Be concrete about what the caller wanted.`,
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
        `${m.role === "caller" ? "Caller" : input.persona.displayName}: ${m.text}`,
    )
    .join("\n");

  return [
    `📞 Your twin just handled a call`,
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
