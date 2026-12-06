import type { VoiceGender } from "./types";

/** Simple male/female → OpenAI TTS voice map. */
export const VOICE_BY_GENDER: Record<VoiceGender, string> = {
  male: "onyx",
  female: "coral",
};

export function voiceFromGender(gender: VoiceGender | string | undefined) {
  if (gender === "female") return VOICE_BY_GENDER.female;
  return VOICE_BY_GENDER.male;
}

export function genderFromVoice(voice: string | undefined): VoiceGender {
  const v = (voice || "").toLowerCase();
  if (
    ["coral", "nova", "shimmer", "sage", "ballad", "alloy"].includes(v)
  ) {
    return "female";
  }
  return "male";
}
