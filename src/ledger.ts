import { Context, Effect, Layer, Ref } from "effect"
import { LedgerInvariant } from "./errors.js"
import { Journal } from "./journal.js"
import type {
  Account,
  AccrualRecord,
  AuthRecord,
  FeeRecord,
  JournalEntry,
  LedgerEvent,
  Posting,
  Rejection,
} from "./model.js"
import {
  OVERDRAFT_FEE_MINOR,
  add,
  dailyInterest,
  money,
  negate,
  showMoney,
  splitInstalments,
  subtract,
  zero,
  type Money,
} from "./money.js"

export const WINDOW_LAST_DAY = 6

export interface LedgerShape {
  readonly accounts: ReadonlyMap<string, Account>
  readonly journal: Journal
  readonly rejections: () => readonly Rejection[]
  readonly closing: (accountId: string, day: number) => Money
  readonly ledgerBalance: (accountId: string) => Money
  readonly activeHolds: (accountId: string) => Money
  readonly available: (accountId: string) => Money
  readonly authorizationStates: (accountId: string) => ReadonlyMap<string, AuthRecord>
  readonly feeDays: (accountId: string) => ReadonlySet<number>
  readonly feesBookedOn: (bookedDay: number) => readonly FeeRecord[]
  readonly accrual: (accountId: string, day: number) => Money
  readonly accrualTotal: (accountId: string) => Money
  readonly postingsForEvent: (eventId: string) => readonly Posting[]
  readonly eventWasAccepted: (eventId: string) => boolean
  readonly apply: (event: LedgerEvent, processingDay: number) => Effect.Effect<void, LedgerInvariant>
  readonly closeDay: (day: number) => Effect.Effect<void, LedgerInvariant>
  readonly capitalizeInterest: () => Effect.Effect<void, LedgerInvariant>
}

export class Ledger extends Context.Service<Ledger, LedgerShape>()("Ledger") {}

interface LedgerState {
  lastClosedDay: number
  capitalized: boolean
  reversedEvents: Set<string>
  seq: number
  rejections: Rejection[]
}

export function makeLedger(accounts: readonly Account[]): Effect.Effect<LedgerShape> {
  return Effect.gen(function* () {
    const accountMap = new Map(accounts.map((account) => [account.accountId, account]))
    const journal = new Journal()
    const state = yield* Ref.make<LedgerState>({
      lastClosedDay: 0,
      capitalized: false,
      reversedEvents: new Set(),
      seq: 0,
      rejections: [],
    })

    const read = () => Ref.getUnsafe(state)

    const accountOf = (accountId: string): Account => {
      const account = accountMap.get(accountId)
      if (account === undefined) {
        throw new LedgerInvariant({ reason: `unknown account ${accountId}` })
      }
      return account
    }

    const closing = (accountId: string, day: number): Money => {
      const account = accountOf(accountId)
      let total = account.opening
      for (const entry of journal.entries) {
        for (const posting of entry.postings) {
          if (posting.accountId === accountId && posting.valueDay <= day) {
            total = add(total, posting.amount)
          }
        }
      }
      return total
    }

    const ledgerBalance = (accountId: string): Money => closing(accountId, WINDOW_LAST_DAY + 10)

    const authorizationStates = (accountId: string): ReadonlyMap<string, AuthRecord> => {
      const latest = new Map<string, AuthRecord>()
      for (const entry of journal.entries) {
        for (const record of entry.authorizations) {
          if (record.accountId === accountId) latest.set(record.authId, record)
        }
      }
      return latest
    }

    const activeHolds = (accountId: string): Money => {
      const account = accountOf(accountId)
      let total = zero(account.currency)
      for (const record of authorizationStates(accountId).values()) {
        if (record.status === "APPROVED") total = add(total, record.hold)
      }
      return total
    }

    const available = (accountId: string): Money => subtract(ledgerBalance(accountId), activeHolds(accountId))

    const feeDays = (accountId: string): ReadonlySet<number> => {
      const days = new Set<number>()
      for (const entry of journal.entries) {
        for (const fee of entry.fees) {
          if (fee.accountId === accountId) days.add(fee.valueDay)
        }
      }
      return days
    }

    const feesBookedOn = (bookedDay: number): readonly FeeRecord[] => {
      const found: FeeRecord[] = []
      for (const entry of journal.entries) {
        if (entry.bookedDay !== bookedDay) continue
        found.push(...entry.fees)
      }
      return found
    }

    const accrualRecorded = (accountId: string, day: number): boolean =>
      journal.entries.some((entry) =>
        entry.accruals.some((record) => record.accountId === accountId && record.day === day),
      )

    const accrual = (accountId: string, day: number): Money => {
      const account = accountOf(accountId)
      let amount = zero(account.currency)
      for (const entry of journal.entries) {
        for (const record of entry.accruals) {
          if (record.accountId === accountId && record.day === day) amount = record.amount
        }
      }
      return amount
    }

    const accrualTotal = (accountId: string): Money => {
      const account = accountOf(accountId)
      let total = zero(account.currency)
      for (let day = 1; day <= WINDOW_LAST_DAY; day += 1) {
        total = add(total, accrual(accountId, day))
      }
      return total
    }

    const postingsForEvent = (eventId: string): readonly Posting[] => {
      const found: Posting[] = []
      for (const entry of journal.entries) {
        if (entry.eventId === eventId && entry.kind === "EVENT") found.push(...entry.postings)
      }
      return found
    }

    const eventWasAccepted = (eventId: string): boolean =>
      journal.entries.some((entry) => entry.eventId === eventId && entry.kind === "EVENT")

    const append = (
      bookedDay: number,
      kind: JournalEntry["kind"],
      eventId: string | null,
      parts: {
        postings?: readonly Posting[]
        authorizations?: readonly AuthRecord[]
        fees?: readonly FeeRecord[]
        accruals?: readonly AccrualRecord[]
        note?: string
      } = {},
    ): Effect.Effect<void> =>
      Ref.update(state, (current) => {
        const seq = current.seq + 1
        journal.append({
          seq,
          bookedDay,
          kind,
          eventId,
          postings: parts.postings ?? [],
          authorizations: parts.authorizations ?? [],
          fees: parts.fees ?? [],
          accruals: parts.accruals ?? [],
          note: parts.note ?? "",
        })
        return { ...current, seq }
      })

    const reject = (processingDay: number, eventId: string, reason: string): Effect.Effect<void> =>
      Ref.update(state, (current) => ({
        ...current,
        rejections: [...current.rejections, { processingDay, eventId, reason }],
      }))

    const assessFees = (
      accountId: string,
      throughDay: number,
      bookedDay: number,
    ): Effect.Effect<void> =>
      Effect.gen(function* () {
        const account = accountOf(accountId)
        const feeMinor = OVERDRAFT_FEE_MINOR[account.currency.code]
        if (feeMinor === undefined) return
        const already = new Set(feeDays(accountId))
        for (let day = 1; day <= throughDay; day += 1) {
          if (already.has(day)) continue
          if (closing(accountId, day).minor >= 0n) continue
          const fee = money(account.currency, feeMinor)
          yield* append(bookedDay, "FEE", null, {
            postings: [{
              accountId,
              valueDay: day,
              amount: negate(fee),
              reason: `overdraft fee day ${day}`,
            }],
            fees: [{ accountId, valueDay: day, amount: fee, bookedDay }],
            note: `overdraft ${showMoney(fee)} value day ${day}`,
          })
          already.add(day)
        }
      })

    const recordCloseAccrual = (accountId: string, day: number): Effect.Effect<void, LedgerInvariant> =>
      Effect.gen(function* () {
        if (accrualRecorded(accountId, day)) {
          return yield* new LedgerInvariant({ reason: `accrual for ${accountId} day ${day} already recorded` })
        }
        const account = accountOf(accountId)
        const wanted = dailyInterest(closing(accountId, day))
        yield* append(day, "ACCRUAL", null, {
          accruals: [{
            accountId,
            day,
            amount: wanted,
            previous: zero(account.currency),
          }],
          note: `day ${day} interest ${showMoney(wanted)}`,
        })
      })

    const restateClosedAccruals = (accountId: string, bookedDay: number): Effect.Effect<void, LedgerInvariant> =>
      Effect.gen(function* () {
        const changes: AccrualRecord[] = []
        const lastClosed = read().lastClosedDay
        for (let day = 1; day <= lastClosed; day += 1) {
          if (!accrualRecorded(accountId, day)) {
            return yield* new LedgerInvariant({ reason: `closed day ${day} has no accrual for ${accountId}` })
          }
          const wanted = dailyInterest(closing(accountId, day))
          const previous = accrual(accountId, day)
          if (wanted.minor === previous.minor) continue
          changes.push({ accountId, day, amount: wanted, previous })
        }
        if (changes.length === 0) return
        yield* append(bookedDay, "ACCRUAL", null, {
          accruals: changes,
          note: "interest accrual restated after a value-dated balance change",
        })
      })

    const afterBalanceChange = (accountId: string, processingDay: number): Effect.Effect<void, LedgerInvariant> =>
      Effect.gen(function* () {
        if (read().lastClosedDay <= 0) return
        yield* assessFees(accountId, read().lastClosedDay, processingDay)
        yield* restateClosedAccruals(accountId, processingDay)
      })

    const requireAmount = (
      event: LedgerEvent,
      processingDay: number,
    ): Effect.Effect<Money | null> =>
      Effect.gen(function* () {
        const account = accountOf(event.accountId)
        if (event.amount === undefined) {
          yield* reject(processingDay, event.eventId, "amount required")
          return null
        }
        if (event.amount.currency.code !== account.currency.code) {
          yield* reject(
            processingDay,
            event.eventId,
            `amount currency ${event.amount.currency.code} does not match ${account.currency.code}`,
          )
          return null
        }
        return event.amount
      })

    const credit = (event: LedgerEvent, processingDay: number): Effect.Effect<void, LedgerInvariant> =>
      Effect.gen(function* () {
        const amount = yield* requireAmount(event, processingDay)
        if (amount === null) return
        if (amount.minor <= 0n) {
          yield* reject(processingDay, event.eventId, "credit must be positive")
          return
        }
        const parts = event.instalments ?? 1
        const shares = splitInstalments(amount, parts)
        yield* append(processingDay, "EVENT", event.eventId, {
          postings: shares.map((share, index) => ({
            accountId: event.accountId,
            valueDay: event.valueDay,
            amount: share,
            reason: `${event.eventId} instalment ${index + 1}/${parts}`,
          })),
          note: `credit ${showMoney(amount)}`,
        })
        yield* afterBalanceChange(event.accountId, processingDay)
      })

    const debit = (event: LedgerEvent, processingDay: number): Effect.Effect<void, LedgerInvariant> =>
      Effect.gen(function* () {
        const amount = yield* requireAmount(event, processingDay)
        if (amount === null) return
        if (amount.minor <= 0n) {
          yield* reject(processingDay, event.eventId, "debit must be positive")
          return
        }
        yield* append(processingDay, "EVENT", event.eventId, {
          postings: [{
            accountId: event.accountId,
            valueDay: event.valueDay,
            amount: negate(amount),
            reason: event.eventId,
          }],
          note: `debit ${showMoney(amount)}`,
        })
        yield* afterBalanceChange(event.accountId, processingDay)
      })

    const authorize = (event: LedgerEvent, processingDay: number): Effect.Effect<void> =>
      Effect.gen(function* () {
        const amount = yield* requireAmount(event, processingDay)
        if (amount === null) return
        if (event.authId === undefined) {
          yield* reject(processingDay, event.eventId, "authorization id required")
          return
        }
        if (authorizationStates(event.accountId).has(event.authId)) {
          yield* reject(processingDay, event.eventId, `authorization ${event.authId} already recorded`)
          return
        }
        if (amount.minor <= 0n) {
          yield* reject(processingDay, event.eventId, "hold must be positive")
          return
        }
        const projected = subtract(available(event.accountId), amount)
        const status = projected.minor >= 0n ? "APPROVED" : "DECLINED"
        yield* append(processingDay, "EVENT", event.eventId, {
          authorizations: [{
            accountId: event.accountId,
            authId: event.authId,
            status,
            hold: amount,
            eventId: event.eventId,
          }],
          note: `${event.authId} ${status} hold ${showMoney(amount)}`,
        })
        if (status === "DECLINED") {
          yield* reject(
            processingDay,
            event.eventId,
            `${event.authId} declined: available ${showMoney(available(event.accountId))} cannot cover hold ${showMoney(amount)}`,
          )
        }
      })

    const settle = (event: LedgerEvent, processingDay: number): Effect.Effect<void, LedgerInvariant> =>
      Effect.gen(function* () {
        const amount = yield* requireAmount(event, processingDay)
        if (amount === null) return
        if (event.authId === undefined) {
          yield* reject(processingDay, event.eventId, "settlement requires an authorization id")
          return
        }
        const record = authorizationStates(event.accountId).get(event.authId)
        if (record === undefined) {
          yield* reject(
            processingDay,
            event.eventId,
            `settlement references unknown authorization ${event.authId}`,
          )
          return
        }
        if (record.status !== "APPROVED") {
          yield* reject(
            processingDay,
            event.eventId,
            `authorization ${event.authId} is ${record.status}, not open`,
          )
          return
        }
        if (amount.minor <= 0n) {
          yield* reject(processingDay, event.eventId, "settlement must be positive")
          return
        }
        if (amount.minor > record.hold.minor) {
          yield* reject(
            processingDay,
            event.eventId,
            `settlement ${showMoney(amount)} exceeds hold ${showMoney(record.hold)}`,
          )
          return
        }
        yield* append(processingDay, "EVENT", event.eventId, {
          postings: [{
            accountId: event.accountId,
            valueDay: event.valueDay,
            amount: negate(amount),
            reason: `settle ${event.authId}`,
          }],
          authorizations: [{
            accountId: event.accountId,
            authId: event.authId,
            status: "SETTLED",
            hold: record.hold,
            eventId: event.eventId,
          }],
          note: `settled ${event.authId} for ${showMoney(amount)}; hold released`,
        })
        yield* afterBalanceChange(event.accountId, processingDay)
      })

    const reverse = (event: LedgerEvent, processingDay: number): Effect.Effect<void, LedgerInvariant> =>
      Effect.gen(function* () {
        if (event.reverses === undefined) {
          yield* reject(processingDay, event.eventId, "reversal target required")
          return
        }
        if (read().reversedEvents.has(event.reverses)) {
          yield* reject(processingDay, event.eventId, `${event.reverses} was already reversed`)
          return
        }
        const original = postingsForEvent(event.reverses)
        if (original.length === 0) {
          yield* reject(processingDay, event.eventId, `reversal target ${event.reverses} has no postings`)
          return
        }
        if (original.some((posting) => posting.accountId !== event.accountId)) {
          yield* reject(processingDay, event.eventId, "reversal account mismatch")
          return
        }
        // Compensate only the original event's postings. Fees and authorization
        // decisions caused by that event stay on the journal.
        yield* append(processingDay, "EVENT", event.eventId, {
          postings: original.map((posting) => ({
            accountId: posting.accountId,
            valueDay: event.valueDay,
            amount: negate(posting.amount),
            reason: `reversal of ${event.reverses}`,
          })),
          note: `reverses ${event.reverses}`,
        })
        yield* Ref.update(state, (current) => {
          const reversedEvents = new Set(current.reversedEvents)
          reversedEvents.add(event.reverses!)
          return { ...current, reversedEvents }
        })
        yield* afterBalanceChange(event.accountId, processingDay)
      })

    const apply = (event: LedgerEvent, processingDay: number): Effect.Effect<void, LedgerInvariant> =>
      Effect.gen(function* () {
        if (read().capitalized) {
          return yield* new LedgerInvariant({ reason: "ledger is closed after capitalization" })
        }
        if (!accountMap.has(event.accountId)) {
          yield* reject(processingDay, event.eventId, "unknown account")
          return
        }
        switch (event.type) {
          case "CREDIT":
            yield* credit(event, processingDay)
            return
          case "DEBIT":
            yield* debit(event, processingDay)
            return
          case "AUTHORIZATION":
            yield* authorize(event, processingDay)
            return
          case "SETTLEMENT":
            yield* settle(event, processingDay)
            return
          case "REVERSAL":
            yield* reverse(event, processingDay)
            return
        }
      })

    const closeDay = (day: number): Effect.Effect<void, LedgerInvariant> =>
      Effect.gen(function* () {
        const lastClosed = read().lastClosedDay
        if (day !== lastClosed + 1) {
          return yield* new LedgerInvariant({ reason: `cannot close day ${day} after day ${lastClosed}` })
        }
        for (const accountId of accountMap.keys()) {
          yield* assessFees(accountId, day, day)
        }
        yield* Ref.update(state, (current) => ({ ...current, lastClosedDay: day }))
        for (const accountId of accountMap.keys()) {
          yield* recordCloseAccrual(accountId, day)
        }
        yield* append(day, "DAY_CLOSE", null, { note: `closed day ${day}` })
      })

    const capitalizeInterest = (): Effect.Effect<void, LedgerInvariant> =>
      Effect.gen(function* () {
        if (read().lastClosedDay !== WINDOW_LAST_DAY) {
          return yield* new LedgerInvariant({ reason: "capitalize only after day 6 close" })
        }
        if (read().capitalized) {
          return yield* new LedgerInvariant({ reason: "interest already capitalized" })
        }
        for (const accountId of accountMap.keys()) {
          const total = accrualTotal(accountId)
          let running = 0n
          for (let day = 1; day <= WINDOW_LAST_DAY; day += 1) {
            running += accrual(accountId, day).minor
          }
          if (running !== total.minor) {
            return yield* new LedgerInvariant({ reason: "daily accruals do not sum to capitalization" })
          }
          yield* append(WINDOW_LAST_DAY, "INTEREST", null, {
            postings: total.minor === 0n
              ? []
              : [{
                  accountId,
                  valueDay: WINDOW_LAST_DAY,
                  amount: total,
                  reason: "INTEREST_CAPITALIZATION",
                }],
            note: `capitalized ${showMoney(total)}`,
          })
        }
        yield* Ref.update(state, (current) => ({ ...current, capitalized: true }))
      })

    return {
      accounts: accountMap,
      journal,
      rejections: () => read().rejections,
      closing,
      ledgerBalance,
      activeHolds,
      available,
      authorizationStates,
      feeDays,
      feesBookedOn,
      accrual,
      accrualTotal,
      postingsForEvent,
      eventWasAccepted,
      apply,
      closeDay,
      capitalizeInterest,
    }
  })
}

export const LedgerLive = (accounts: readonly Account[]): Layer.Layer<Ledger> =>
  Layer.effect(Ledger, makeLedger(accounts))
