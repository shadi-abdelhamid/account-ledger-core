/**
 * One test that fails against this design, on purpose.
 *
 * Run it alone:
 *
 *     npm run test:failing
 *
 * `npm test` does not load this file. A pass here would mean reversals had
 * started refunding overdraft fees.
 */
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { Effect } from "effect"
import { formatMoney } from "../src/money.js"
import { replay } from "../src/replay.js"

describe("fee retention counterexample", () => {
  it("does not return fees and balance to their pre-E7 values", () => {
    // WHAT THIS REVEALS
    // Acceptance criterion 6 says that after E9, all balances and fees
    // return to their pre-E7 values. Pre-E7, at the Day 4 close, ACC-001
    // is AED 465.00 and no overdraft fee has been assessed.
    //
    // E7 is a Day 5 debit of AED 620.00 with value day 2. It makes the
    // Day 2, Day 4, and Day 5 value-dated closings negative, and the
    // engine books three AED 25.00 fees. E9 appends the opposite of E7
    // only. The journal is append-only, so those fee entries stay.
    // After Day 6 close the balance is AED 390.00, not AED 465.00, and
    // the fee days are still 2, 4, and 5.
    //
    // The assertion below encodes criterion 6. It fails because this
    // design treats a fee as its own ledger fact, not as a side effect
    // that disappears when the debit that exposed the overdraft is
    // reversed. Refunding the fees would need a separate compensating
    // credit, which E9 does not request.
    const result = Effect.runSync(replay({ capitalize: false }))
    const day6 = result.days[5]
    assert.ok(day6)
    assert.equal(
      formatMoney(day6.closings.get("ACC-001")!),
      "465.00",
      "criterion 6 expects the Day 6 balance to match the pre-E7 balance",
    )
    assert.equal(
      result.ledger.feeDays("ACC-001").size,
      0,
      "criterion 6 expects every overdraft fee to be gone after E9",
    )
  })
})
