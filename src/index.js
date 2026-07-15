/**
 * TickTape JS SDK - independent pre-flight for Polymarket.
 *
 * Zero dependencies, no build step, plain ESM. Works in Node >= 18 (global
 * fetch), Deno, Bun, Cloudflare Workers, and browsers.
 *
 * Payment model (https://ticktape.cc/auth.md):
 *   - `?sandbox=1` calls are FREE and deterministic - use them for
 *     integration testing (pass { sandbox: true } to any method).
 *   - Live calls are paid. Either pass a prepaid credit `token`
 *     (Authorization: Bearer tk_...) or handle the thrown
 *     PaymentRequiredError with an x402 client such as @x402/fetch.
 *
 * RETRY SAFETY: this SDK never retries requests on its own. In particular,
 * NEVER auto-retry POST /api/credits with a fresh payment authorization -
 * each new signed authorization is a new $5 charge. Honest retries of a
 * paid call must re-send the SAME signed authorization (the server replay
 * cache then returns the identical body without a double charge).
 */

const DEFAULT_BASE_URL = "https://ticktape.cc";

/** Generic error for non-402 API failures. Carries HTTP status + parsed body. */
export class TickTapeError extends Error {
  constructor(message, { status = null, body = null } = {}) {
    super(message);
    this.name = "TickTapeError";
    /** @type {number|null} HTTP status code */
    this.status = status;
    /** @type {object|null} parsed JSON response body, if any */
    this.body = body;
  }
}

/**
 * Thrown when the API answers HTTP 402 (payment required).
 *
 * - `terms` is the x402 v1 payment terms object (body `accepts[0]`):
 *   { scheme, network, asset, payTo, maxAmountRequired, resource, ... }.
 * - `paymentRequiredHeader` is the raw base64 `PAYMENT-REQUIRED` response
 *   header carrying the x402 v2 requirements, for v2-native clients.
 *
 * To actually pay, use an x402 client - e.g. wrap fetch with @x402/fetch
 * and a funded USDC wallet on Base, then pass that fetch into the TickTape
 * constructor. Full flow: https://ticktape.cc/auth.md
 */
export class PaymentRequiredError extends TickTapeError {
  constructor(message, { status = 402, body = null, terms = null, paymentRequiredHeader = null } = {}) {
    super(message, { status, body });
    this.name = "PaymentRequiredError";
    /** @type {object|null} x402 v1 terms from body accepts[0] */
    this.terms = terms;
    /** @type {string|null} raw base64 PAYMENT-REQUIRED header (x402 v2) */
    this.paymentRequiredHeader = paymentRequiredHeader;
  }
}

export class TickTape {
  /**
   * @param {object} [opts]
   * @param {string} [opts.token]   prepaid credit bearer token (tk_...), from POST /api/credits
   * @param {string} [opts.baseUrl] API origin, default https://ticktape.cc
   * @param {typeof fetch} [opts.fetch] custom fetch (e.g. an @x402/fetch-wrapped
   *   fetch that signs x402 payments automatically)
   */
  constructor({ token, baseUrl = DEFAULT_BASE_URL, fetch: fetchImpl } = {}) {
    this.token = token || null;
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this._fetch = fetchImpl || globalThis.fetch;
    if (typeof this._fetch !== "function") {
      throw new TickTapeError("no fetch available - pass { fetch } (Node >= 18 has a global fetch)");
    }
  }

  /**
   * Pre-flight a Polymarket order: OK / CAUTION / VETO with reasons and
   * numbers (slippage, depth, taker-fee drag, safe size, book staleness).
   *
   * @param {object} params  { token_id } OR { slug, outcome }; plus optional
   *   side ("BUY"|"SELL"), usd, max_slippage_c, veto_slippage_c, max_book_age_s
   * @param {{sandbox?: boolean}} [opts]
   */
  preflightTrade(params, opts = {}) {
    return this._request("/api/preflight_trade", { query: params, ...opts });
  }

  /**
   * COPY / WATCH / VETO verdict for copy-trading a Polymarket wallet.
   * Uncovered wallets return { verdict: "QUEUED", retry_after_seconds }
   * (free, HTTP 202) - retry after ~1 hour; do NOT tight-loop.
   *
   * @param {string} wallet  0x-prefixed proxy wallet address (40 hex chars)
   * @param {{sandbox?: boolean}} [opts]
   */
  preflightCopy(wallet, opts = {}) {
    return this._request("/api/preflight_copy", { query: { wallet }, ...opts });
  }

  /**
   * Copyability leaderboard: wallets rated COPY / WATCH with fee-inclusive
   * simulated copier ROI. Recomputed nightly - respect `next_refresh_at`
   * in the response and do not re-buy unchanged data.
   * @param {{sandbox?: boolean}} [opts]
   */
  leaderboard(opts = {}) {
    return this._request("/api/leaderboard", opts);
  }

  /**
   * Red list: wallets that LOSE money for copiers (the veto side of the
   * leaderboard). Same freshness rules as leaderboard().
   * @param {{sandbox?: boolean}} [opts]
   */
  redList(opts = {}) {
    return this._request("/api/red_list", opts);
  }

  /**
   * GET /api/credits. With a token configured: your balance + pack info.
   * Without a token: pack info only (price, credit costs, how to buy).
   * Always free. Buying a pack (POST + x402 payment) is deliberately NOT
   * wrapped by this SDK: it moves $5 of real USDC and must never be
   * auto-retried - do it once, explicitly, with an x402 client.
   * @param {{sandbox?: boolean}} [opts]
   */
  creditsBalance(opts = {}) {
    return this._request("/api/credits", opts);
  }

  /** @private */
  async _request(path, { query = {}, sandbox = false } = {}) {
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
    if (sandbox) url.searchParams.set("sandbox", "1");

    const headers = { accept: "application/json" };
    if (this.token) headers.authorization = `Bearer ${this.token}`;

    const res = await this._fetch(url.toString(), { method: "GET", headers });
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch { /* non-JSON error page */ }

    if (res.status === 402) {
      const paymentRequiredHeader = res.headers.get("payment-required") || null;
      const terms = body && Array.isArray(body.accepts) ? body.accepts[0] : null;
      if (!this.token) {
        const price = terms?.maxAmountRequired
          ? `$${(Number(terms.maxAmountRequired) / 1e6).toFixed(2)} USDC on Base`
          : "a small USDC payment on Base";
        throw new PaymentRequiredError(
          `TickTape ${path} is a paid call (${price} via x402). Options: `
          + `(1) pass { sandbox: true } for the free deterministic example; `
          + `(2) buy prepaid credits (POST /api/credits) and pass { token } to the constructor; `
          + `(3) pay per call with an x402 client - wrap fetch with @x402/fetch and a funded `
          + `Base wallet, then pass it as { fetch }. Payment terms are on this error as `
          + `.terms (x402 v1) and .paymentRequiredHeader (x402 v2). Docs: https://ticktape.cc/auth.md`,
          { body, terms, paymentRequiredHeader },
        );
      }
      // token configured but rejected (exhausted / expired / rotated out)
      throw new PaymentRequiredError(
        `TickTape credit token rejected: ${body?.error || "unknown reason"}. `
        + `${body?.agent_hint || "Top up via POST /api/credits ($5 = 500 credits)."} `
        + `Docs: https://ticktape.cc/auth.md`,
        { body, terms, paymentRequiredHeader },
      );
    }

    // 202 = QUEUED (preflight_copy, free) - a valid, useful response
    if (!res.ok && res.status !== 202) {
      throw new TickTapeError(
        `TickTape ${path} failed (HTTP ${res.status}): ${body?.error || text.slice(0, 200)}`,
        { status: res.status, body },
      );
    }
    return body;
  }
}

export default TickTape;
