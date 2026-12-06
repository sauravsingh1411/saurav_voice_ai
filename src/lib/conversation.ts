/** Detect when the caller is done so we can hang up cleanly. */
export function conversationShouldEnd(text: string) {
  const t = text.toLowerCase().trim();
  if (!t) return false;
  return /^(bye|goodbye|ok bye|okay bye|that's all|thats all|nothing else|no thanks|no thank you|bas|bas itna|bas itna hi|theek hai bye|done|hang up)\b/.test(
    t,
  ) || /\b(bye|goodbye|talk later|catch you later|that's all|thats all|nothing else)\s*[.!]?\s*$/.test(
    t,
  );
}
