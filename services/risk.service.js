/**
 * Temporary placeholder until Data Analytics shares EdTech.csv thresholds.
 * Replace or refine rules once MVP scope & analytics findings are locked.
 */
// Placeholder Rule Engine
function evaluateEngagementStatus(signals = {}) {
  if (!signals || typeof signals !== 'object') {
    return 'unknown';
  }

  const { completionRate, loginFrequency, forumActivityCount } = signals;
  const hasCompletionRate = Number.isFinite(completionRate);
  const hasLoginFrequency = Number.isFinite(loginFrequency);
  const hasForumActivityCount = Number.isFinite(forumActivityCount);

  if (hasCompletionRate && completionRate < 35) {
    return 'at-risk';
  }

  if (
    hasLoginFrequency &&
    hasForumActivityCount &&
    loginFrequency < 2 &&
    forumActivityCount === 0
  ) {
    return 'at-risk';
  }

  if (!hasCompletionRate || !hasLoginFrequency || !hasForumActivityCount) {
    return 'unknown';
  }

  return 'active';
}

module.exports = { evaluateEngagementStatus };