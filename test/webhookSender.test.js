import assert from 'node:assert/strict';
import test from 'node:test';

import { WebhookSender } from '../interface/lib/webhookSender.js';

test('WebhookSender - posts JSON with the right method, headers and body', async () => {
  let seenUrl;
  let seenOptions;
  const fetchImpl = async (url, options) => {
    seenUrl = url;
    seenOptions = options;
    return { ok: true, status: 200 };
  };

  const status = await WebhookSender.post(
    'https://example.com/hook',
    '{"cookies":[]}',
    'json',
    fetchImpl
  );

  assert.equal(status, 200);
  assert.equal(seenUrl, 'https://example.com/hook');
  assert.equal(seenOptions.method, 'POST');
  assert.equal(seenOptions.headers['Content-Type'], 'application/json');
  assert.equal(seenOptions.body, '{"cookies":[]}');
});

test('WebhookSender - posts Netscape as plain text', async () => {
  let seenOptions;
  const fetchImpl = async (url, options) => {
    seenOptions = options;
    return { ok: true, status: 201 };
  };

  const status = await WebhookSender.post(
    'https://example.com/hook',
    '# Netscape HTTP Cookie File',
    'netscape',
    fetchImpl
  );

  assert.equal(status, 201);
  assert.equal(seenOptions.headers['Content-Type'], 'text/plain');
});

test('WebhookSender - throws on a non-2xx answer', async () => {
  const fetchImpl = async () => ({ ok: false, status: 500 });

  await assert.rejects(
    WebhookSender.post('https://example.com/hook', '{}', 'json', fetchImpl),
    /HTTP 500/
  );
});

test('WebhookSender - throws on a missing or invalid URL', async () => {
  const fetchImpl = async () => ({ ok: true, status: 200 });

  await assert.rejects(
    WebhookSender.post('', '{}', 'json', fetchImpl),
    /No webhook URL/
  );
  await assert.rejects(
    WebhookSender.post('not a url', '{}', 'json', fetchImpl),
    /Invalid webhook URL/
  );
  await assert.rejects(
    WebhookSender.post('ftp://example.com/hook', '{}', 'json', fetchImpl),
    /must be http\(s\)/
  );
});

test('WebhookSender - normalizeFormat falls back to json', async () => {
  assert.equal(WebhookSender.normalizeFormat('netscape'), 'netscape');
  assert.equal(WebhookSender.normalizeFormat('NETSCAPE'), 'netscape');
  assert.equal(WebhookSender.normalizeFormat('txt'), 'json');
  assert.equal(WebhookSender.normalizeFormat(undefined), 'json');
});
