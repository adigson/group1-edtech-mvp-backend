# LearnPulse Backend Coordination Update

**Date:** 14 December 2026  
**Audience:** Product, Data Analytics, Privacy, Design, Frontend, and Backend leads  
**Submission deadline:** 24 December 2026

## Current backend position

The Express API foundation, MongoDB startup configuration, initial models, and automated tests are in place. The latest backend changes add a provisional risk-tier evaluator, pseudonymous learner IDs for activity records, and a deny-by-default minor-consent check for risk scoring.

The risk and privacy documents shared with the team are drafts. The risk document's sign-off table is not completed, so the proposed rules below must not be presented as final or validated. The new logic is marked provisional and has not been connected to product routes.

## Implemented in this update

- Risk tiers follow the proposed rules: Critical for two or more signals; Watch for exactly one signal or 3–4 weekly logins with completion below 30%; Healthy otherwise.
- The proposed exam-season adjustment moves Healthy to Watch and Watch to Critical; Critical remains Critical.
- Missing, invalid, or incomplete signals result in `unknown`.
- Risk evaluation returns `unknown` when age status is unknown, or when an under-18 learner lacks verified guardian consent specifically for risk scoring.
- Risk activity now uses a pseudonymous `learnerId`; the risk record stores only an under-18 flag, not exact age or guardian contact details.
- Guardian consent verification timestamp, notice version, scoring/nudge scope flags, and withdrawal timestamp are represented on the restricted user record.
- Automated tests cover the provisional rules, consent gate, unknown signal handling, and pseudonymous activity defaults.
- Provisional learner/mentor workflow transitions and risk thresholds are now isolated in configuration, with a configurable exam-window override list.
- A daily 07:00 risk-recalculation scheduler scaffold is configurable and disabled by default; its UTC timezone is a placeholder pending Product confirmation.

## Not yet complete or verified

- MongoDB round-trip verification remains blocked by authentication error code `8000`. No persistent application flow has been verified.
- Authentication, role-protected routes, learner activity APIs, mentor queue, and frontend integration are not implemented.
- The risk evaluator is not yet called by an API route. No learner-facing or mentor-facing risk endpoint exists.
- The scheduler is not connected to a recalculation handler or persistence flow. The top-20 weekly mentor list and consent-aware email/in-app nudges are not implemented.
- Legal basis, consent wording and verification method, jurisdiction, retention, DPIA, and cross-border transfer decisions need the responsible leads' approval.
- Since activity records changed from a direct user reference to a pseudonymous ID, confirm whether any existing records need a migration before using a connected database.

## Proposed rules — pending sign-off

The draft risk pack defines three signals: no more than two logins per week, zero forum posts, and completion below 15%. Two or more signals produce Critical; one signal produces Watch, with the additional Watch band of 3–4 logins per week and completion below 30%. The exam-season one-tier increase is expressly provisional in the document. The document also proposes a weekly top-20 mentor priority list.

These are implementation inputs for review, not approved production policy. Data Analytics should confirm signal definitions and measurement windows; Product should approve the thresholds and exam calendar; mentors should confirm the weekly caseload is workable.

## Decisions and owners requested

1. **Product / Programme lead:** confirm the MVP learner and mentor workflows, final risk-rule sign-off, exam calendar owner, and whether the proposed 07:00 batch uses local time or a specified timezone.
2. **Data Analytics:** confirm that login frequency is measured per week, the observation window for forum posts and completion, missing-data behavior, and the backtest plan.
3. **Privacy / Legal:** confirm the responsible entity and applicable jurisdictions; approve lawful bases, separate scoring/nudge consent wording, guardian verification method, withdrawal handling, retention, DPIA, and launch gate.
4. **Design / Frontend:** confirm the minimum API fields and where learner, mentor, and admin experiences consume them. Risk tiers must not appear in learner-facing responses.
5. **Project / Backend leads:** confirm MongoDB Atlas versus any migration decision, hosting owner, secure access route, and who will verify staging. Keep credentials out of chat and source control.

## Suggested WhatsApp group message

> Good day team. Backend has started on the agreed foundations: the proposed risk tiers are implemented as provisional logic, activity records use a pseudonymous learner ID, and risk scoring is blocked for under-18 learners until verified guardian scoring consent is present. The backend tests pass, but MongoDB persistence is still blocked by authentication code 8000; API routes, authorization, daily processing, and nudges are not yet complete.  
>
> To keep us aligned before the Dec 18 feature gate, could Product/Data Analytics confirm the risk-rule sign-off, measurement windows, and exam calendar; Privacy confirm the consent/legal-basis and retention decisions; and Frontend/Design confirm the minimum API contract? Please reply with the decision, owner, and due date. The linked requirements are still drafts, so we will keep thresholds provisional until approval. Please do not share database credentials or `.env` files in this group.

## Suggested direct lead messages

**Product / Programme:** “Could you confirm the risk-tier sign-off, MVP mentor/learner workflows, exam-calendar owner, and timezone for the proposed 07:00 batch? The current decision pack is marked draft and its sign-off table is blank.”

**Data Analytics:** “Please confirm the weekly login unit, the measurement windows for forum posts and completion, and missing-data behavior. Could you also share the planned Sprint 2 backtest acceptance criteria?”

**Privacy / Legal:** “Backend has a safe default that excludes under-18 learners from risk scoring until guardian scoring consent is verified. Please confirm the approved notice/version, verification method, separate nudge consent, withdrawal process, lawful basis, retention, DPIA, and jurisdiction decisions before launch.”

**Frontend / Design:** “Please share the minimum learner and mentor API fields, error/response conventions, and the screens that consume risk tiers. Backend will keep risk-tier data out of learner-facing responses.”

**Project / Backend leads:** “Please confirm the database and hosting direction, who owns provisioning, and the secure path for backend access. The current Atlas check still fails with code 8000; no credentials should be sent in chat.”

## Immediate sequence

1. Obtain named owners and decisions above; keep draft policy labels visible.
2. Resolve database-user authentication securely and verify a non-production insert/read/delete round trip.
3. Agree the route contract and implement authentication/authorization before exposing learner data.
4. Connect the risk evaluator only to authorized mentor/admin flows; implement daily processing and nudges only after timezone, consent, and opt-out rules are confirmed.
5. Complete route/integration tests, staging verification, and the final handover documentation before submission.
