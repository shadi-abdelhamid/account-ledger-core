import { WINDOW_LAST_DAY, type LedgerShape } from "./ledger.js"
import { formatMoney, subtract } from "./money.js"
import type { ReplayResult } from "./replay.js"

export function formatReport(result: ReplayResult): string {
  const lines: string[] = []
  lines.push("In-memory ledger replay, Day 1 through Day 6")
  lines.push("Closing balances below are value-dated closings as known at that day's close.")
  lines.push("A later backdated entry can change an earlier day; the restated table follows Day 6.")
  lines.push("")

  for (const day of result.days) {
    lines.push(`=== Day ${day.day} ===`)
    lines.push(`Events processed: ${day.processed.length > 0 ? day.processed.join(", ") : "none"}`)
    for (const [accountId, account] of result.ledger.accounts) {
      const closing = day.closings.get(accountId)
      const hold = day.holds.get(accountId)
      const available = day.available.get(accountId)
      const accrual = day.accruals.get(accountId)
      if (closing === undefined || hold === undefined || available === undefined || accrual === undefined) {
        continue
      }
      lines.push(`${accountId} (${account.currency.code}) closing ledger balance: ${formatMoney(closing)}`)
      lines.push(
        `  holds ${formatMoney(hold)}  available ${formatMoney(available)}  interest accrued ${formatMoney(accrual)}`,
      )
    }
    if (day.fees.length > 0) {
      lines.push("Fee assessments:")
      for (const fee of day.fees) {
        lines.push(
          `  ${fee.accountId} overdraft ${fee.amount.currency.code} ${formatMoney(fee.amount)} value day ${fee.valueDay} booked day ${fee.bookedDay}`,
        )
      }
    } else {
      lines.push("Fee assessments: none")
    }
    lines.push("Authorization states:")
    let anyAuth = false
    for (const [accountId, states] of day.authorizations) {
      for (const [authId, record] of states) {
        anyAuth = true
        lines.push(`  ${accountId} ${authId}: ${record.status} hold ${formatMoney(record.hold)}`)
      }
    }
    if (!anyAuth) lines.push("  none")
    lines.push("Errors:")
    if (day.errors.length > 0) {
      for (const error of day.errors) lines.push(`  ${error.eventId}: ${error.reason}`)
    } else {
      lines.push("  none")
    }
    lines.push("")
  }

  lines.push("=== Restated value-dated closings after the full stream ===")
  lines.push("These use every posting, including late and backdated entries and retained fees.")
  lines.push("Interest is shown before capitalization.")
  for (let dayNumber = 1; dayNumber <= WINDOW_LAST_DAY; dayNumber += 1) {
    lines.push(`Day ${dayNumber}:`)
    for (const accountId of result.ledger.accounts.keys()) {
      let closing = result.ledger.closing(accountId, dayNumber)
      const capitalized = result.capitalized.get(accountId)
      if (capitalized !== undefined && dayNumber === WINDOW_LAST_DAY) {
        closing = subtract(closing, capitalized)
      }
      const accrual = result.ledger.accrual(accountId, dayNumber)
      lines.push(`  ${accountId} closing ${formatMoney(closing)}  interest ${formatMoney(accrual)}`)
    }
  }
  lines.push("")

  if (result.capitalized.size > 0) {
    lines.push("=== Interest capitalization, end of Day 6 ===")
    for (const [accountId, amount] of result.capitalized) {
      const total = result.ledger.accrualTotal(accountId)
      const finalClosing = result.finalClosings.get(accountId)
      lines.push(
        `${accountId}: capitalized ${formatMoney(amount)} (sum of rounded daily accruals ${formatMoney(total)})`,
      )
      if (finalClosing !== undefined) {
        lines.push(`  final closing ledger balance: ${formatMoney(finalClosing)}`)
      }
    }
    lines.push("")
  }

  lines.push("=== Authorization states at end of replay ===")
  for (const accountId of result.ledger.accounts.keys()) {
    const states = result.ledger.authorizationStates(accountId)
    if (states.size === 0) {
      lines.push(`${accountId}: none`)
      continue
    }
    for (const [authId, record] of states) {
      lines.push(`${accountId} ${authId}: ${record.status}`)
    }
  }

  lines.push("")
  lines.push("=== Errors ===")
  const rejections = result.ledger.rejections()
  if (rejections.length > 0) {
    for (const error of rejections) {
      lines.push(`Day ${error.processingDay} ${error.eventId}: ${error.reason}`)
    }
  } else {
    lines.push("none")
  }

  lines.push("")
  lines.push(
    `Day 2 closing ledger balance at end of Day 5, before any fee: ${formatMoney(day2BeforeFees(result.ledger))}`,
  )
  return `${lines.join("\n")}\n`
}

function day2BeforeFees(ledger: LedgerShape) {
  const account = ledger.accounts.get("ACC-001")
  if (account === undefined) {
    throw new Error("ACC-001 missing")
  }
  let total = account.opening
  for (const entry of ledger.journal.entries) {
    if (entry.kind === "DAY_CLOSE" && entry.bookedDay === 5) break
    if (entry.kind === "FEE") continue
    for (const posting of entry.postings) {
      if (posting.accountId === "ACC-001" && posting.valueDay <= 2) {
        total = { currency: total.currency, minor: total.minor + posting.amount.minor }
      }
    }
  }
  return total
}
