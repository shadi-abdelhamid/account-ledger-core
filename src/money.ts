import { Result } from "effect"

export type CurrencyCode = "AED" | "BHD"

export interface Currency {
  readonly code: CurrencyCode
  readonly places: number
  readonly scale: bigint
}

export const AED: Currency = { code: "AED", places: 2, scale: 100n }
export const BHD: Currency = { code: "BHD", places: 3, scale: 1000n }

export interface Money {
  readonly currency: Currency
  readonly minor: bigint
}

/** 0.04% per day = 4 / 10_000 of the positive closing balance. */
export const INTEREST_NUMERATOR = 4n
export const INTEREST_DENOMINATOR = 10_000n

/** Overdraft fee is defined only in AED. Half the fee would be 12.50. */
export const OVERDRAFT_FEE_MINOR: Partial<Record<CurrencyCode, bigint>> = {
  AED: 25n * AED.scale,
}

export class MoneyError extends Error {
  readonly _tag = "MoneyError"
}

export function money(currency: Currency, minor: bigint): Money {
  return { currency, minor }
}

export function zero(currency: Currency): Money {
  return money(currency, 0n)
}

export function parseMoney(currency: Currency, text: string): Result.Result<Money, MoneyError> {
  const raw = text.trim()
  const negative = raw.startsWith("-")
  const body = negative ? raw.slice(1) : raw
  if (!/^\d+(\.\d+)?$/.test(body)) {
    return Result.fail(new MoneyError(`invalid amount ${JSON.stringify(text)}`))
  }
  const [whole = "0", frac = ""] = body.split(".")
  if (frac.length > currency.places) {
    return Result.fail(
      new MoneyError(`${currency.code} allows ${currency.places} decimal places, got ${JSON.stringify(text)}`),
    )
  }
  const padded = frac.padEnd(currency.places, "0")
  const minor = BigInt(whole) * currency.scale + BigInt(padded === "" ? "0" : padded)
  return Result.succeed(money(currency, negative ? -minor : minor))
}

export function parseMoneyOrThrow(currency: Currency, text: string): Money {
  const parsed = parseMoney(currency, text)
  if (Result.isFailure(parsed)) {
    throw parsed.failure
  }
  return parsed.success
}

function sameCurrency(left: Money, right: Money): void {
  if (left.currency.code !== right.currency.code) {
    throw new MoneyError(`currency mismatch: ${left.currency.code} vs ${right.currency.code}`)
  }
}

export function add(left: Money, right: Money): Money {
  sameCurrency(left, right)
  return money(left.currency, left.minor + right.minor)
}

export function subtract(left: Money, right: Money): Money {
  sameCurrency(left, right)
  return money(left.currency, left.minor - right.minor)
}

export function negate(value: Money): Money {
  return money(value.currency, -value.minor)
}

export function formatMoney(value: Money): string {
  const negative = value.minor < 0n
  const absolute = negative ? -value.minor : value.minor
  const whole = absolute / value.currency.scale
  const frac = absolute % value.currency.scale
  const places = value.currency.places
  return `${negative ? "-" : ""}${whole.toString()}.${frac.toString().padStart(places, "0")}`
}

export function showMoney(value: Money): string {
  return `${value.currency.code} ${formatMoney(value)}`
}

/** Round a non-negative ratio to the nearest integer; ties to even. */
export function roundHalfEven(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n || denominator <= 0n) {
    throw new MoneyError("roundHalfEven expects a non-negative ratio")
  }
  const quotient = numerator / denominator
  const remainder = numerator % denominator
  const doubled = remainder * 2n
  if (doubled > denominator) return quotient + 1n
  if (doubled < denominator) return quotient
  return quotient % 2n === 0n ? quotient : quotient + 1n
}

/** 0.04% of a positive closing balance, rounded to the minor unit. */
export function dailyInterest(balance: Money): Money {
  if (balance.minor <= 0n) return zero(balance.currency)
  return money(
    balance.currency,
    roundHalfEven(balance.minor * INTEREST_NUMERATOR, INTEREST_DENOMINATOR),
  )
}

/**
 * Split a positive amount into instalments that sum to the total.
 * The leftover minor units go to the earliest instalments.
 * 10.000 BHD / 3 becomes 3.334, 3.333, 3.333.
 */
export function splitInstalments(total: Money, parts: number): Money[] {
  if (parts < 1) throw new MoneyError("parts must be positive")
  if (total.minor <= 0n) throw new MoneyError("instalment total must be positive")
  const count = BigInt(parts)
  const base = total.minor / count
  const remainder = total.minor % count
  const shares: Money[] = []
  for (let index = 0; index < parts; index += 1) {
    const extra = BigInt(index) < remainder ? 1n : 0n
    shares.push(money(total.currency, base + extra))
  }
  const sum = shares.reduce((totalMinor, share) => totalMinor + share.minor, 0n)
  if (sum !== total.minor) {
    throw new MoneyError("instalment split lost minor units")
  }
  return shares
}
