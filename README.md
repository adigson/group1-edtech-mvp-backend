# LearnPulse Backend

LearnPulse is an Express API for learner-engagement risk triage. The v3_3
backend evaluates engagement signals, keeps stale or incomplete telemetry out
of the actionable queue, and returns consent-eligible records for a mentor
workflow. The repository also contains synthetic-data import and test tooling.

> **Development/demo software:** This API is not ready for real learner data.
> It does not currently provide authentication or role-based access control,
> and it does not send notifications or persist mentor actions.

## Requirements

- Node.js 20 or newer
- npm
- MongoDB for database-backed operation; the included synthetic v3_3 CSV
  fixture is used for local CSV mode and the fixture-dependent test suite

## Getting started

Install dependencies and create a local environment file:

```powershell
npm ci
Copy-Item .env.example .env
```

### Local CSV demo

The local demo does not need MongoDB. It uses the checked-in synthetic fixture
at:

```text
utils/LearnPulse_v3_3_Rule_Test_Dataset_2026-12-20.csv
```

This is scenario/test data, not verified learner data. Do not substitute real
learner records. Set `USE_LOCAL_CSV=true` in `.env` and run:

```powershell
npm start
```

The API listens on port `3000` by default. Check:

- `http://127.0.0.1:3000/api/v1/health`
- `http://127.0.0.1:3000/api/v1/risk-data`

`npm run start:local` is a convenience command that enables local CSV mode.

### MongoDB

Set `MONGO_URI` in `.env` to the connection string for a development or
synthetic-data database, leave `USE_LOCAL_CSV=false`, and run:

```powershell
npm start
```

The risk-data endpoint reads from the `synthetic_learner_risk_records`
collection. To validate the configured CSV without writing to MongoDB, run:

```powershell
npm run csv:import -- --dry-run
```

To import/upsert it into the configured database, run
`npm run csv:import`. Only use a database and data set approved for development.

## API

All responses use this envelope:

```json
{
  "success": true,
  "message": "LearnPulse API is healthy",
  "data": {}
}
```

### `GET /api/v1/health`

Returns API health and a timestamp.

### `GET /api/v1/risk-data`

Returns `data.learners`, a consent-filtered list, along with refresh and policy
metadata. The response distinguishes current risk status from
`historical_rule_preview`; a historical preview is informational and must not
be used to trigger outreach.

Risk policy:

- **Critical:** at least two of: at most two logins in the last seven days,
  zero forum posts, or under 15% course completion.
- **Watch:** one warning sign, or three to four logins with under 30%
  completion.
- **Healthy:** no warning signs and an approved pacing-on-track signal.
- Learners with insufficient telemetry are `Unknown`; completed learners are
  excluded from active risk monitoring.
- Telemetry older than 72 hours is pending refresh and is not actionable.
  Refresh is configured for 07:00 WAT; the live learning-platform refresh
  integration is not yet connected.
- Critical outreach SLA and telemetry freshness are separate 72-hour values.
  The configured mentor capacity is 20 contacts per week; enforcement awaits
  the authenticated Contacted workflow.
- Exam-window tier adjustment is provisional and disabled by default.

See [the v3_3 API contract](learnpulse_v3_3_api_contract.md) and
[sample response](docs/risk-data-v3_3-sample-response.json) for the response
shape.

## Development

Run the test suite:

```powershell
npm test
```

Tests that load the full DA scenario use the synthetic v3_3 fixture listed
above. CSV-based demo/import commands use the same file.

## Current limitations

- No authentication, session handling, or Mentor/Programme Manager/Admin
  authorization is implemented.
- No live learning-platform data pipeline or enabled daily refresh job is
  configured.
- Event and nudge modules provide decision groundwork only; persistent queues,
  scheduled delivery, and email/in-app providers are not connected.
- Contacted/undo actions, protected CSV export, pilot assignment, and outcome
  reporting are not implemented as live workflows.
- The pacing benchmark and exam-window tier bump remain provisional.

Do not expose this API to the public internet or use it with real learner data
until these controls and integrations are implemented and reviewed.
