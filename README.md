# Twin (`saurav_voice_ai`)

Your AI phone assistant answers inbound calls in your style, clearly identifies as AI, then saves a private WhatsApp-style brief for you (and sends it to WhatsApp when Twilio WhatsApp is configured).

## How it works

1. Practice in the dashboard (no phone number required), or answer real calls when a Twin VoIP line exists
2. AI assistant greets in your style and helps
3. After hang-up, only you get the private brief (Twin inbox always; WhatsApp phone when configured)

## Phase 1 stack

| Layer | What | Cost notes |
| --- | --- | --- |
| Brain | ChatGPT / OpenAI | Uses your OpenAI API usage |
| Voice | OpenAI TTS | API usage (no paid clone yet) |
| Phone | Twilio → call forward | Needs a purchasable/trial VoIP number |
| WhatsApp | Twilio WhatsApp | Sandbox/sender required for phone delivery |
| Data | Postgres (published app) | Persists calls + briefs across requests |

## Security

- Owner APIs require Cursor sign-in (publish **private**)
- Twilio webhooks require valid signatures
- Practice calls are rate-limited
- Live phone turns are rate-limited (per caller, per call, and globally) to cap OpenAI spend
- Audio URLs are short-lived and signed
- The assistant must disclose it is AI — it must not impersonate you

## Quick start

```bash
npm install
npm run dev
```

Open http://127.0.0.1:3847 — practice a call, then check the private brief panel and inbox.

## Secrets

See `.env.example`. Add values in the Grok Build secure secrets form — never in chat.

Required for ChatGPT + voice: `OPENAI_API_KEY`  
Optional phone WhatsApp delivery: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, `OWNER_WHATSAPP_TO`
