import { AED, BHD, parseMoneyOrThrow, zero, type Money } from "./money.js"
import type { Account, LedgerEvent } from "./model.js"

export function aed(text: string): Money {
  return parseMoneyOrThrow(AED, text)
}

export function bhd(text: string): Money {
  return parseMoneyOrThrow(BHD, text)
}

export const ACCOUNTS: readonly Account[] = [
  { accountId: "ACC-001", currency: AED, opening: zero(AED) },
  { accountId: "ACC-002", currency: BHD, opening: zero(BHD) },
]

/** Replayed in this order. E10 is booked Day 5 but arrives after E9 on Day 6. */
export const EVENTS: readonly LedgerEvent[] = [
  { eventId: "E1", bookedDay: 1, type: "CREDIT", accountId: "ACC-001", valueDay: 1, amount: aed("1200.00") },
  { eventId: "E2", bookedDay: 1, type: "DEBIT", accountId: "ACC-001", valueDay: 1, amount: aed("950.00") },
  { eventId: "E3", bookedDay: 2, type: "AUTHORIZATION", accountId: "ACC-001", valueDay: 2, amount: aed("200.00"), authId: "Auth-A" },
  { eventId: "E4", bookedDay: 3, type: "CREDIT", accountId: "ACC-001", valueDay: 3, amount: aed("400.00") },
  { eventId: "E5", bookedDay: 4, type: "SETTLEMENT", accountId: "ACC-001", valueDay: 4, amount: aed("185.00"), authId: "Auth-A" },
  { eventId: "E6", bookedDay: 4, type: "SETTLEMENT", accountId: "ACC-001", valueDay: 4, amount: aed("180.00"), authId: "Auth-Z" },
  { eventId: "E7", bookedDay: 5, type: "DEBIT", accountId: "ACC-001", valueDay: 2, amount: aed("620.00") },
  { eventId: "E8", bookedDay: 5, type: "AUTHORIZATION", accountId: "ACC-001", valueDay: 5, amount: aed("90.00"), authId: "Auth-B" },
  { eventId: "E9", bookedDay: 6, type: "REVERSAL", accountId: "ACC-001", valueDay: 2, reverses: "E7" },
  { eventId: "E10", bookedDay: 5, type: "CREDIT", accountId: "ACC-002", valueDay: 5, amount: bhd("10.000"), instalments: 3 },
]
