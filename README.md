# Twin (`saurav_voice_ai`)

Your AI phone assistant answers inbound calls in your style, clearly identifies as AI, then sends **you** a private WhatsApp brief so you can jump in only when needed.

## How it works

1. Caller reaches your Twin line (or your number via call forwarding)
2. AI assistant greets in your style and helps
3. After hang-up, only you get a WhatsApp summary

## Phase 1 stack

| Layer | What | Cost notes |
| --- | --- | --- |
| Brain | ChatGPT / OpenAI | Uses your OpenAI subscription/API usage |
| Voice | OpenAI TTS | API usage (no paid clone yet) |
| Phone | Twilio trial → call forward | Trial credit, then paid |
| WhatsApp | Twilio WhatsApp sandbox | Free for sandbox testing |

## Security

- Owner APIs require Cursor sign-in (publish **private**)
- Twilio webhooks require valid signatures
- Practice calls are rate-limited
- Audio URLs are short-lived and signed
- The assistant must disclose it is AI — it must not impersonate you

## Quick start

```bash
npm install
npm run dev
```

Open http://127.0.0.1:3847 — practice a call, then check the private brief.

## Secrets

See `.env.example`. Add values in the Grok Build secure secrets form — never in chat.
