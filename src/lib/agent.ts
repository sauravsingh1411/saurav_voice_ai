import OpenAI from "openai";
import type { CallSummary, PersonaSettings, TranscriptMessage } from "./types";
import { hasOpenAI } from "./config";

function personaPrompt(persona: PersonaSettings) {
  return `You are the phone stand-in for ${persona.displayName}.
You answer inbound calls and speak in their voice and style.

About them:
${persona.aboutYou}

Speaking style:
${persona.speakingStyle}

Phrases they often use:
${persona.commonPhrases}

You may:
${persona.canCommitTo}

You must never:
${persona.neverDo}

Escalate / flag as urgent when:
${persona.escalateWhen}

Rules:
- Keep spoken replies short (1-3 sentences) so they work on a phone call.
- Be helpful and human. Ask clarifying questions when needed.
- Capture name, reason for calling, callback number, and urgency when possible.
- If asked whether you are really ${persona.displayName}, be honest: you are their AI stand-in speaking like them and will make sure they get the summary.`;
}

function transcriptAsText(transcript: TranscriptMessage[]) {
  return transcript
    .map((m) => {
      const who =
        m.role === "caller"
          ? "Caller"
          : m.role === "agent"
            ? "You"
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

  if (/urgent|emergency|asap|immediately|right now/.test(text)) {
    return `That sounds important — I've got it flagged as urgent for ${persona.displayName}. What's the best number and a one-line summary I should send over right away?`;
  }
  if (/who is this|are you (really )?saurav|is this saurav|bot|ai|assistant/.test(text)) {
    return `Fair question. I'm ${persona.displayName}'s stand-in right now so the call isn't missed — I talk in their style and I'll send them the full summary on WhatsApp. What should I pass along?`;
  }
  if (/call back|callback|return my call|get back/.test(text)) {
    return `Absolutely. I'll note that they should call you back. What's your name and the best number to use?`;
  }
  if (/my name is|this is |calling from/.test(text) || turns <= 1) {
    return `Got it, thanks for calling. What's this regarding, and is there anything time-sensitive I should flag?`;
  }
  if (/meeting|schedule|available|availability|tomorrow|today/.test(text)) {
    return `Makes sense. I'll pass the timing preference along. Anything else they should know before they reconnect?`;
  }
  if (/thank|thanks|bye|that's all|thats all|nothing else/.test(text)) {
    return `Appreciate the call. I'll send ${persona.displayName} a clean summary on WhatsApp so they can pick this up if needed. Take care.`;
  }
  return `Got it. Let me note that down for ${persona.displayName}. Anything else I should include — deadline, callback number, or how urgent this is?`;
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
  const wantsCallback = /call back|callback|return|get back|speak to|talk to/.test(
    joined,
  );
  const overview =
    callerLines.length === 0
      ? `Missed or empty call from ${from}. No caller speech was captured.`
      : `Call from ${from}. Caller said: ${callerLines.slice(0, 3).join(" / ")}`;

  return {
    headline: urgent
      ? `Urgent call from ${from}`
      : wantsCallback
        ? `Callback requested from ${from}`
        : `New call screened for ${persona.displayName}`,
    overview,
    keyPoints: [
      ...callerLines.slice(0, 4),
      wantsCallback ? "Caller wants a personal callback." : "No explicit callback demand.",
    ].filter(Boolean),
    actionNeeded: urgent || wantsCallback || callerLines.length > 0,
    suggestedReply: urgent
      ? `Call ${from} back ASAP and acknowledge the urgency.`
      : `Review the notes and call ${from} if this needs a personal response.`,
    urgency: urgent ? "high" : wantsCallback ? "medium" : "low",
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
    temperature: 0.6,
    messages: [
      { role: "system", content: personaPrompt(input.persona) },
      {
        role: "user",
        content: `Call transcript so far:\n${transcriptAsText(input.transcript)}\n\nLatest caller message:\n${input.latestCallerText}\n\nReply now as the stand-in on the phone. Return only the spoken reply text.`,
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
        content: `Summarize a screened phone call for ${input.persona.displayName}. Return JSON with keys: headline (string), overview (string), keyPoints (string[]), actionNeeded (boolean), suggestedReply (string), urgency ("low"|"medium"|"high").`,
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
    .map((m) => `${m.role === "caller" ? "Caller" : "Stand-in"}: ${m.text}`)
    .join("\n");

  return [
    `📞 StandIn call brief for ${input.persona.displayName}`,
    ``,
    `From: ${input.from}`,
    `Urgency: ${input.summary.urgency.toUpperCase()}`,
    `Action needed: ${input.summary.actionNeeded ? "YES" : "No"}`,
    ``,
    `*${input.summary.headline}*`,
    input.summary.overview,
    ``,
    points ? `Key points:\n${points}` : "",
    ``,
    `Suggested next step: ${input.summary.suggestedReply}`,
    ``,
    snippet ? `Recent transcript:\n${snippet}` : "",
  ]
    .filter((line) => line !== undefined)
    .join("\n")
    .trim();
}
