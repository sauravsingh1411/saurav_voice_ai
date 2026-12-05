# Twin (`saurav_voice_ai`)

Phase 1 goal: **replace yourself on the phone**.

Someone dials your number → your twin answers **as you** (ChatGPT brain + your cloned voice) → after the call, **only you** get a WhatsApp brief so you can jump in if needed.

This is not a “I’m busy, I’ll take a message” bot. On the call, the twin *is* you.

## Why Twilio (or any phone pipe) is still required

Your personal SIM cannot run an AI model inside the cellular call path. The network only connects two endpoints.

So Phase 1 works like this:

1. Caller dials **your personal number**
2. Your phone **call-forwards** to a Twin VoIP number (Twilio / Telnyx / Vapi)
3. Twin talks as you in realtime
4. WhatsApp brief goes to **you only**

Twilio is the pipe — not the personality. Alternatives: Telnyx, Plivo, or a hosted voice agent (Vapi/Retell) that includes telephony.

## Phase 1 stack

| Layer | What | Why |
| --- | --- | --- |
| Brain | ChatGPT / OpenAI | Natural conversation like you |
| Voice | OpenAI TTS now (clone later) | Natural speech without paid clone yet |
| Phone | Call forward → Twin line | Activates when *your* number is dialed |
| Debrief | WhatsApp (Twilio WhatsApp / Cloud API) | Private summary after hang-up |

## Security

- Dashboard / settings / call log / WhatsApp inbox / practice calls require a signed-in Cursor viewer (private/team publish).
- Twilio voice webhooks require a valid `X-Twilio-Signature`.
- Practice calls are rate-limited per user.
- Generated call audio is served only with a short-lived signed URL.
- Publish as **private** so only you (and invited people) can open the app.

## Quality bar (human-indistinguishable)

To hit “nobody can tell”:

1. Clone your voice (1–3 min clean samples in ElevenLabs)
2. Use ChatGPT with a rich “Be Saurav” profile (style, phrases, knowledge)
3. Move from turn-based TTS to **realtime voice** (OpenAI Realtime or Vapi) — low latency, interruptions, natural overlap
4. Forward your real number to the Twin line

Current app: persona + ChatGPT replies + WhatsApp briefs + Twilio webhooks. Realtime cloned audio on the live phone path is the next engineering slice once keys are connected.

## Quick start

```bash
npm install
npm run dev
```

Open http://127.0.0.1:3847

1. Fill **Be you** (greeting, style, knowledge) — no busy/receptionist copy
2. Paste ElevenLabs **Voice ID** when you have a clone
3. Practice a call → end → check private WhatsApp brief

## Secrets

See `.env.example`:

- `OPENAI_API_KEY` — ChatGPT brain
- `ELEVENLABS_API_KEY` — voice clone playback
- `TWILIO_*` — Twin phone line + WhatsApp delivery
- `OWNER_WHATSAPP_TO` / UI field — where briefs go
- `APP_BASE_URL` — public webhook URL

Without keys, demo mode still works (text practice + mocked WhatsApp).

## Call forwarding (your number → Twin)

On iPhone: Settings → Phone → Call Forwarding → Twin line  
On Android: Phone app → Settings → Calling accounts / Supplementary services → Call forwarding  
Carrier codes also work (e.g. conditional forward when unanswered).

Point Twilio Voice webhook to `POST {APP_BASE_URL}/api/voice/incoming` and status to `/api/voice/status`.
