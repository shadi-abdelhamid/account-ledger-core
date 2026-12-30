import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { Result } from "effect"
import {
  AED,
  BHD,
  dailyInterest,
  formatMoney,
  parseMoney,
  parseMoneyOrThrow,
  roundHalfEven,
  splitInstalments,
} from "../src/money.js"

describe("money", () => {
  it("enforces currency precision", () => {
    assert.equal(parseMoneyOrThrow(AED, "1.20").minor, 120n)
    assert.equal(parseMoneyOrThrow(BHD, "1.200").minor, 1200n)
    assert.equal(Result.isFailure(parseMoney(AED, "1.200")), true)
    assert.equal(Result.isFailure(parseMoney(BHD, "1.2000")), true)
  })

  it("rounds half to even", () => {
    assert.equal(roundHalfEven(1n, 2n), 0n)
    assert.equal(roundHalfEven(3n, 2n), 2n)
    assert.equal(roundHalfEven(5n, 2n), 2n)
  })

  it("accrues no interest on a non-positive balance", () => {
    assert.equal(dailyInterest(parseMoneyOrThrow(AED, "0.00")).minor, 0n)
    assert.equal(dailyInterest(parseMoneyOrThrow(AED, "-1.00")).minor, 0n)
  })

  it("rounds interest at the currency precision", () => {
    assert.equal(formatMoney(dailyInterest(parseMoneyOrThrow(AED, "465.00"))), "0.19")
    assert.equal(formatMoney(dailyInterest(parseMoneyOrThrow(BHD, "10.000"))), "0.004")
  })

  it("splits BHD instalments so they sum to the credit", () => {
    const shares = splitInstalments(parseMoneyOrThrow(BHD, "10.000"), 3)
    assert.deepEqual(shares.map(formatMoney), ["3.334", "3.333", "3.333"])
    assert.equal(shares.reduce((sum, share) => sum + share.minor, 0n), 10_000n)
    assert.notDeepEqual(shares.map(formatMoney), ["3.334", "3.334", "3.334"])
  })
})
