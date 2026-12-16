# Independent website check · 16 December 2026

Reviewed live production `8fc15d5ef5665bee19852158f16951d8388f4027` (`dpl_DEdJENFchKYM5ztsrJ7keVVqcLdQ`) through fresh browser tabs. This was a separate read-only review, not the implementation agent's self-check.

## Finding W1 · Medium · Impossible departure dates accepted in deep links

- Reproduce: open https://mint-revenue-lab.vercel.app/?view=seats&from=2026-11-31&to=2026-12-04 .
- Expected: reject the nonexistent calendar date and offer reset, without calculating a cohort.
- Actual: the start-date control is blank, but the active summary says “Dec 1, 2026 – Dec 4, 2026”; nine departures and a seat map render. The URL still contains November 31.
- Source diagnosis: `public/analytics.mjs` `checkContext` checks the YYYY-MM-DD pattern and ordering, without verifying a date round-trips to the same calendar value. The formatting function normalizes November 31 into December 1.
- Suggested correction: validate real calendar dates for from/to/asof before cohort calculation. Include invalid day/month and leap-year boundary regression cases. Preserve normal valid empty cohorts.

No other blocking functional defect was observed in the exercised flows. This does not mean every possible function, private integration or input was tested.

## Observed working checks

- Initial loading state progressed to Supabase connected.
- Overview: $777,930 booked revenue; 48.83% utilization (375/768); 393 remaining; pickup 126 versus 58. Frozen 10 November 2026 cutoff is distinguished from the current fetch time.
- All eight main views opened: overview, booking pace, fare/channel mix, departure detail, seat map, descriptive data, semantic model, workflow. Each had a plain-language introductory section and synthetic-data explanation.
- Reset returned to the default overview. Browser Back returned from departure detail to the previous seat-map selection.
- Booking pace rendered the all-channel cumulative trend and dates. Fare/channel mix initially reconciled the total, then Direct changed to $492,090 / 244 bookings / $2,016.76 average / pickup 83.
- Changing the seat-map route from JFK-LAX to BOS-LHR while ML-001 was selected did not silently show the wrong flight. It requested a valid departure; selecting ML-041 showed its cabin. The booking-records button opened ML-041 detail.
- ML-001 had 16 seat buttons and 10 booked / six available. Keyboard Enter on available seat 1A opened a clear status/history/outlook region.
- At base demand, available-seat outcome was 45.8% full ticket / 50.0% upgrade / 4.2% empty. Changing demand to High updated it to 48.8% / 50.0% / 1.3% (rounding explains the latter total). The equal-allocation assumption and absence of seat-preference prediction are explicit.
- Historical cutoff 20 October made seat 1D available and hid its later booking and fare; outlook was explicitly unavailable. At 10 November, booked seat 1D showed BK-1-1, 31 October, $1,730, Travel partner.
- At a 390×844 viewport, the document did not overflow horizontally (document width 375 vs viewport 390). Clicking a booked seat produced the correct inspector; selected seat retained keyboard focus. The temporary viewport override was reset.
- January 2027 departure dates produced a helpful no-records state, with no seat map or misleading KPI zeros. Invalid route deep link produced an explicit model-stopped error and reset action.
- About the data showed 48 departures, 375 bookings, 768 seats, 2,304 snapshots; booking coverage Sep 18–Nov 9 and frozen Nov 10 cutoff. It explicitly distinguishes browser-generated seat labels from Supabase source columns, real schedules and observed upgrade sales.
- Dataset download produced `mint-lab-synthetic-dataset.json` through the actual download control.
- Data/model view displayed source balances, KPI units, denominators and cutoff rules. Workflow view clearly separates completeness from policy approval, preview from save, and shared owner access from individual identity.
- Both `/evidence/session-06/index.html` and `/evidence/session-06/bonus.html` loaded. Their reciprocal follow-up links and the bonus JSON link worked. Core evidence is explicitly dated Dec 15; bonus evidence Dec 16. The scorecard retains amber cells and explicitly distinguishes fixture replay from persistent Supabase proof. Main-site text inspected did not claim real JetBlue data, real seat assignments, calibrated airline forecasts or production approval.

## Limits

No secrets, private records, authenticated model calls, price saves, database writes, emails, tasks or issue creation were performed. Protected integration success and actual third-party outage behavior were not independently rerun. Provider credential health, every external GitHub/PageSpeed link and all potential inputs were not exhaustively checked. This review used DOM/accessibility output and interaction checks; it is not a full contrast, screen-reader or performance certification. No new Lighthouse measurement or broader load test was run. Existing actor, persistent replay and loading-performance gaps remain as disclosed by the dated scorecard.

## W1 correction retest · 16 December 2026

Correction commit: `593549b67b07d75aaa950777a4e1ce69515c4b5c`; deployment reported READY by the implementation agent: `dpl_5Dm1ojAfZDangJTXUBqqV6z5Fm76`.

The independent checker inspected the updated calendar-roundtrip validator and independently executed these cases against the updated analytics module and frozen source fixture:

| Case | Observed |
| --- | --- |
| Original `from=2026-11-31&to=2026-12-04` | Rejected: choose valid calendar departure dates |
| `from=2026-02-01&to=2026-02-29` | Rejected: choose valid calendar departure dates |
| `asof=2026-10-32` | Rejected: choose a valid calendar as-of date |
| Valid `from=2026-11-30&to=2026-12-04` | Accepted, 12 departures, $143,640 revenue |
| Default/reset context | Accepted, 48 departures, $777,930 revenue |

**Final status: W1 corrected and independently verified at the analytics-logic boundary.** The original finding above is preserved. A live browser UI retest was blocked in the resumed checker thread: browser 2 was unavailable, the browser inventory was empty, and fresh IAB creation was unavailable. Consequently this checker does not claim to have independently observed the deployed error screen or clicked Reset after this particular correction. Those final live UI checks should be recorded separately by the implementation agent. No viewport change was attempted during this retest.
