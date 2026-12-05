# StandIn (`saurav_voice_ai`)

Voice AI stand-in that answers inbound calls in your style, then sends you a WhatsApp conversation brief so you can call back only when it matters.

## What it does

1. **Screens the call** — greets the caller like you and talks using your persona.
2. **Captures the conversation** — keeps a transcript of what was said.
3. **Sends a WhatsApp brief** — after hang-up: headline, urgency, key points, suggested next step.

Without API keys it still works: use the **Demo call** panel. Replies use a local stand-in brain, and WhatsApp briefs appear in the in-app inbox (`mocked`).

## Quick start

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:3847](http://127.0.0.1:3847).

1. Edit **Your voice profile** (name, style, WhatsApp number) → Save.
2. Start a **Demo call**, chat as the caller, then **End call & send WhatsApp brief**.
3. Check **Call log** and **WhatsApp briefs**.

## Live phone + WhatsApp (Twilio)

1. Copy `.env.example` → `.env.local` and fill:
   - `OPENAI_API_KEY` — natural replies + richer summaries
   - `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN`
   - `TWILIO_PHONE_NUMBER` — your Twilio voice number
   - `TWILIO_WHATSAPP_FROM` — Twilio WhatsApp sender (sandbox or approved)
   - `OWNER_WHATSAPP_TO` — fallback destination (also set in the UI)
   - `APP_BASE_URL` — public HTTPS URL for webhooks
2. In Twilio, set the number’s **Voice webhook** to  
   `POST {APP_BASE_URL}/api/voice/incoming`
3. Set **Status callback** to  
   `POST {APP_BASE_URL}/api/voice/status`

## API surface

| Route | Purpose |
| --- | --- |
| `GET/PUT /api/settings` | Persona + integration status |
| `GET /api/calls` | Call history |
| `POST /api/demo/start\|turn\|end` | Browser demo call flow |
| `POST /api/voice/incoming` | Twilio answer |
| `POST /api/voice/gather` | Twilio speech turn |
| `POST /api/voice/status` | Call ended → summary + WhatsApp |
| `GET /api/whatsapp/inbox` | Delivered / mocked briefs |

## Notes

- Persona and call history persist under `data/store.json` when the filesystem is writable.
- For production voice quality, add a cloned voice (e.g. ElevenLabs) later; this slice uses Twilio TTS + your written persona.
