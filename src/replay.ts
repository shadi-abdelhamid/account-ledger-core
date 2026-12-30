import { Effect } from "effect"
import type { LedgerInvariant } from "./errors.js"
import { WINDOW_LAST_DAY, makeLedger, type LedgerShape } from "./ledger.js"
import type { AuthRecord, FeeRecord, LedgerEvent, Rejection } from "./model.js"
import { subtract, type Money } from "./money.js"
import { ACCOUNTS, EVENTS } from "./stream.js"

export interface DayReport {
  readonly day: number
  readonly closings: ReadonlyMap<string, Money>
  readonly available: ReadonlyMap<string, Money>
  readonly holds: ReadonlyMap<string, Money>
  readonly fees: readonly FeeRecord[]
  readonly authorizations: ReadonlyMap<string, ReadonlyMap<string, AuthRecord>>
  readonly errors: readonly Rejection[]
  readonly accruals: ReadonlyMap<string, Money>
  readonly processed: readonly string[]
}

export interface ReplayResult {
  readonly ledger: LedgerShape
  readonly days: readonly DayReport[]
  readonly capitalized: ReadonlyMap<string, Money>
  readonly finalClosings: ReadonlyMap<string, Money>
}

export interface ReplayOptions {
  readonly events?: readonly LedgerEvent[]
  readonly capitalize?: boolean
}

export const replay = (options: ReplayOptions = {}): Effect.Effect<ReplayResult, LedgerInvariant> =>
  Effect.gen(function* () {
    const stream = options.events ?? EVENTS
    const capitalize = options.capitalize ?? true
    const ledger = yield* makeLedger(ACCOUNTS)
    const days: DayReport[] = []
    let currentDay = 1
    let processedToday: string[] = []
    let errorsBefore = 0

    const closeThrough = (targetDay: number): Effect.Effect<void, LedgerInvariant> =>
      Effect.gen(function* () {
        while (currentDay < targetDay) {
          yield* ledger.closeDay(currentDay)
          days.push(snapshot(ledger, currentDay, processedToday, errorsBefore))
          processedToday = []
          errorsBefore = ledger.rejections().length
          currentDay += 1
        }
      })

    for (const event of stream) {
      if (event.bookedDay > currentDay) {
        yield* closeThrough(event.bookedDay)
      }
      // A booked day earlier than the open day is a late arrival.
      // It is processed on the open day and does not rewind the close.
      yield* ledger.apply(event, currentDay)
      processedToday.push(event.eventId)
    }

    yield* closeThrough(WINDOW_LAST_DAY + 1)

    const capitalized = new Map<string, Money>()
    if (capitalize) {
      const before = new Map<string, Money>()
      for (const accountId of ledger.accounts.keys()) {
        before.set(accountId, ledger.closing(accountId, WINDOW_LAST_DAY))
      }
      yield* ledger.capitalizeInterest()
      for (const accountId of ledger.accounts.keys()) {
        const previous = before.get(accountId)
        if (previous === undefined) continue
        capitalized.set(accountId, subtract(ledger.closing(accountId, WINDOW_LAST_DAY), previous))
      }
    }

    const finalClosings = new Map<string, Money>()
    for (const accountId of ledger.accounts.keys()) {
      finalClosings.set(accountId, ledger.closing(accountId, WINDOW_LAST_DAY))
    }

    return { ledger, days, capitalized, finalClosings }
  })

function snapshot(
  ledger: LedgerShape,
  day: number,
  processed: readonly string[],
  errorsBefore: number,
): DayReport {
  const closings = new Map<string, Money>()
  const available = new Map<string, Money>()
  const holds = new Map<string, Money>()
  const authorizations = new Map<string, ReadonlyMap<string, AuthRecord>>()
  const accruals = new Map<string, Money>()
  for (const accountId of ledger.accounts.keys()) {
    closings.set(accountId, ledger.closing(accountId, day))
    const hold = ledger.activeHolds(accountId)
    holds.set(accountId, hold)
    available.set(accountId, subtract(ledger.ledgerBalance(accountId), hold))
    authorizations.set(accountId, ledger.authorizationStates(accountId))
    accruals.set(accountId, ledger.accrual(accountId, day))
  }
  return {
    day,
    closings,
    available,
    holds,
    fees: ledger.feesBookedOn(day),
    authorizations,
    errors: ledger.rejections().slice(errorsBefore),
    accruals,
    processed: [...processed],
  }
}

/** Apply the canonical stream through one event, closing days that finish first. */
export const replayUntil = (eventId: string): Effect.Effect<{ ledger: LedgerShape; day: number }, LedgerInvariant> =>
  Effect.gen(function* () {
    const ledger = yield* makeLedger(ACCOUNTS)
    let currentDay = 1
    for (const event of EVENTS) {
      if (event.bookedDay > currentDay) {
        while (currentDay < event.bookedDay) {
          yield* ledger.closeDay(currentDay)
          currentDay += 1
        }
      }
      yield* ledger.apply(event, currentDay)
      if (event.eventId === eventId) return { ledger, day: currentDay }
    }
    return yield* Effect.die(`event ${eventId} is not in the stream`)
  })
