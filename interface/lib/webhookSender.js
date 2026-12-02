/**
 * Helper to POST exported cookies to a user-configured webhook URL.
 *
 * Posting skips the local file entirely: the cookie data (JSON or Netscape
 * format) goes straight to the target, which is faster than saving a file
 * and moving it to another machine by hand. The URL is set in the Options
 * page; a token can be embedded in the URL itself (query string) when the
 * target needs one.
 */
export class WebhookSender {
  /**
   * Normalizes a user-supplied webhook format. Only 'json' and 'netscape'
   * are supported; anything else falls back to 'json'.
   * @param {string} format Raw format as stored in the options.
   * @return {string} 'json' or 'netscape'.
   */
  static normalizeFormat(format) {
    if (typeof format !== 'string') {
      return 'json';
    }
    const clean = format.trim().toLowerCase();
    return clean === 'netscape' ? 'netscape' : 'json';
  }

  /**
   * Returns the Content-Type for a webhook format.
   * @param {string} format 'json' or 'netscape'.
   * @return {string} Content-Type header value.
   */
  static contentTypeFor(format) {
    return WebhookSender.normalizeFormat(format) === 'netscape'
      ? 'text/plain'
      : 'application/json';
  }

  /**
   * POSTs the exported cookie data to the webhook URL.
   * @param {string} url Webhook URL as stored in the options.
   * @param {string} content Formatted cookie data to send as the body.
   * @param {string} format 'json' or 'netscape'.
   * @param {Function} [fetchImpl=fetch] Fetch implementation, injectable
   * for tests.
   * @return {Promise<number>} HTTP status code of the response.
   * @throws {Error} When the URL is missing or not http(s), or when the
   * server answers with a non-2xx status.
   */
  static async post(url, content, format, fetchImpl = fetch) {
    if (!url || typeof url !== 'string' || !url.trim()) {
      throw new Error('No webhook URL is set. Set one in the Options page.');
    }
    let parsed;
    try {
      parsed = new URL(url.trim());
    } catch {
      throw new Error(`Invalid webhook URL: ${url.trim()}`);
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Webhook URL must be http(s): ${url.trim()}`);
    }

    const response = await fetchImpl(parsed.href, {
      method: 'POST',
      headers: {
        'Content-Type': WebhookSender.contentTypeFor(format),
      },
      body: content,
    });
    if (!response.ok) {
      throw new Error(`Webhook answered HTTP ${response.status}.`);
    }
    return response.status;
  }
}
