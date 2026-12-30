import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { Effect } from "effect"
import { formatReport } from "../src/report.js"
import { replay } from "../src/replay.js"

describe("replay output", () => {
  it("prints closing balances, fees, authorization states, and errors for each day", () => {
    const text = formatReport(Effect.runSync(replay()))
    for (let day = 1; day <= 6; day += 1) {
      assert.match(text, new RegExp(`=== Day ${day} ===`))
    }
    assert.match(text, /closing ledger balance:/)
    assert.match(text, /Fee assessments:/)
    assert.match(text, /Authorization states:/)
    assert.match(text, /Errors:/)
    assert.match(text, /E6: settlement references unknown authorization Auth-Z/)
    assert.match(text, /Auth-B declined/)
    assert.match(text, /before any fee: -370.00/)
    assert.match(text, /final closing ledger balance: 390.93/)
    assert.match(text, /final closing ledger balance: 10.008/)
  })
})
