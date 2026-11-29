# Member C booking patient selection — 29 November 2026

Task: TASK-SCH-05; SRS SCH-01–06, partial AT06/AT15 support. Owner C; reviewer B, with F UI review pending. Branch: `codex/member-c-booking-selection`. Base: `311ef22795d75e7d4dfc83bcc27a04e2eac4cc61`. Tested by Codex for Member C on 29 November 2026 (Asia/Colombo). The associated PR's execution section records the final commit SHA and CI evidence; this record alone does not establish parent acceptance.

## Scope and dependencies

The first record-selection slice replaces patient UUID entry for new bookings. It reuses `GET /patients?q=...`, including the existing backend role and per-record search/read checks. No route, schema, authorization policy or OpenAPI endpoint is introduced. The selector retains only ID, display name and patient code from the permitted demographic response. It neither logs nor persists search queries or patient records in browser storage.

New bookings require an explicit result selection. Changing the query, starting another search or choosing a patient clears plan/stage references. Booking still submits IDs to the existing authoritative service, which rechecks patient/plan/stage links and clinical/resource eligibility. Existing reschedules keep their original patient/plan/stage references. Leaving reschedule mode starts with no selected patient.

Plan/current-stage lookup projections need B/A review; readable therapist labels need A/C coordination because staff accounts currently lack a display-name field. Those follow-ups remain open rather than granting reception full clinical-plan or staff-administration access. The unchanged plan/stage inputs and UUID therapist labels are known usability limitations. No full-stack scheduling or clinic acceptance is claimed.

## Figma reference and separate draft

Reference: [original booking card 6:356](https://www.figma.com/design/z0du8yEIF8zoZfemfhbIzo/?node-id=6-356). Used the Figma design-to-code, use and generate-design skills through the Figma plugin. New editable page: [Member C · Booking patient selection · Draft](https://www.figma.com/design/z0du8yEIF8zoZfemfhbIzo/?node-id=198-644).

Frames 198:645 / 198:681 / 198:713 / 198:745 show search results, selection, no matches and search failure. Each copies the original booking card and uses the existing Field/Button components, font families, variables and paper treatment. Screenshot inspection verified the results frame. The original page's 49 top-level IDs, names, positions and dimensions were identical before and after creation; new layers were made only on the separate draft page. Design review remains pending.

## Setup and reproduction

Synthetic records only. Windows, Node 22.23.2, npm 10.9.8, Next 16.3.8, installed Chrome 158.0.8127.37. Browser suite uses the production Next build with mocked API responses; these are interface checks, not proof against the live Go/PostgreSQL stack.

From `frontend/`, use the pinned toolchain and run:

```powershell
npm run lint
npm test
npm run typecheck
npm run build
$env:AYURFLOW_BROWSER_CHANNEL='chrome'
npm run test:browser
```

In this workspace the commands ran through `npm exec --offline --package=node@22.23.2 --package=npm@10.9.8 -- ...` using cached pinned packages. Other environments may use Playwright's installed Chromium by omitting the channel override.

## Expected and actual results

| Setup / steps | Expected | Actual local result |
| --- | --- | --- |
| At 1366×768 and 1024×768, search a synthetic Sinhala name, use Tab/Enter to choose the second of two same-name records distinguished by code, fill references and book | Correct second patient ID, plan/stage/resource IDs and Colombo-to-UTC instants are submitted once; selection clears after confirmed success; no horizontal overflow | Passed at both widths; screenshots in Playwright output |
| Search, fill references without selecting a result, submit | No POST; linked error and focus on patient search | Passed |
| Select a result after entering references; refill them, then edit the search | Plan/stage cleared and previous patient cannot remain selected | Passed |
| Hold the first search response, search/select a newer result, release the old response | Old results cannot replace the latest selection; booking uses latest ID | Passed |
| Return 401 from search | Shared session guard removes protected booking content and requires sign-in | Passed |
| Return 403 or 503, then retry successfully | Safe accessible error, no choices or POST on failure; successful retry restores choices | Passed |
| Empty/oversized UTF-8 input; no results; 25 results | Invalid input sends no request; no-match guidance; visible refinement guidance for the existing search cap | Passed |
| Open as therapist | No booking patient search UI or search requests | Passed |
| Select patient, refresh into failure, retry; conflict and ambiguous mutation outcomes | Selected patient and draft retained; read-only recovery never repeats the write | Existing seven recovery cases passed after adapting fixtures |
| Begin rescheduling from a populated new-booking draft, then discard | Existing patient immutable during reschedule; discard leaves no selected patient or clinical references | Passed |
| Run prior time-validation and keyboard checks | End-time errors, focus, Unicode and both viewport checks retained | Passed |

Final local checks: lint passed; 23/23 unit tests passed; type generation/TypeScript passed; production build passed; 63/63 browser tests passed (27 seconds). Ten browser cases were added (nine selector cases plus one reschedule regression); existing tests were adapted without removing their time-validation, focus or recovery assertions. The initial browser run was 61/62: its 401 test incorrectly expected an inline retry after expiry. The expectation was corrected to the observed required shared sign-in guard; no security behavior was weakened.

Screenshots are generated at `frontend/test-results/scheduling-patient-picker--aa442-esets-after-success-at-1366/booking-patient-1366.png` and `frontend/test-results/scheduling-patient-picker--1fff9-esets-after-success-at-1024/booking-patient-1024.png` (ignored local outputs; regenerated by the suite). The current frontend CI job records browser results in its log but does not upload these screenshots; its separate auth-browser job retains only redacted full-stack results. Local screenshots were visually inspected.

Local Go/PostgreSQL checks were not run: installed Go is 1.26.2 versus required 1.27.4 and no disposable database is configured. No backend code changed. Full repository CI and database/full-stack job results must be recorded in the associated PR before merge. Independent B/F review, full AT06/07/15 evidence and remaining lookup work are open.
