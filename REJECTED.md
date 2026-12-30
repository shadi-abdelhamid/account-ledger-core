# Rejected criteria and abandoned approaches

The brief says some acceptance criteria are wrong. Each criterion is listed below. A criterion is refused when the replay, or the arithmetic the brief itself requires, contradicts it.

## Criterion 1 — accepted

> The Day 2 closing ledger balance, evaluated at end of Day 5 and before any fee is assessed, is AED −370.00.

Accepted. At the end of Day 5, E7 has been booked with value date Day 2, and E9 has not. Entries with value date on or before Day 2 are E1 +1200.00, E2 −950.00, and E7 −620.00. The sum is −370.00. Fees are excluded by the criterion's own "before any fee" clause. Holds do not enter the ledger balance. The replay prints this figure on the last line of the report.

## Criterion 2 — refused

> E7 causes exactly one overdraft fee to be assessed, on Day 2.

Refused. After E7, and before fees, the value-dated closes are:

- Day 2: 250.00 − 620.00 = −370.00
- Day 3: −370.00 + 400.00 = 30.00
- Day 4: 30.00 − 185.00 = −155.00
- Day 5: −155.00

The fee rule charges each day whose closing balance is negative, at most once. Day 2, Day 4, and Day 5 are negative. Day 3 is not. The engine books three fees of AED 25.00, with value dates Day 2, Day 4, and Day 5, all booked on Day 5. After those fees the Day 5 close is AED −230.00.

"Exactly one" is false, and "on Day 2" names only the first of the three days. A forward-only reading that never reopens a closed day would assess one fee, but on Day 5, when E7 is present in that day's close, not on Day 2. That reading still does not satisfy the criterion as written. It was considered and abandoned; see below.

## Criterion 3 — accepted

> The Day 4 settlement of Auth-A must be accepted.

Accepted. Auth-A was approved on Day 2. E5 settles it for AED 185.00, which is positive and not above the AED 200.00 hold. The engine appends the debit, releases the hold, and marks Auth-A `SETTLED`. Day 4 closes at AED 465.00.

## Criterion 4 — accepted

> Any settlement referencing an authorization ID not present in the ledger must be rejected and the funds must not leave the account.

Accepted. E6 names Auth-Z. No authorization event created Auth-Z. The engine records a rejection, appends no posting, and the Day 4 balance stays AED 465.00 after the accepted Auth-A settlement. A settlement is treated as the capture of a hold. With no hold, there is nothing to capture.

## Criterion 5 — accepted

> If Auth-B is approved, its hold reduces available balance but not ledger balance.

Accepted as the hold rule. An approved hold is subtracted in the available-balance check and is not a ledger posting. The same rule is visible on Auth-A: after E3 the ledger is AED 250.00, the hold is AED 200.00, and available is AED 50.00.

On this stream Auth-B is not approved. After E7 and the Day 2 and Day 4 fees, available balance is AED −205.00, so the AED 90.00 hold is declined and no hold is placed. The conditional is still the correct description of what approval would have done. The criterion does not claim that Auth-B is approved.

## Criterion 6 — refused

> After E9, all balances and fees return to their pre-E7 values.

Refused. Before E7, at the Day 4 close, ACC-001 is AED 465.00 and no fee has been assessed. E9 appends a credit of AED 620.00 with value date Day 2, which cancels E7's debit. The three fee postings are separate journal entries. The ledger is append-only, and a reversal of E7 does not name those fees. They remain.

After Day 6 close and before interest, ACC-001 is AED 390.00, which is 465.00 − 75.00. Fee days remain 2, 4, and 5. Restated Day 2 is AED 225.00, not the pre-E7 Day 2 close of AED 250.00, because the Day 2 fee stays value-dated on Day 2.

The principal returns. The fees and the balances do not return to their pre-E7 values.

## Criterion 7 — refused

> The three BHD instalments in E10 must each be BHD 3.334.

Refused. 3.334 × 3 = 10.002, which is BHD 0.002 more than the E10 credit of 10.000. BHD is stored to 3 decimal places, so the extra 0.002 cannot be hidden in a fourth decimal. The credit must be conserved. The engine posts 3.334, 3.333, and 3.333, which sum to 10.000. The first instalment carries the leftover 0.001 because 10000 minor units divided by 3 leaves a remainder of 1.

## Criterion 8 — refused

> If the rounded daily interest accruals do not sum to the capitalized total, the remainder is discarded.

Refused. The brief's own interest rule says the rounded daily accruals must sum exactly to the capitalized total. Discarding a remainder would make those two figures differ whenever rounding left a gap. This engine sets the capitalized credit equal to the sum of the six rounded daily accruals. On this stream that sum is AED 0.93 and BHD 0.008. No remainder is dropped, and none is created, because capitalization is defined as that sum.

## Approaches abandoned mid-build

### Forward-only closes

The first sketch closed each day once and never reassessed it. E7 would then produce a single fee at the Day 5 close, because Day 5's balance including E7 is negative, and Days 2 through 4 would keep the fees they received at their original closes: none. That sketch was dropped because the fee rule defines the close by value date, and because criterion 1 itself evaluates Day 2 at the end of Day 5. A model that can restate Day 2's balance and still refuse to restate Day 2's fee condition treats the same sum as both current and frozen. The forward-only sketch is the reason criterion 2 looked tempting: it produces one fee. The fee lands on Day 5, so the criterion is still wrong, and Days 2 and 4 stay negative with no fee.

### Reordering E10 onto Day 5

E10 is labelled Day 5. Processing it before the Day 5 close would make ACC-002's Day 5 close BHD 10.000 on the first print. That reorder contradicts the instruction to replay the stream in the listed order, where E10 follows E9. The late-arrival path was kept. The Day 5 snapshot stays at 0.000, and the restated table shows 10.000.

### Equal instalments of 3.334

Posting three credits of 3.334 matches criterion 7 and does not match E10's amount. The split that conserves 10.000 replaced it before the replay was treated as correct.

### Mutating or deleting E7 on reversal

Removing E7, or rewriting its amount to zero, would make the Day 2 history look as if the debit never happened. The brief forbids mutating or deleting an event record. Reversal appends the opposite posting and leaves E7 in the journal.

### Refunding fees inside E9

Making E9 also credit the three fees would satisfy criterion 6 and would hide the append-only cost of a fee that was correctly assessed on the balance known at assessment time. The reversal posts only the opposite of E7. The failing test documents the consequence.

### Discarding the interest remainder

An early capitalization note considered rounding the exact unrounded sum once, or dropping any difference between that figure and the sum of daily roundings. Both conflict with the rule that the rounded daily accruals are the capitalized total. Capitalization now adds those six rounded amounts and asserts that the credit equals the sum.

### Charging ACC-002 an overdraft fee

The fee is specified as AED 25.00. Applying it to a BHD account, even if that account went negative, would post an AED amount onto a BHD ledger or invent a BHD fee. ACC-002 is outside the fee schedule.

### Floating-point money

A float prototype was unnecessary once the instalment split and the exact-sum rule were written down. Minor units replaced it before the engine was filled in. The abandoned part is the idea, not a committed float implementation: the repository starts from integer minor units.

### NestJS

The rewrite was offered as NestJS or Effect. NestJS was not used. A NestJS application is built around modules, providers, and usually an HTTP adapter. This ledger has no web layer, no controllers, and no request cycle. Adding NestJS would have introduced a server framework around an in-memory replay. Effect was used instead: the replay is an `Effect`, ledger counters live in a `Ref`, and the journal stays a plain append-only list.

### Keeping the Python core

The first implementation was Python 3, standard library only. That choice was replaced when the implementation language was reopened. The Python sources were removed so the runnable core is the Effect program. The earlier commits remain in the history.
