import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { Effect } from "effect"
import { makeLedger } from "../src/ledger.js"
import { formatMoney, parseMoneyOrThrow, BHD } from "../src/money.js"
import { replay, replayUntil } from "../src/replay.js"
import { ACCOUNTS, EVENTS, aed } from "../src/stream.js"

const result = Effect.runSync(replay())
const ledger = result.ledger

function run<A, E>(effect: Effect.Effect<A, E>): A {
  return Effect.runSync(effect)
}

describe("ledger replay", () => {
  it("keeps the journal append-only", () => {
    const entries = ledger.journal.entries
    assert.ok(entries.length > 0)
    const first = entries[0]
    assert.ok(first)
    assert.throws(() => {
      ;(first as { note: string }).note = "mutated"
    })
    assert.equal("delete" in ledger.journal, false)
    assert.equal("update" in ledger.journal, false)
    assert.equal(ledger.eventWasAccepted("E7"), true)
    assert.equal(ledger.eventWasAccepted("E9"), true)
    const e7 = ledger.postingsForEvent("E7")
    assert.equal(e7.length, 1)
    assert.equal(formatMoney(e7[0]!.amount), "-620.00")
  })

  it("accepts criterion 1: Day 2 at end of Day 5 before fees is -370.00", () => {
    const until = run(replayUntil("E8"))
    assert.equal(until.day, 5)
    const account = until.ledger.accounts.get("ACC-001")
    assert.ok(account)
    let total = account.opening.minor
    for (const entry of until.ledger.journal.entries) {
      if (entry.kind === "FEE") continue
      for (const posting of entry.postings) {
        if (posting.accountId === "ACC-001" && posting.valueDay <= 2) {
          total += posting.amount.minor
        }
      }
    }
    assert.equal(formatMoney({ currency: account.currency, minor: total }), "-370.00")
  })

  it("refuses criterion 2: E7 assesses three fees, not one on Day 2", () => {
    const fees = ledger.feesBookedOn(5).filter((fee) => fee.accountId === "ACC-001")
    assert.deepEqual(fees.map((fee) => fee.valueDay), [2, 4, 5])
    assert.equal(fees.length, 3)
    assert.notEqual(fees.length, 1)
  })

  it("accepts criterion 3: Auth-A settlement is accepted", () => {
    assert.equal(ledger.eventWasAccepted("E5"), true)
    assert.equal(ledger.authorizationStates("ACC-001").get("Auth-A")?.status, "SETTLED")
    assert.equal(formatMoney(ledger.postingsForEvent("E5")[0]!.amount), "-185.00")
  })

  it("accepts criterion 4: unknown settlement is rejected and funds stay", () => {
    assert.equal(ledger.eventWasAccepted("E6"), false)
    const reasons = ledger.rejections().filter((item) => item.eventId === "E6")
    assert.equal(reasons.length, 1)
    assert.match(reasons[0]!.reason, /unknown authorization Auth-Z/)
    assert.equal(ledger.postingsForEvent("E6").length, 0)
  })

  it("accepts criterion 5: an approved hold reduces available balance only", () => {
    const until = run(replayUntil("E3"))
    assert.equal(formatMoney(until.ledger.ledgerBalance("ACC-001")), "250.00")
    assert.equal(formatMoney(until.ledger.activeHolds("ACC-001")), "200.00")
    assert.equal(formatMoney(until.ledger.available("ACC-001")), "50.00")
    assert.equal(until.ledger.authorizationStates("ACC-001").get("Auth-A")?.status, "APPROVED")
  })

  it("refuses criterion 6: fees survive the reversal", () => {
    assert.equal(formatMoney(result.days[3]!.closings.get("ACC-001")!), "465.00")
    assert.equal(result.days[3]!.fees.length, 0)
    assert.equal(formatMoney(result.days[5]!.closings.get("ACC-001")!), "390.00")
    assert.equal(ledger.feeDays("ACC-001").size, 3)
    assert.notEqual(formatMoney(result.days[5]!.closings.get("ACC-001")!), "465.00")
  })

  it("refuses criterion 7: instalments are not all 3.334", () => {
    const shares = ledger.postingsForEvent("E10").map((posting) => formatMoney(posting.amount))
    assert.deepEqual(shares, ["3.334", "3.333", "3.333"])
    const sum = ledger.postingsForEvent("E10").reduce((total, posting) => total + posting.amount.minor, 0n)
    assert.equal(sum, 10_000n)
  })

  it("refuses criterion 8: capitalization equals the rounded accrual sum", () => {
    for (const accountId of ["ACC-001", "ACC-002"]) {
      assert.equal(result.capitalized.get(accountId)?.minor, ledger.accrualTotal(accountId).minor)
    }
    assert.equal(formatMoney(result.capitalized.get("ACC-001")!), "0.93")
    assert.equal(formatMoney(result.capitalized.get("ACC-002")!), "0.008")
    assert.equal(formatMoney(result.finalClosings.get("ACC-001")!), "390.93")
    assert.equal(formatMoney(result.finalClosings.get("ACC-002")!), "10.008")
  })

  it("declines Auth-B and does not reopen it after the reversal", () => {
    assert.equal(ledger.authorizationStates("ACC-001").get("Auth-B")?.status, "DECLINED")
    assert.equal(formatMoney(ledger.activeHolds("ACC-001")), "0.00")
    const reasons = ledger.rejections().filter((item) => item.eventId === "E8")
    assert.equal(reasons.length, 1)
    assert.match(reasons[0]!.reason, /declined/)
  })

  it("covers each day of the window", () => {
    assert.deepEqual(result.days.map((day) => day.day), [1, 2, 3, 4, 5, 6])
    assert.equal(formatMoney(result.days[0]!.closings.get("ACC-001")!), "250.00")
    assert.equal(formatMoney(result.days[4]!.closings.get("ACC-001")!), "-230.00")
    assert.equal(formatMoney(result.days[4]!.closings.get("ACC-002")!), "0.000")
    assert.equal(formatMoney(ledger.closing("ACC-002", 5)), "10.000")
  })

  it("restates interest on the final value-dated closes", () => {
    const expected = new Map([
      [1, "0.10"],
      [2, "0.09"],
      [3, "0.25"],
      [4, "0.17"],
      [5, "0.16"],
      [6, "0.16"],
    ])
    for (const [day, amount] of expected) {
      assert.equal(formatMoney(ledger.accrual("ACC-001", day)), amount)
    }
    assert.equal(formatMoney(ledger.accrual("ACC-002", 5)), "0.004")
    assert.equal(formatMoney(ledger.accrual("ACC-002", 6)), "0.004")
  })

  it("does not assess an overdraft fee on BHD", () => {
    assert.equal(ledger.feeDays("ACC-002").size, 0)
  })

  it("leaves the balance unchanged when a settlement is rejected", () => {
    const until = run(replayUntil("E5"))
    const before = until.ledger.ledgerBalance("ACC-001").minor
    run(until.ledger.apply(EVENTS[5]!, 4))
    assert.equal(until.ledger.ledgerBalance("ACC-001").minor, before)
  })
})

describe("authorization rules", () => {
  it("approves a hold equal to the available balance", () => {
    const fresh = run(makeLedger(ACCOUNTS))
    run(fresh.apply({
      eventId: "C1",
      bookedDay: 1,
      type: "CREDIT",
      accountId: "ACC-001",
      valueDay: 1,
      amount: aed("50.00"),
    }, 1))
    run(fresh.apply({
      eventId: "A1",
      bookedDay: 1,
      type: "AUTHORIZATION",
      accountId: "ACC-001",
      valueDay: 1,
      amount: aed("50.00"),
      authId: "H1",
    }, 1))
    assert.equal(fresh.authorizationStates("ACC-001").get("H1")?.status, "APPROVED")
    assert.equal(formatMoney(fresh.available("ACC-001")), "0.00")
    assert.equal(formatMoney(fresh.ledgerBalance("ACC-001")), "50.00")
  })

  it("rejects a currency mismatch", () => {
    const fresh = run(makeLedger(ACCOUNTS))
    run(fresh.apply({
      eventId: "X1",
      bookedDay: 1,
      type: "CREDIT",
      accountId: "ACC-001",
      valueDay: 1,
      amount: parseMoneyOrThrow(BHD, "1.000"),
    }, 1))
    assert.equal(fresh.eventWasAccepted("X1"), false)
    assert.equal(formatMoney(fresh.ledgerBalance("ACC-001")), "0.00")
  })
})
