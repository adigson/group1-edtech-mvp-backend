# LearnPulse Backend Team Progress Report

**Group 1 Capstone Project — BeTechified September 2026 Cohort**  
**Reporting date:** 10 December 2026  
**Final submission deadline:** 24 December 2026  
**Team:** Two backend members

## Executive summary

The backend team has established the initial Node.js/Express API foundation and made an initial implementation of learner engagement and risk classification. The repository has a version-controlled starter, a versioned health endpoint, initial MongoDB data models, and automated tests for the risk-classification behavior.

The project is **still at the foundation/prototype stage**. Database connection startup has now been added, but a successful cloud connection and persisted application flows have not been verified. Authentication, course and learner-facing API routes, deployment, and submission documentation remain outstanding. These are the priority deliverables for the remaining two weeks. The main dependencies are agreement on the MVP user journeys and API requirements, approved risk thresholds and activity signals, and access to a deployment platform and its configuration.

## Achievements to date

| Area | Achieved | Current status |
|---|---|---|
| Project foundation | Node.js and Express backend starter with `start`, `dev`, and `test` scripts and required packages recorded in the package manifest. | Implemented |
| API structure | A versioned health route at `GET /api/v1/health`, CORS and JSON middleware, and a shared JSON response helper. | Basic foundation |
| Database startup | Server startup now requires `MONGO_URI` and waits for Mongoose to connect before listening; configuration errors prevent the API from starting. | Implemented; successful cloud connection and persisted operations not yet verified |
| User data model | A Mongoose `User` model with name, email, password-hash field, learner/mentor/admin roles, cohort/track, and active status. | Schema only; no registration, login, or authorization routes |
| Learner activity model | A Mongoose `LearnerActivity` model for learner, course/module reference, completion, login and forum signals, last activity, engagement status, and a risk-score field. Missing signals are allowed to remain unknown. | Schema only; no database persistence flow or API routes |
| Initial risk logic | A service classifies incomplete/invalid signals as `unknown`, flags specified low-engagement cases as `at-risk`, and avoids declaring a learner “dropped” based only on activity. | Initial rules; thresholds remain provisional |
| Automated checks | Seven Node.js tests cover the HTTP health response, required MongoDB configuration, missing/invalid engagement signals, risk cases, active classification, and default activity-model values. | Passing locally on 10 December 2026 |
| Repository history | The work is tracked in Git. The current branch is `feat/learner-risk-safety`; the latest commit is `362a8f0` (“Add safe learner risk classification”). | Current branch; merge/release status should be agreed by the team |

The test command `npm test` completed successfully: **7 tests passed, 0 failed**. These include an HTTP integration test for the health route, but do not establish that the cloud database, product API routes, or a deployed service work end to end.

## Remaining work and why it matters

| Priority | Work remaining | Why it is needed |
|---|---|---|
| **P0 — agree scope** | Confirm the MVP user roles, design journeys, course/content needs, mentor/admin dashboard actions, and the minimum fields required for learner activity. | Prevents building endpoints or data structures that do not match the product and frontend. |
| **P0 — confirm risk rules** | Ask the Data Analytics/product owners to approve the activity collection window, thresholds, missing-data behavior, and whether a numeric risk score is required. | The current classifier is explicitly provisional; unapproved thresholds could mislead mentors or learners. |
| **P0 — database connection and persistence** | Configure and verify a successful connection to the approved cloud database, then implement and test persisted reads and writes through the agreed routes. Startup connection handling is in place, but the cloud connection and persistence flows remain unverified. | A connection bootstrap does not itself persist application data; models need tested application flows and a verified database. |
| **P0 — authentication and authorization** | Implement registration/login, safe password hashing and verification, token/session handling, and role-based access for learner, mentor, and admin actions. | The user schema is not an authentication system; protected access is needed before exposing personal learner data. |
| **P0 — core API routes** | Implement and validate the agreed routes for authentication, course/content retrieval, learner activity/progress, and authorized risk/insight views. | These are the core backend capabilities identified in the project brief and needed by the client application. |
| **P1 — integration and error handling** | Add route-level tests for success, validation failures, unauthenticated access, role restrictions, and database errors; align response and pagination conventions with the frontend. | Current tests do not exercise API contracts or confirm secure, predictable behavior across components. |
| **P1 — cloud deployment** | Select/confirm the hosting platform, configure environment variables and secrets, deploy the API, and test health and key routes from outside the development machine. | Cloud deployment and reliable real-client responses are required deliverables; local tests are not deployment evidence. |
| **P1 — documentation and handover** | Write a complete README and technical documentation covering setup, environment variables, architecture, routes, request/response payloads, roles, and deployment. | Required for the final submission folder and for another team member to run, integrate, assess, and maintain the service. |

**Not yet evidenced in the repository:** a successful cloud database connection and persisted application flows, completed authentication, course/content or activity API routes, frontend integration, a deployed service, or completed README/API documentation. These should be reported as pending until implemented and verified.

## Calls to action

1. **Backend pair — immediately:** agree who owns database/startup and authentication, and who owns activity/risk routes and API tests. Review and integrate the current feature branch into the agreed working branch.
2. **Product Design lead — immediately:** share the latest approved learner, mentor, and admin user journeys/wireframes and confirm the actions each role must perform in the MVP.
3. **Data Analytics/product owner — immediately:** provide written approval for engagement signals, observation period, risk thresholds, and how “unknown” and any risk score should be presented.
4. **Frontend team — before route implementation is finalized:** confirm the API contract, expected payloads, error format, and integration sequence.
5. **Project lead/team — by 12 December:** confirm the cloud database and hosting platforms, provide access/configuration through an approved secret-sharing method, and identify who will verify the deployed service.
6. **Backend pair — by 13 December:** publish the agreed MVP route list and schema/risk decisions so implementation can proceed without unresolved scope assumptions.

## Recommended proposals for the group

The goal is to settle the few decisions that unblock backend work—not to design every future feature. For each item, ask the relevant owner to confirm a decision, a named point of contact, and a date.

### 1. Freeze a small MVP workflow and API contract

**Proposal:** By 12 December, agree the minimum end-to-end workflows for the first release:

- Learners can register/sign in, view the agreed course or module content, and submit or record progress/activity.
- Mentors can view an authorized list of learners with their progress and engagement status.
- Admin functions are included only if the product/design team confirms a specific MVP need.

Agree the route list and request/response fields with Product Design and the frontend team before implementation. Keep other dashboard ideas and nonessential features out of the first release unless the project lead explicitly reprioritizes them.

**Supporting claim:** The product brief names authentication, course/content retrieval, progress/activity, and analytics/risk endpoints as backend responsibilities. The design note discusses distinct learner and mentor experiences and asks the group for input. In the current repository, the only HTTP route is the health endpoint, so a short scope decision will prevent the two backend members from building against different assumptions.

**Ask the group:** “Can Product Design and Frontend confirm the three MVP workflows and API fields by 12 December, and name one person from each team for contract questions?”

### 2. Approve what “at risk” means before treating it as a product decision

**Proposal:** Ask the Data Analytics/product owner to define the activity measurement window and approve the signals, thresholds, missing-data behavior, and whether the MVP needs a numeric score. Until those decisions are made, retain `unknown` when required signals are missing, treat current thresholds as provisional, and do not present a numeric score as validated or infer that a learner has dropped out from inactivity alone.

**Supporting claim:** The current risk service uses an initial low-completion rule and a low-login/no-forum rule, and its own comment says the rules await analytics thresholds. The model permits missing signals, uses `unknown`, and reserves `dropped` for an observed outcome. The `riskScore` field is currently null by default. These are sound safeguards, but they do not establish that the current cutoffs or a score are approved for the MVP.

**Ask the group:** “Can Data Analytics confirm the signal definitions, collection window, thresholds, and score requirement by 12 December? If thresholds are not ready, can we agree to ship only an explicitly provisional status with an `unknown` state?”

### 3. Confirm the database, hosting owner, and access path

**Proposal:** Keep MongoDB/Mongoose for the MVP unless the project lead has a reason to change direction, since that is what the existing models and dependencies use. By 12 December, have the project lead confirm the cloud database and hosting platforms, name who provisions them, and arrange least-privilege access and secret sharing through an approved secure method. Plan a staging deployment before the final production/demo verification.

**Supporting claim:** The project brief requires cloud persistence and a live deployed API. The repository has Mongoose models and a placeholder `MONGO_URI` in `.env.example`, but no verified database connection or deployment configuration. Without a confirmed platform and access owner, implementation and end-to-end testing remain blocked. Credentials should not be posted in the shared group chat or committed to the repository.

**Ask the group:** “Who will confirm/provision the cloud database and API host, and when can the backend team receive secure access? Can we target a staging URL by 20 December for frontend and team testing?”

### Suggested way to run the discussion

Use a short 20–30 minute decision meeting or one group thread. For each proposal, record **decision, owner, and due date**. These confirmations are not a reason to pause all backend work: the backend pair can begin implementation and testing on agreed, reversible foundations now, while sharing a draft API contract and collecting feedback. Keep assumptions visible, avoid hardcoding environment-specific settings, and leave analytics-dependent risk thresholds provisional until approved. If an owner cannot confirm a dependency by 12 December, record it as a blocker and agree a fallback (for example, reduce the MVP scope or keep risk status provisional) rather than silently assuming an answer.

**Copy-ready group message:**

> To keep the backend on track for the 24 December submission, can we please confirm three items by 12 December: (1) the learner/mentor MVP workflows and API fields with Product Design and Frontend; (2) approved learner-risk signals, measurement window and thresholds with Data Analytics/product—or agreement that risk remains provisional; and (3) the cloud database/hosting platforms, provisioning owner and secure access plan with the project lead? Please reply with the decision, owner and date for each. The backend pair is resuming work now on the foundations that do not depend on these decisions and will share a draft contract for feedback; confirming these items in parallel will help us avoid rework and complete end-to-end testing.

## Suggested delivery plan to the deadline

- **10–12 December:** begin unblocked backend implementation and tests while confirming product/data decisions, assigning backend ownership, agreeing API contracts, and settling database/hosting access.
- **13–17 December:** implement database connection, authentication/authorization, and the agreed core routes with validation.
- **18–20 December:** complete route/integration tests, deploy to the selected host, and verify health and key client flows.
- **21–23 December:** finish README and API/architecture documentation, resolve critical defects, and prepare the final repository and technical documents for `Capstone_TeamName_ProjectName`.
- **24 December:** submit the reviewed deliverables and confirm the folder contains the correct repository link, documentation, and deployment details.

This schedule is a proposed plan, not a claim that the outstanding work is already underway or complete. Any dependency that is still unresolved by 12 December should be raised to the project lead promptly because it affects implementation and deployment time.

## Submission readiness

**Current assessment: In progress — not yet submission-ready.**

The repository demonstrates a useful starting foundation and a tested initial risk-classification component. To meet the stated backend deliverables, the team still needs to implement and verify the end-to-end API and database, deploy it, and provide clear setup and technical documentation. Final readiness should be confirmed against the approved MVP scope and demonstrated with tests and live endpoint checks before the 24 December deadline.
