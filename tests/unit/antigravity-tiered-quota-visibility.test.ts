/**
 * Provider Limits must surface the live `-tiered` quota bucket of a callable Gemini Flash
 * family. Google reports Gemini 3.8 Flash quota only under `gemini-3.8-flash-tiered`, while
 * the callable catalog lists `gemini-3.8-flash-{high,medium,low}` — so the user-callable
 * filter silently dropped the only 3.8 row from the dashboard.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  isUsageQuotaKeyAllowed,
  normalizeUsageQuotasForProvider,
} from "../../src/lib/usage/providerLimits/quotaNormalize.ts";

test("tiered bucket of a callable Flash family is kept", () => {
  assert.equal(isUsageQuotaKeyAllowed("antigravity", "gemini-3.8-flash-tiered"), true);
  const out = normalizeUsageQuotasForProvider("antigravity", {
    "gemini-pro-agent": { remainingPercentage: 97 },
    "gemini-3.8-flash-tiered": { remainingPercentage: 97 },
  });
  assert.ok(out && "gemini-3.8-flash-tiered" in out);
});

test("tiered bucket of a retired or unknown family stays hidden", () => {
  assert.equal(isUsageQuotaKeyAllowed("antigravity", "gemini-3.6-flash-tiered"), false);
  assert.equal(isUsageQuotaKeyAllowed("antigravity", "made-up-model-tiered"), false);
  assert.equal(isUsageQuotaKeyAllowed("antigravity", "gemini_weekly"), false);
});
