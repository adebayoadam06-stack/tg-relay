# Telegram report relay

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/adebayoadam06-stack/tg-relay)

1. Run `app -gen-keys N` privately, with N from 1 to 50. Keep the printed keys secret.
2. Click the badge. Paste the BotFather token into `BOT_TOKEN`, the numeric destination into `CHAT_ID`, and the entire JSON line into `RELAY_KEYS`. Deploy with all three stored as secrets.
3. Copy the HTTPS `*.workers.dev` URL into the app as `RELAY_URL`. Give each PC only its own `RELAY_AUTH_KEY`. Remove a PC's entry from the Worker secret to revoke it.

The client must encrypt reports before sending them. The Worker forwards the document unchanged. Anyone holding a bearer key can upload documents. Keep request tracing disabled and never commit credentials.

Run `npm test` with Node 22+ for local tests with mocked Telegram requests.
