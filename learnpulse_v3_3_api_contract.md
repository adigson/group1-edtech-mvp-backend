# LearnPulse — API & Product Contract (`v3_3`)

**Status:** Locked for Dec 24 MVP Submission | **Baseline:** 114-record MVP cohort across 6 tracks (`5,000`-record dataset is analytics-only)

---

## 1. Sample Response (`GET /api/v1/risk-data`)

> **Dec 24 Demo Note:** All 114 records in `LearnPulse_v3_3_Rule_Test_Dataset_2026-12-20.csv` have stale source syncs. The API preserves the DA `current_*` statuses, filters under-18 learners without verified guardian consent, and exposes historical signals only under an explicitly historical label. Its existing `{ success, message, data }` envelope contains the v3_3 fields below; `data.learners` is the consent-eligible response list.

```json
{
  "success": true,
  "message": "Risk data retrieved; records without verified age/consent eligibility were excluded",
  "data": {
    "version": "v3_3",
    "refresh_schedule_wat": "07:00",
    "telemetry_pending_refresh_hours": 72,
    "outreach_sla_hours": 72,
    "mentor_weekly_cap": 20,
    "exam_window_bump_provisional": false,
    "summary": {
      "total_records": 114,
      "tracks": 6,
      "source_stale_count": 114,
      "completed_excluded_count": 12,
      "insufficient_data_excluded_count": 6,
      "post_exclusion_pending_refresh_count": 96,
      "current_actionable_queue_count": 0,
      "consent_excluded_count": 3,
      "historical_breakdown": {
        "Critical": 18,
        "Watch": 24,
        "Healthy": 72
      }
    },
    "learners": [
      {
        "id": "LRN-001",
        "learner_id": "LRN-001",
        "track": "Product Management",
        "assigned_mentor_id": "MNT-01",
        "current_assessment_status": "Unknown - Pending Refresh (sync stale >72h)",
        "current_risk_tier": "Unknown",
        "current_risk_queue_eligible": false,
        "historical_risk_tier_v4": "Critical",
        "historical_queue_status_v4": "Yes",
        "historical_nudge_eligibility_v4": "Yes (Flagged - Opted In)",
        "newly_flagged_24h": false,
        "warning_signs_count": null,
        "reasons": [],
        "historical_signals": {
          "logins_last_7d": 0,
          "forum_posts_last_7d": 0,
          "completion_pct": 12.5,
          "days_since_last_login": 16,
          "last_activity": "2026-11-24T23:00:00.000Z"
        },
        "historical_rule_preview": {
          "label": "Historical / Demo Preview",
          "risk_tier": "Critical",
          "warning_signs_count": 3,
          "reasons": [
            "logins_per_week <= 2",
            "zero_forum_posts",
            "completion_pct < 15"
          ]
        },
        "days_enrolled": 101,
        "last_sync_date": "2026-12-11",
        "telemetry_status": "PENDING_REFRESH",
        "consent_status": "ACTIVE",
        "consent_restriction_flag": false,
        "outreach_eligible": false,
        "current_automated_nudge_eligible": false,
        "current_queue_exclusion_reason": "Stale telemetry (>72h); refresh required",
        "current_nudge_exclusion_reason": "Stale telemetry - no automated nudge",
        "outreach_sla_hours": 72,
        "exam_window_bump_provisional": false,
        "refresh_schedule_wat": "07:00",
        "mentor_weekly_cap": 20,
        "risk_tier": "Unknown",
        "recommended_action": "Await the 07:00 WAT telemetry refresh; do not contact or nudge from stale data"
      }
    ]
  }
}
```

For stale records, `warning_signs_count` and `reasons` describe only a current,
actionable assessment and therefore remain `null` and `[]`. The separately
labeled `historical_rule_preview` is a non-actionable application of the v3_3
rules to historical signals. On synthetic demo rows only, it may use the
fixture's provisional pacing status; live classification requires an explicit,
approved pacing-on-track value. For example, 0 logins, 0 forum posts, and 12.5%
completion meet all three warning-sign conditions; the preview must report 3,
not 2. Completed learners and learners with fewer than seven days of telemetry
do not receive a rule preview.

---

## 2. Authoritative Enums & Rule Precedence

### Pre-Tier Exclusion Order (Runs BEFORE Warning-Sign Math)
1. **Completed (`completion_pct == 100.0`):** `current_risk_tier = "Not Applicable - Completed"` (excluded from active risk monitoring; raw signal counts ignored).
2. **Insufficient Data (`days_enrolled < 7`):** `telemetry_status = "INSUFFICIENT_DATA"`, `current_risk_tier = "Unknown"` (excluded from risk-tiering; raw signal counts ignored).
3. **Stale Telemetry (`sync_age > 72h`):** `telemetry_status = "PENDING_REFRESH"`, `current_risk_tier = "Unknown"` (daily sync runs at **07:00 AM WAT**).

### Risk Classification & Queue Ranking
* **`Critical`:** `>= 2` warning signs from (`logins_last_7d <= 2`, `forum_posts_last_7d == 0`, `completion_pct < 15%`).
* **`Watch`:** `1` warning sign, OR (`logins_last_7d` between `3`–`4` AND `completion_pct < 30%`).
* **`Healthy`:** `0` warning signs and pacing on track.
* **Sort Order:** `warning_signs_count` (DESC) $\rightarrow$ `logins_last_7d` (ASC) $\rightarrow$ `days_since_last_login` (DESC).
* **Reason identifiers:** `logins_per_week <= 2`, `zero_forum_posts`, and `completion_pct < 15`.

### Consent & Governance Enums
* `consent_status`: `"ACTIVE"` | `"HOLD"` (learner/guardian consent pending) | `"BLOCK"` (consent withdrawn).
* When `consent_status` is `"HOLD"` or `"BLOCK"`, `consent_restriction_flag = true` and `outreach_eligible = false` — UI must show a non-stigmatizing status badge and suppress/disable all outreach triggers.

---

## 3. Launch vs. Post-Launch Scope Table

| Feature Area | Launch MVP (Dec 24) | Post-Launch / Deferred |
| :--- | :--- | :--- |
| **User Roles** | Mentor, Programme Manager, Admin | Learner-facing dashboard & self-serve views |
| **Mentor Capacity** | **20 contacts / week** cap (`mentor_weekly_cap = 20`) | No daily contact cap |
| **Outreach Actions** | Lightweight **Contacted** toggle (undoable within 24h); email & in-app only | WhatsApp messaging integration |
| **Learner Cards & Engagement** | Triage detail drawer (pacing, last sync, governance status, safe next action) + `24h` newly-flagged badge | Learner progress cards & activity streaks |
| **CSV Export & Exam Bump** | Guardrail spec locked (`id`, `tier`, `reasons`, `last_activity` — **no names**); exam bump gated (`provisional = false`) | Protected CSV export route (deferred pending auth middleware) & live exam-window tier bump |