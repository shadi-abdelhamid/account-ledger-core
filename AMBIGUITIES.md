# Ambiguities

The brief fixes the accounts, the stream, the fee amount, the interest rate, the precisions, append-only storage, and the authorization floor. It leaves the points below open. Each one changed a balance, a fee, or a rejection in this replay, so each one has a recorded choice.

## 1. What "closing ledger balance" means after a backdated entry

The fee rule defines the closing balance as all entries with `value_date` on or before that day. It does not say whether that sum is frozen at the day's close or recomputed when a later event carries an earlier value date.

E7 is booked on Day 5 with value date Day 2. At the Day 2 close the balance was AED 250.00. At the end of Day 5, the same value-dated sum is AED −370.00 before fees.

**Choice:** closing balance is the value-dated sum as currently known. A saved day-close snapshot is kept for the daily report, and the same query can be rerun later. Criterion 1 asks for exactly that later Day 2 figure, so a frozen-only balance would make the brief's own query impossible to state.

## 2. Whether a closed day can still attract an overdraft fee

If Day 2 closed positive, one reading is that Day 2 is finished and a later debit can only affect the day it arrives.

**Choice:** when a posting changes a closed day's value-dated balance, reassess every closed day, in day order, and book a fee for any day that is negative and has not already been charged. E7 therefore assesses fees for Day 2, Day 4, and Day 5. The Day 5 fee is assessed at the Day 5 close, because Day 5 is not closed when E7 arrives. Day 3 stays positive after the Day 2 fee (AED 5.00) and is not charged.

The alternative, one fee on the arrival day only, ignores the rule's "once per day" wording and the value-date definition of the close. That alternative is recorded as abandoned in REJECTED.md.

## 3. What "day assessed" means for the fee's value date

The brief says the fee is booked with value date equal to the day assessed. After a backdated debit, the engine may notice the overdraft on a later processing day than the day whose close is negative.

**Choice:** the day assessed is the value day whose closing balance is negative. The Day 2 fee has value date Day 2, even though it is booked on Day 5. That fee then sits inside the Day 3, Day 4, and Day 5 closes. If every late fee took value date Day 5, Day 2 would stay at −370.00 after the fee, and Day 4 could be judged without the earlier fee.

## 4. Order of fee assessment and later events on the same day

E7 and E8 are both Day 5. The Day 5 fee itself is an end-of-day charge. The fees for already closed days are different: those days have already ended.

**Choice:** reassess closed days as soon as the backdated posting lands, before the next event. E8 therefore sees the Day 2 and Day 4 fees. Auth-B is declined either way, because E7 alone already makes the ledger negative, but the available balance printed for the decline includes those two fees: AED −205.00 before the Day 5 close.

## 5. Fee cascade

A Day 2 fee of AED 25.00 changes Day 3's closing balance. Day 3 changes Day 4.

**Choice:** assess in chronological order and let each fee affect later days. Without that order, Day 3 after E7 would be AED 30.00 instead of AED 5.00. Day 3 stays non-negative either way on this stream. The order still matters for the printed closes and for interest.

## 6. Whether a reversal refunds fees

E9 reverses E7. The brief says the ledger is append-only and does not say that a reversal unwinds fees assessed because of the reversed debit.

**Choice:** a reversal posts the opposite of the original event's own postings only. The three fees stay. After E9, ACC-001 is AED 390.00 before interest, not the pre-E7 AED 465.00. The deliberate failing test asserts the opposite and fails for this reason.

## 7. Whether a declined authorization is re-checked after funds return

Auth-B is declined on Day 5. E9 on Day 6 restores the principal.

**Choice:** the decision is final. The engine does not reopen Auth-B, and no hold appears when the balance recovers. A settlement against Auth-B would be rejected because the authorization is not approved.

## 8. Settlement without a matching authorization

The authorization rule is explicit. The brief does not spell out settlement, but E6 settles Auth-Z, and Auth-Z never appears.

**Choice:** a settlement must name an approved authorization on the same account. An unknown id is rejected, nothing is appended to the journal for that event, and the balance does not change. A declined or already settled id is also rejected.

## 9. Partial settlement and the unused hold

Auth-A holds AED 200.00 and settles for AED 185.00. The brief does not say whether the settlement must equal the hold, or whether the unused amount stays held.

**Choice:** a settlement may be less than or equal to the hold. The debit is the settlement amount, and the entire hold is released. Available balance after E5 is AED 465.00, with nothing held. A settlement above the hold is rejected.

## 10. Whether a debit may overdraw the account

The authorization rule blocks a hold that would push available balance below zero. E2, E5, and E7 are debits, and E7 overdraws the account.

**Choice:** posted debits are accepted even when the ledger goes negative. The overdraft fee is the consequence. Applying the authorization floor to ordinary debits would reject E7 and erase the fee scenario.

## 11. Which balance an authorization sees

Available balance is defined as ledger balance minus active holds. Ledger balance could mean the current booked total or the value-dated close of the processing day.

**Choice:** authorizations use the current booked ledger, every posting already appended, minus holds that are still approved. On this stream no accepted posting has a value date after the processing day, so the two totals match at the moment of each authorization. The current booked total is the one that can refuse a hold immediately after a backdated debit.

## 12. E10's place in the stream

E10 is labelled Day 5 and value date Day 5, but the brief says to replay the stream in the listed order, and E10 is listed after E9, which is Day 6.

**Choice:** replay order wins over the Day 5 label. Day 5 closes with ACC-002 at BHD 0.000. E10 is a late arrival processed on Day 6, with booked day recorded as Day 6 in the journal's processing day and value date Day 5. Day 5's saved close stays zero. The restated Day 5 close is BHD 10.000, and Day 5 interest is restated from 0.000 to 0.004.

Reordering E10 before the Day 5 close would contradict "replayed in this order".

## 13. How three equal BHD instalments can sum to 10.000

10.000 divided by 3 is 3.333... at infinite precision. BHD stores 3 decimal places. The brief also says amounts are rounded to their own precision. It does not say which instalment absorbs the leftover fils.

**Choice:** floor each share and give the remaining minor units to the earliest instalments: 3.334, then 3.333, then 3.333. The sum is exactly 10.000. All three being 3.334 is refused in REJECTED.md.

## 14. Interest after a restated close

The brief says daily interest is charged on the closing ledger balance, and that rounded daily accruals must sum to the capitalized total. It does not say whether an accrual booked at the original close is final when a later value-dated entry changes that close.

**Choice:** interest follows the same value-dated close as the fee rule. When a closed day's balance changes, append a new accrual record for that day. The previous record stays in the journal. Capitalization uses the latest amount for each day. On ACC-001 the restated accruals are 0.10, 0.09, 0.25, 0.17, 0.16, 0.16. Day 5's original close was negative, so its first accrual was 0.00; after E9 the restated Day 5 balance is positive and the accrual becomes 0.16.

Leaving the original accruals in place would capitalize interest on balances the ledger no longer reports.

## 15. Rounding mode

The brief requires rounding to the currency precision and an exact sum of rounded accruals. It does not name half-up, half-even, or truncation.

**Choice:** half to even, implemented on integers. Truncation would understate 0.186 as 0.18 and is not used. On this stream half-up and half-even produce the same accruals, because no daily product lands exactly on a half minor unit.

## 16. Interest base includes fees, and excludes uncapitalized interest

A fee is a ledger posting. An accrual is not, until capitalization.

**Choice:** the interest base is the closing ledger balance after that day's fee. Accrued interest does not earn interest during the window. The Day 6 accrual uses the Day 6 close before the capitalization credit. Capitalization is value-dated Day 6 and is posted after that accrual is recorded.

## 17. Negative or zero interest

**Choice:** a closing balance that is zero or negative accrues nothing. The engine does not accrue negative interest on an overdraft.

## 18. BHD overdraft

ACC-002 never goes negative on this stream. The rule still needs a currency scope, because a later BHD debit could.

**Choice:** overdraft fees apply only to AED accounts. A BHD overdraft would be visible as a negative balance and would accrue no interest, and it would not invent a BHD fee.

## 19. Declines and the error list

The brief asks the report to print authorization states and errors. A declined authorization is a normal decision, and it is also a refusal of the requested hold.

**Choice:** record the decision as `DECLINED` and also list it under errors, with the available balance at decision time. E6 is an error because the event is rejected outright. E8 is accepted as a decision record and still appears as an error line so the refusal is not only visible in the state column.

## 20. Reversal value date

E9 says it reverses E7 and gives value date Day 2, which is also E7's value date.

**Choice:** compensating postings use the reversal event's value date. If a future reversal omitted a value date, the engine would have nothing to post against; this stream supplies Day 2. The reversal does not copy E7's booked day.

## 21. Report timing versus restated history

The brief asks for a per-day print of closing balance, fees, authorization states, and errors. After backdating, "the" Day 2 balance is not a single number.

**Choice:** each day's block prints the close as known when that day closed, including fees booked that processing day. Day 5 therefore shows the three fees and ACC-001 at AED −230.00. A restated table after Day 6 prints the value-dated closes after E9 and E10. Both views are required to read this stream; either one alone hides either the original close or the backdated correction.

## 22. Holds and the printed closing balance

**Choice:** the closing ledger balance does not subtract holds. Day 2 closes at AED 250.00 with AED 200.00 held and AED 50.00 available. The report prints all three so the authorization rule can be checked against the same day.

## 23. Duplicate or second settlement

The stream does not settle Auth-A twice. The engine still needs a rule.

**Choice:** only an `APPROVED` authorization can settle, and only once. A second settlement finds `SETTLED` and is rejected with no debit.

## 24. Opening balance and value day

**Choice:** the opening balance is included in every closing balance and has no separate value day. Both openings are zero, so this choice does not change the printed figures. It would matter if an account opened with a non-zero balance.
