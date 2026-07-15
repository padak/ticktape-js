/**
 * Smoke test against the LIVE TickTape API - free endpoints only:
 * sandbox responses (never charged, never rate-limited) plus one expected
 * 402 challenge (probing terms costs nothing). Run: node --test test/smoke.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { TickTape, PaymentRequiredError, TickTapeError } from "../src/index.js";

const tt = new TickTape();

test("preflightTrade sandbox returns a verdict with reasons and numbers", async () => {
  const r = await tt.preflightTrade(
    { slug: "will-x-happen-in-2026", outcome: "Yes", side: "BUY", usd: 250 },
    { sandbox: true },
  );
  assert.equal(r.ok, true);
  assert.equal(r.sandbox, true);
  assert.ok(["OK", "CAUTION", "VETO"].includes(r.verdict), `verdict: ${r.verdict}`);
  assert.ok(Array.isArray(r.reasons) && r.reasons.length > 0);
  assert.equal(typeof r.numbers.best_price, "number");
  assert.equal(typeof r.numbers.expected_slippage_cents, "number");
  assert.equal(typeof r.numbers.safe_size_usd, "number");
});

test("preflightCopy sandbox returns a copy verdict and ROI fields", async () => {
  const r = await tt.preflightCopy("0x1234567890abcdef1234567890abcdef12345678", { sandbox: true });
  assert.equal(r.ok, true);
  assert.equal(r.sandbox, true);
  assert.ok(["COPY", "WATCH", "VETO", "NO_COVERAGE", "QUEUED"].includes(r.verdict));
  assert.equal(typeof r.roi_fee_inclusive_pct, "number");
  assert.equal(typeof r.win_rate_pct, "number");
});

test("leaderboard sandbox returns wallets array", async () => {
  const r = await tt.leaderboard({ sandbox: true });
  assert.equal(r.ok, true);
  assert.ok(Array.isArray(r.wallets) && r.wallets.length > 0);
  assert.ok(r.wallets[0].verdict);
});

test("redList sandbox returns wallets array", async () => {
  const r = await tt.redList({ sandbox: true });
  assert.equal(r.ok, true);
  assert.ok(Array.isArray(r.wallets) && r.wallets.length > 0);
});

test("creditsBalance without token returns pack info (free)", async () => {
  const r = await tt.creditsBalance();
  assert.equal(r.ok, true);
  assert.equal(r.pack.credits, 500);
  assert.equal(typeof r.costs.preflight_trade, "number");
});

test("live call without token throws PaymentRequiredError with x402 terms", async () => {
  await assert.rejects(
    () => tt.leaderboard(),
    (e) => {
      assert.ok(e instanceof PaymentRequiredError, `got ${e.constructor.name}: ${e.message}`);
      assert.ok(e instanceof TickTapeError);
      assert.equal(e.status, 402);
      // x402 v1 terms from the body
      assert.ok(e.terms, "terms missing");
      assert.equal(e.terms.scheme, "exact");
      assert.ok(e.terms.payTo?.startsWith("0x"));
      assert.ok(Number(e.terms.maxAmountRequired) > 0);
      // raw x402 v2 header
      assert.ok(e.paymentRequiredHeader, "PAYMENT-REQUIRED header missing");
      const v2 = JSON.parse(Buffer.from(e.paymentRequiredHeader, "base64").toString("utf8"));
      assert.equal(v2.x402Version, 2);
      // message points the agent at its options
      assert.match(e.message, /@x402\/fetch/);
      assert.match(e.message, /ticktape\.cc\/auth\.md/);
      return true;
    },
  );
});

test("bogus credit token on a live call throws PaymentRequiredError", async () => {
  const bad = new TickTape({ token: "tk_0x0000000000000000000000000000000000000000_nope" });
  await assert.rejects(
    () => bad.leaderboard(),
    (e) => e instanceof PaymentRequiredError && /rejected/i.test(e.message),
  );
});
