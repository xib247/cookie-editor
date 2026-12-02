/**
 * webhook-server.js — example receiver for the cookie-editor
 * "Export As > Webhook" feature (Options > Webhook URL).
 *
 * Zero-dependency Node server. It accepts the POST the extension
 * sends (JSON or Netscape format, chosen in Options) and saves every
 * body raw to disk, so you can see exactly what the extension sent
 * without wiring up a real backend first.
 *
 * Run:  node webhook-server.js
 *        PORT=8080 HOST=127.0.0.1 OUT_DIR=./received node webhook-server.js
 *
 * Then point the extension at it: Options > Webhook URL >
 * http://127.0.0.1:9100/webhook — and use Export As > Webhook.
 * GET / returns a status JSON listing what was received so far.
 *
 * To expose it beyond localhost, put it behind a tunnel or reverse
 * proxy of your choice (ngrok, Tailscale Serve, nginx) — this script
 * itself only listens where you tell it to.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const PORT = Number(process.env.PORT || 9100);
const HOST = process.env.HOST || '127.0.0.1';
const OUT_DIR = process.env.OUT_DIR || './received';
const MAX_BODY = 10 * 1024 * 1024; // 10 MB, cookies should never come close

fs.mkdirSync(OUT_DIR, { recursive: true });

/**
 * Append one line to the hit log in the output dir.
 *
 * @param {string} line The line to log.
 */
function logLine(line) {
  const stamp = new Date().toISOString();
  fs.appendFileSync(path.join(OUT_DIR, 'webhook.log'), `[${stamp}] ${line}\n`);
}

/**
 * Pick a file extension from the request's Content-Type.
 *
 * @param {string} contentType The Content-Type header value.
 * @return {string} 'json', 'txt', or 'bin'.
 */
function extFor(contentType) {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('application/json')) return 'json';
  if (ct.includes('text/plain')) return 'txt';
  return 'bin';
}

/**
 * Build a timestamp string like 20261202-203045 for filenames.
 *
 * @return {string} The timestamp.
 */
function stampName() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-` +
    `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
  );
}

let counter = 0;

const server = http.createServer((req, res) => {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors);
    res.end();
    return;
  }

  if (req.method === 'GET') {
    const files = fs
      .readdirSync(OUT_DIR)
      .filter(f => f.startsWith('webhook-') && f !== 'webhook.log');
    res.writeHead(200, { 'Content-Type': 'application/json', ...cors });
    res.end(JSON.stringify({ ok: true, received: files.length, files }));
    return;
  }

  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'application/json', ...cors });
    res.end(JSON.stringify({ ok: false, error: 'POST only' }));
    return;
  }

  const chunks = [];
  let size = 0;
  let tooBig = false;
  req.on('data', chunk => {
    size += chunk.length;
    if (size > MAX_BODY) {
      tooBig = true;
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', () => {
    if (tooBig) {
      res.writeHead(413, { 'Content-Type': 'application/json', ...cors });
      res.end(JSON.stringify({ ok: false, error: 'body too large' }));
      logLine(`POST ${req.url} REJECTED body > ${MAX_BODY} bytes`);
      return;
    }
    const body = Buffer.concat(chunks);
    const ext = extFor(req.headers['content-type']);
    counter += 1;
    const name = `webhook-${stampName()}-${counter}.${ext}`;
    const file = path.join(OUT_DIR, name);
    fs.writeFileSync(file, body);
    logLine(
      `POST ${req.url} ${req.headers['content-type'] || '-'} ` +
        `${body.length} bytes -> ${name}`
    );
    res.writeHead(200, { 'Content-Type': 'application/json', ...cors });
    res.end(JSON.stringify({ ok: true, saved: name, bytes: body.length }));
  });
});

server.listen(PORT, HOST, () => {
  const msg = `webhook-server listening on ${HOST}:${PORT} pid=${process.pid}`;
  console.log(msg);
  logLine(msg);
});
