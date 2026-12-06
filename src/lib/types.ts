export type CallStatus = "ringing" | "in_progress" | "completed" | "failed";

export type MessageRole = "caller" | "agent" | "system";

export type VoiceGender = "male" | "female";

export interface TranscriptMessage {
  id: string;
  role: MessageRole;
  text: string;
  at: string;
}

export interface CallSummary {
  headline: string;
  overview: string;
  keyPoints: string[];
  actionNeeded: boolean;
  suggestedReply: string;
  urgency: "low" | "medium" | "high";
}

export type AnsweredBy = "agent" | "me";

export interface CallRecord {
  id: string;
  source: "phone" | "demo";
  status: CallStatus;
  from: string;
  to: string;
  externalId?: string;
  startedAt: string;
  endedAt?: string;
  transcript: TranscriptMessage[];
  summary?: CallSummary;
  answeredBy: AnsweredBy;
  pendingReplyAudioId?: string;
  whatsappStatus: "pending" | "sent" | "mocked" | "failed" | "skipped";
  whatsappPreview?: string;
  whatsappError?: string;
}

export interface PersonaSettings {
  displayName: string;
  ownerWhatsApp: string;
  personalPhone: string;
  twinPhone: string;
  greeting: string;
  aboutYou: string;
  speakingStyle: string;
  commonPhrases: string;
  knowledge: string;
  boundaries: string;
  elevenLabsVoiceId: string;
  openaiTtsVoice: string;
  voiceGender: VoiceGender;
  agentEnabled: boolean;
  profileSaved: boolean;
}

export interface WhatsAppMessage {
  id: string;
  callId: string;
  to: string;
  body: string;
  status: "mocked" | "sent" | "failed";
  createdAt: string;
}

export interface AppStore {
  persona: PersonaSettings;
  calls: CallRecord[];
  whatsappInbox: WhatsAppMessage[];
}

export interface CallStats {
  received: number;
  picked: number;
  missed: number;
}
