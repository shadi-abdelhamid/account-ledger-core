import type { Currency, Money } from "./money.js"

export type EventType = "CREDIT" | "DEBIT" | "AUTHORIZATION" | "SETTLEMENT" | "REVERSAL"
export type AuthStatus = "APPROVED" | "DECLINED" | "SETTLED"
export type EntryKind = "EVENT" | "FEE" | "ACCRUAL" | "DAY_CLOSE" | "INTEREST"

export interface Account {
  readonly accountId: string
  readonly currency: Currency
  readonly opening: Money
}

export interface LedgerEvent {
  readonly eventId: string
  readonly bookedDay: number
  readonly type: EventType
  readonly accountId: string
  readonly valueDay: number
  readonly amount?: Money
  readonly authId?: string
  readonly reverses?: string
  readonly instalments?: number
}

export interface Posting {
  readonly accountId: string
  readonly valueDay: number
  readonly amount: Money
  readonly reason: string
}

export interface AuthRecord {
  readonly accountId: string
  readonly authId: string
  readonly status: AuthStatus
  readonly hold: Money
  readonly eventId: string
}

export interface AccrualRecord {
  readonly accountId: string
  readonly day: number
  readonly amount: Money
  readonly previous: Money
}

export interface FeeRecord {
  readonly accountId: string
  readonly valueDay: number
  readonly amount: Money
  readonly bookedDay: number
}

export interface Rejection {
  readonly processingDay: number
  readonly eventId: string
  readonly reason: string
}

export interface JournalEntry {
  readonly seq: number
  readonly bookedDay: number
  readonly kind: EntryKind
  readonly eventId: string | null
  readonly postings: readonly Posting[]
  readonly authorizations: readonly AuthRecord[]
  readonly fees: readonly FeeRecord[]
  readonly accruals: readonly AccrualRecord[]
  readonly note: string
}
