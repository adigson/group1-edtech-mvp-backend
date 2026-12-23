# LearnPulse Backend — DA v3_3 Assessment

**Reviewed: Dec 18, 2026**

## Assessment

The DA v3_3 file is a meaningful improvement for **controlled scenario testing**, but it is not ready to be treated as verified learner telemetry or as a completed backend-rule sign-off. It has not been imported; the Atlas collection currently contains the earlier v3_2 dataset. The importer is still hard-coded to v3_2.

## What improved in v3_3

- 114 unique synthetic learner rows across six tracks (19 per track); the expected tier-label totals remain 18 Critical, 24 Watch, and 72 Healthy.
- Adds a 14-day forum field, pacing benchmark/gap fields, synthetic age/consent test fields, sync-staleness flags, exam-window scenario fields, and weekly mentor-cap scenario fields.
- Cross-checks confirmed the 14-day forum values equal the current 7-day value plus the simulated preceding 7-day value for all 114 rows. Pacing gaps also match actual completion minus provisional expected completion for all rows.
- Twelve 100%-complete rows are marked excluded. Six learners enrolled fewer than seven days are flagged and excluded from the risk queue.
- The mentor-cap scenario labels 100 as within the top-20 cap, 2 beyond the cap, and 12 as excluded for completion.
- Scenario labels indicate exam-window tightening for all 114 learners on the stated simulation date.

## Important caveats and data issues to resolve

Every extension is explicitly labelled **synthetic test-fixture data**, not verified learner facts. The 14-day forum count includes a simulated preceding week; pacing benchmarks are labelled provisional and not product-approved. These fields enable schema and scenario tests, not a real-data backtest.

The fixture has internal policy conflicts that should be corrected or explicitly explained by DA before any UI/API consumes it:

- All 114 rows are marked `Stale (>72 hours)` as of Dec 18, yet 42 remain active in the risk queue. This conflicts with the agreed rule that sparse/stale telemetry must be treated as unknown, not penalized.
- Six `<7d` enrollment rows are queue-excluded, but their `risk_tier` field still says `Healthy`, rather than representing the risk result as unknown/insufficient data.
- 22 rows have a consent test status of HOLD or BLOCK; 10 of those remain active in the risk queue, and 7 are marked eligible for automated nudges. This must be reconciled before using consent-sensitive outputs.
- Exam-window tier labels are scenario outputs in the CSV; the backend currently has no configured exam windows and does not apply the CSV scenario fields.
- The weekly top-20 cap is represented in fixture labels; backend code does not enforce mentor capacity.

## Backend verification and next step

The last backend checks passed: Atlas connectivity, import of the previous v3_2 file, and 22/22 automated tests. These results do not validate v3_3 behavior.

Recommendation: To keep v3_3 out of the existing Atlas collection for now. We are asking DA to resolve the stale-sync and consent/queue/nudge contradictions and confirm the provisional pacing benchmark. Then we are to update the importer to accept an explicit file path, preserve correct numeric/date/boolean types, and load v3_3 into a separate scenario collection. Thereafter we are to add policy replay tests for all 114 rows before calling the agreed rules validated.

