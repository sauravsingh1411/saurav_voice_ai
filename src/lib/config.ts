export function hasOpenAI() {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

export function hasTwilio() {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
      process.env.TWILIO_AUTH_TOKEN?.trim(),
  );
}

export function hasElevenLabs() {
  return Boolean(
    process.env.ELEVENLABS_API_KEY?.trim() ||
      process.env.ELEVEN_API_KEY?.trim(),
  );
}

export function hasExotel() {
  return Boolean(
    process.env.EXOTEL_ACCOUNT_SID?.trim() &&
      process.env.EXOTEL_API_KEY?.trim() &&
      process.env.EXOTEL_API_TOKEN?.trim(),
  );
}

export function publicBaseUrl(requestUrl?: string) {
  const fromEnv = process.env.APP_BASE_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  if (requestUrl) {
    const url = new URL(requestUrl);
    return `${url.protocol}//${url.host}`;
  }
  return "http://127.0.0.1:3847";
}

export function integrationStatus() {
  return {
    openai: hasOpenAI(),
    openaiTts: hasOpenAI(),
    elevenLabs: hasElevenLabs(),
    exotel: hasExotel(),
    twilioVoice: hasTwilio() && Boolean(process.env.TWILIO_PHONE_NUMBER?.trim()),
    twilioWhatsApp: hasTwilio() && Boolean(process.env.TWILIO_WHATSAPP_FROM?.trim()),
  };
}
