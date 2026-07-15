/**
 * Hand-written type definitions for the TickTape JS SDK.
 * The runtime is plain ESM JavaScript (src/index.js) - no build step.
 */

export interface TickTapeOptions {
  /** Prepaid credit bearer token (tk_...), from POST /api/credits. */
  token?: string;
  /** API origin. Default: https://ticktape.cc */
  baseUrl?: string;
  /**
   * Custom fetch implementation. Pass an x402-signing fetch (e.g. from
   * @x402/fetch) to pay per call automatically.
   */
  fetch?: typeof fetch;
}

export interface CallOptions {
  /**
   * When true, appends ?sandbox=1: free, deterministic example response
   * with the exact live field shapes. Never rate-limited, never charged.
   */
  sandbox?: boolean;
}

export type TradeVerdict = "OK" | "CAUTION" | "VETO";
export type CopyVerdict = "COPY" | "WATCH" | "VETO" | "NO_COVERAGE" | "QUEUED";

export interface PreflightTradeParams {
  /** CLOB token id (preferred). Either token_id, or slug + outcome. */
  token_id?: string;
  /** Market or event slug (polymarket.com/event/<slug> URLs work). */
  slug?: string;
  /** Outcome name ("Yes"/"No"), or candidate name for multi-outcome events. */
  outcome?: string;
  /** Default "BUY". */
  side?: "BUY" | "SELL";
  /** Order size in USD. Default 100, max 10000. */
  usd?: number;
  /** Override the CAUTION slippage threshold (cents/share). */
  max_slippage_c?: number;
  /** Override the VETO slippage threshold (cents/share). */
  veto_slippage_c?: number;
  /** Override the stale-book VETO threshold (seconds). */
  max_book_age_s?: number;
}

export interface PaidReceipt {
  credits_used?: number;
  credits_remaining?: number;
  price_paid_usdc?: string;
  transaction?: string;
  network?: string;
  receipt?: string | null;
}

export interface PreflightTradeResult {
  ok: boolean;
  verdict: TradeVerdict;
  reasons: string[];
  market: {
    slug: string | null;
    question: string | null;
    outcome: string | null;
    token_id: string;
  };
  order?: { side: "BUY" | "SELL"; usd: number };
  numbers?: {
    best_price: number;
    expected_vwap: number;
    expected_slippage_cents: number;
    visible_depth_usd: number;
    order_vs_depth_pct: number;
    taker_fee_usd: number;
    fee_drag_cents_per_share: number;
    fee_category: "sports" | "esports" | "crypto" | "politics" | "other";
    safe_size_usd: number;
    book_age_seconds: number | null;
  };
  meta?: Record<string, unknown>;
  paid?: PaidReceipt;
  sandbox?: boolean;
  [key: string]: unknown;
}

export interface PreflightCopyResult {
  ok: boolean;
  verdict: CopyVerdict;
  wallet: string;
  reasons: string[];
  /** Present on QUEUED (HTTP 202) responses - retry after this many seconds. */
  retry_after_seconds?: number;
  name?: string;
  window?: { from: string; to: string; days: number };
  n_first_entries?: number;
  n_resolved?: number;
  n_pending?: number;
  win_rate_pct?: number;
  roi_slippage_basis_pct?: number;
  roi_fee_inclusive_pct?: number;
  avg_entry_price?: number;
  entry_price_buckets?: Record<string, number>;
  category_mix_pct?: Record<string, number>;
  computed_at?: string;
  next_refresh_at?: string;
  method?: string;
  paid?: PaidReceipt;
  sandbox?: boolean;
  [key: string]: unknown;
}

export interface LeaderboardWallet {
  name?: string;
  wallet?: string;
  verdict: CopyVerdict;
  roi_fee_inclusive_pct?: number;
  oos_validated?: boolean;
  reasons?: string[];
  [key: string]: unknown;
}

export interface LeaderboardResult {
  ok: boolean;
  computed_at?: string;
  window?: string;
  method?: string;
  wallets: LeaderboardWallet[];
  /** Data recomputes nightly - do not re-purchase before this timestamp. */
  next_refresh_at?: string;
  paid?: PaidReceipt;
  sandbox?: boolean;
  [key: string]: unknown;
}

export interface CreditsInfo {
  ok: boolean;
  /** Present when a valid token was sent. */
  balance?: number;
  expires?: string | number;
  pack?: { usd: number; credits: number; valid_days: number };
  costs?: Record<string, number>;
  how?: string;
  why?: string;
  [key: string]: unknown;
}

/** x402 v1 payment terms (402 body accepts[0]). */
export interface X402Terms {
  scheme: string;
  network: string;
  asset: string;
  payTo: string;
  maxAmountRequired: string;
  resource: string;
  description?: string;
  mimeType?: string;
  maxTimeoutSeconds?: number;
  extra?: Record<string, unknown>;
  [key: string]: unknown;
}

export declare class TickTapeError extends Error {
  status: number | null;
  body: Record<string, unknown> | null;
  constructor(message: string, opts?: { status?: number | null; body?: object | null });
}

export declare class PaymentRequiredError extends TickTapeError {
  /** x402 v1 terms parsed from the 402 body accepts[0]. */
  terms: X402Terms | null;
  /** Raw base64 PAYMENT-REQUIRED response header (x402 v2 requirements). */
  paymentRequiredHeader: string | null;
  constructor(message: string, opts?: {
    status?: number;
    body?: object | null;
    terms?: X402Terms | null;
    paymentRequiredHeader?: string | null;
  });
}

export declare class TickTape {
  token: string | null;
  baseUrl: string;
  constructor(opts?: TickTapeOptions);
  preflightTrade(params: PreflightTradeParams, opts?: CallOptions): Promise<PreflightTradeResult>;
  preflightCopy(wallet: string, opts?: CallOptions): Promise<PreflightCopyResult>;
  leaderboard(opts?: CallOptions): Promise<LeaderboardResult>;
  redList(opts?: CallOptions): Promise<LeaderboardResult>;
  creditsBalance(opts?: CallOptions): Promise<CreditsInfo>;
}

export default TickTape;
