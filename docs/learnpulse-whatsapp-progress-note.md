*LearnPulse Backend — DA v3_3 review (Dec 18)*

v3_3 is a strong step forward for *synthetic scenario testing*: 114 unique rows across 6 tracks, with added 14-day forum, pacing, consent, sync, exam-window, and mentor-cap fields. The 14-day counts and pacing-gap arithmetic check out across all rows.

Please note it is *not verified learner data*: the added fields are explicitly synthetic, the prior forum week is simulated, and pacing is provisional.

Before using/importing it into the shared Atlas collection, DA + Backend should resolve:
• All 114 rows say sync is stale (>72h), but 42 remain in the risk queue.
• Six <7-day learners are excluded from the queue but still labelled Healthy, not Unknown.
• Ten HOLD/BLOCK consent rows remain in the risk queue; seven are marked nudge-eligible.
• Exam and top-20 cap labels are scenario fixtures; backend enforcement/configuration is not implemented.

Recommendation: keep v3_3 separate as a test fixture, correct these cases, then add a 114-row policy replay and import to a separate scenario collection. Current Atlas still has v3_2; importer is pinned to v3_2. Atlas check and existing tests passed, but that is *not* a v3_3 rule-validation pass.

