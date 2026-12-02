# Example webhook server

A zero-dependency Node receiver for the cookie-editor **Export As >
Webhook** feature — a place to point the webhook URL at while you
test it, or a starting point for your own receiver.

## Run it

```sh
node webhook-server.js
```

Listens on `127.0.0.1:9100` by default. Override with env vars:

```sh
PORT=8080 HOST=127.0.0.1 OUT_DIR=./received node webhook-server.js
```

## Point the extension at it

1. In the extension, open **Options > Webhook URL** and set it to
   `http://127.0.0.1:9100/webhook` (any path works — the server
   accepts POSTs on every path).
2. Pick the format in **Options > Webhook Format**: JSON or Netscape.
3. Use **Export As > Webhook** from the popup on any site.

## What it saves

- One file per POST in `./received/` (created on start):
  `webhook-<YYYYMMDD-HHMMSS>-<n>.json` (or `.txt` / `.bin`, by
  Content-Type) — the raw body, exactly as the extension sent it.
- One line per hit in `./received/webhook.log`.
- `GET /` returns a status JSON: `{ ok, received, files }`.

## Exposing it

The script only listens where you tell it to. To receive webhooks
from a browser on another machine, put it behind a tunnel or reverse
proxy (ngrok, Tailscale Serve, nginx, …) and use that public URL in
the extension's Webhook URL setting. Do not expose it on a public
port without authentication — anyone who can POST to it can write
files to your `OUT_DIR`.
