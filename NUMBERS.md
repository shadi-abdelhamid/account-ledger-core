# Numbers

Every constant the code relies on, and why that value is the one used. "Half" is the check the brief asked for: the neighbouring smaller figure is named, and the reason it is not used is the rule or the unit, not a preference for a round number.

## Window

| Constant | Value | Why this value, and not half |
| --- | --- | --- |
| `WINDOW_LAST_DAY` | 6 | The brief's window is Day 1 through Day 6. Day 3 would drop E5 through E10, the backdated debit, the reversal, and capitalization. |
| First day | 1 | Value days and booked days in the stream start at Day 1. Day 0 is not a close in this window. |

## Currencies

| Constant | Value | Why this value, and not half |
| --- | --- | --- |
| AED decimal places | 2 | The brief stores AED to 2 decimal places. 1 decimal place cannot represent AED 0.10 interest or the fils-level fee. |
| AED scale | 100 | 10^2 minor units per dirham. Scale 50 is not a decimal currency scale and would mis-parse `1.00`. |
| BHD decimal places | 3 | The brief stores BHD to 3 decimal places. 1 or 2 places cannot represent BHD 0.004 interest or the third instalment digit. |
| BHD scale | 1000 | 10^3 minor units per dinar. Scale 500 does not match three decimal places. |
| ACC-001 opening | 0.00 AED | Given. Half is still zero in substance; the given figure is zero. |
| ACC-002 opening | 0.000 BHD | Given. |

Amounts are integer minor units, stored as `bigint`. A JavaScript `number` cannot be trusted for a rule that says rounded accruals must sum exactly to the capitalized total, and a float cannot hold 0.10 and 0.004 safely either.

## Overdraft

| Constant | Value | Why this value, and not half |
| --- | --- | --- |
| Overdraft fee | AED 25.00 (2500 minor) | The brief sets AED 25.00. Half is AED 12.50, which is a different fee and would change every negative close and the final balance. |
| Fee frequency | once per account per value day | The brief says once per day per account. Charging twice on the same day would double the penalty the rule caps at one assessment. |
| Currencies charged | AED only | The fee is stated in AED, and the brief gives no BHD fee and no conversion rate. Applying 25.00 as if it were BHD, or charging 12.500 BHD, would invent a rule. |

## Interest

| Constant | Value | Why this value, and not half |
| --- | --- | --- |
| Daily rate | 0.04% = 4 / 10,000 | The brief sets 0.04% per day. Half is 0.02%, which halves every accrual and breaks the requirement to apply the stated rate. |
| `INTEREST_NUMERATOR` | 4 | Same rate, stored as an integer ratio so the product is exact before rounding. |
| `INTEREST_DENOMINATOR` | 10,000 | 0.04% means 4 per 10,000. Denominator 5,000 would be 0.08%, double the stated rate, not half. |
| Accrual base | positive closing ledger balance | The brief says positive balances only. A zero or negative close accrues 0, not half the positive-day formula. |
| Capitalization day | Day 6 | The brief capitalizes as a single credit at end of Day 6. Capitalizing on Day 3 would leave three days of accruals unpaid and change the Day 6 interest base. |
| Capitalized AED total | 0.93 | Sum of restated rounded accruals 0.10 + 0.09 + 0.25 + 0.17 + 0.16 + 0.16. Half, 0.465, is not a 2-decimal AED amount and is not the sum the rule requires. |
| Capitalized BHD total | 0.008 | Day 5 and Day 6 each accrue 0.004 on BHD 10.000. Half is 0.004, which would drop one of the two positive days. |

Interest on the original, unrestated closes is a different number and is not the capitalized total. After E7, E9, and E10, the closing balances that earn interest are the restated ones. See AMBIGUITIES.md.

## Rounding

| Constant | Value | Why this value, and not half |
| --- | --- | --- |
| Rounding mode | half to even | The brief does not name a mode. Half to even is the usual tie rule for money and is deterministic. On this stream every AED product that needs rounding is not a tie: 0.186 to 0.19, 0.166 to 0.17, 0.156 to 0.16. Half away from zero gives the same figures here. The mode is still fixed so a future tie does not depend on chance. |
| Tie example in tests | 1/2 → 0, 3/2 → 2 | Half of the tie distance is not a rounding mode. The test locks the even neighbour. |

## E10 instalments

| Constant | Value | Why this value, and not half |
| --- | --- | --- |
| Credit | BHD 10.000 (10000 minor) | Given. Half is BHD 5.000, which is not the credit in E10. |
| Instalment count | 3 | E10 says three equal instalments. Two instalments would be a different posting plan. 10.000 / 3 is 3.333 minor-units remainder 1, not an exact third at 3 decimal places. |
| Posted shares | 3.334, 3.333, 3.333 | The leftover 0.001 is given to the earliest instalment so the three shares sum to 10.000. Three shares of 3.334 sum to 10.002 and over-credit the account by 0.002. Three shares of 3.333 sum to 9.999 and lose 0.001. Half of 3.334 is not an instalment of 10.000. |

## Stream amounts

These are inputs, not choices. They are listed so a reader can see they were not scaled.

| Event | Amount | Why not half |
| --- | --- | --- |
| E1 credit | AED 1,200.00 | Given. Half would be a different Day 1 close. |
| E2 debit | AED 950.00 | Given. |
| Auth-A hold | AED 200.00 | Given. Half, 100.00, would change Day 2 available from 50.00 to 150.00. |
| E4 credit | AED 400.00 | Given. |
| E5 settlement | AED 185.00 | Given. It is below the 200.00 hold, so the unused 15.00 is released rather than debited. |
| E6 attempted settlement | AED 180.00 | Given. Rejected, so the posted amount is 0.00, not 90.00. |
| E7 debit | AED 620.00 | Given. Half would not produce the Day 2 pre-fee balance of −370.00. |
| Auth-B hold | AED 90.00 | Given. The decline does not depend on half the hold: available is already negative before the hold. |
| E9 reversal | AED 620.00 credit | The opposite of E7, not half of it. A half reversal would leave 310.00 of the debit in place. |

## Authorization threshold

| Constant | Value | Why this value, and not half |
| --- | --- | --- |
| Approval floor | available balance ≥ 0 after the hold | The brief approves only if available balance remains at or above zero. A floor of half the hold, or a floor of −12.50, would approve holds the rule refuses. Equality with zero is approved: the rule says "at or above zero". |
