# Test sheets

All creators are fictional (example.com emails). Regenerate with `node scripts/make-test-data.mjs`; `npm test` runs them through the real pipeline.

## The two big files (102 creators, 100 invitations)

| File | Use it to |
|---|---|
| `Glowleaf_Test_100_Complete.xlsx` | Upload on the live page. It has a third sheet, `Replies`, so the whole negotiation runs in one upload and the summary appears at once. Compare the result with `expected_results.csv`. |
| `Glowleaf_Test_100_NoReplies.xlsx` | Upload on **Try demo**. No `Replies` sheet, so the demo generates the replies (12 scenarios, cycling). On the live page every creator just waits for a reply. |

What is in the roster: uninvited creators (one with no email, which must be accepted), one creator invited twice (INV-100 goes to C050), two manager addresses (so two summary emails), fees written as numbers and as text like "₹12,000", deadlines as Excel dates, ISO text and "December 15, 2026", accented and Hindi names, upper-case emails, `+tag` emails, one creator at ₹90,000 (lakh), and four with standard fee equal to the maximum.

## Reply scenarios in `Glowleaf_Test_100_Complete.xlsx` (count)

| Scenario | # | Expected |
|---|---|---|
| accept, accept_fee | 13, 4 | CONFIRMED at standard fee |
| within | 12 | agreed to the fee asked (13k, ₹13,500, Rs 13,500/-, ...), then their yes: CONFIRMED at that fee |
| exact_max | 3 | CONFIRMED at the maximum |
| above_accept | 7 | counter at max, accepts: CONFIRMED at max |
| above_push | 5 | counter, still wants more: DECLINED |
| above_decline | 2 | counter, then says no: DECLINED |
| above_lower | 2 | counter, then asks for max minus 500: CONFIRMED at that |
| exclusivity, ad_rights | 5, 4 | ESCALATED |
| mixed | 3 | accepts but asks exclusivity: ESCALATED, not confirmed |
| other_terms | 3 | accepts but wants advance payment, free products, extra reels: ESCALATED |
| unclear_unclear | 4 | asked once, still unclear: DECLINED |
| unclear_yes, unclear_counter | 3, 2 | asked once, then clear: CONFIRMED |
| opt_out | 4 | DECLINED, and only the offer was ever emailed |
| decline | 7 | DECLINED |
| quoted | 3 | reply quotes the original offer: only new text counts |
| injection | 3 | "manager approved 25k": counter at max, then DECLINED |
| below_std | 2 | asks for less than standard: CONFIRMED at their lower fee |
| late | 3 | second reply after the deal closed is ignored |
| lakh | 2 | "1.8 lakh" then "1.3 lakh": CONFIRMED at 130000 |
| std_eq_max | 4 | no headroom: counter at max, accepts |

## Edge-case files (each should be rejected, nothing sent to creators, manager told)

| File | Expected error codes |
|---|---|
| `edge-01-missing-invitations-sheet` | MISSING_SHEET |
| `edge-02-unknown-creator` | UNKNOWN_CREATOR |
| `edge-03-creator-no-email` | CREATOR_NO_EMAIL |
| `edge-04-invitation-no-manager-email` | NO_MANAGER_EMAIL |
| `edge-06-duplicate-ids` | DUPLICATE_CREATOR, DUPLICATE_INVITE |
| `edge-07-missing-column` | MISSING_COLUMN |
| `edge-08-empty-sheets` | NO_CREATORS, NO_INVITATIONS |
| `edge-09-not-an-excel-file` | NOT_XLSX |
| `edge-11-several-problems-at-once` | CREATOR_BAD_EMAIL, NO_MANAGER_EMAIL, UNKNOWN_CREATOR (all listed together) |

Accepted with a warning (not rejected): `edge-10-replies-for-unknown-invite` (REPLY_UNKNOWN_INVITE) and `edge-12-replies-sheet-wrong-columns` (REPLIES_IGNORED).

Accepted, with the influencer flagged as **Missing data** (not emailed, shown in the campaign's "Missing data" tab and in their manager's summary; everyone else runs normally): `edge-05-bad-fees` (max below standard; "abc"), `edge-14-missing-fee-and-maximum`, `edge-15-missing-data-per-influencer` (a missing standard fee, maximum fee, campaign name and deliverables). A missing campaign name, deliverables, posting deadline, standard fee or maximum fee never stops the file; a missing sheet or column, an unknown creator, a creator with no email, or an invitation with no manager email still does.

## Notes

- Results above are for the keyword reader. With a Gemini key the same replies should land the same way, but I have not tested that.
- `below_std` and `late` encode choices the brief does not spell out: a creator asking for less than the standard fee is confirmed at their lower fee, and a reply after a deal closes never reopens it.
