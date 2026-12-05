import { publicBaseUrl } from "./config";
import { audioPlayUrl } from "./security";
import { synthesizeSpeech } from "./tts";

// Twilio TwiML builders use overloaded say/play signatures; keep this loose.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SpeakTarget = any;

export async function speakOnCall(input: {
  twiml: SpeakTarget;
  text: string;
  voice?: string;
  requestUrl: string;
  intoGather?: SpeakTarget;
}) {
  const target = input.intoGather ?? input.twiml;
  const speech = await synthesizeSpeech({
    text: input.text,
    voice: input.voice,
  });

  if (speech.mode === "openai" && speech.audioId) {
    const base = publicBaseUrl(input.requestUrl);
    const playUrl = audioPlayUrl(base, speech.audioId);
    if (playUrl) {
      target.play(playUrl);
      return "openai" as const;
    }
  }

  target.say({ voice: "Polly.Matthew" }, input.text);
  return "polly" as const;
}
