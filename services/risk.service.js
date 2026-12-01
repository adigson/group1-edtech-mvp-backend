/**
 * Temporary placeholder until Data Analytics shares EdTech.csv thresholds.
 * Replace or refine rules once MVP scope & analytics findings are locked.
 */
// Placeholder Rule Engine
function evaluateEngagementStatus({ completionRate = 0, loginFrequency = 0, forumActivityCount = 0 }) {
  if (completionRate === 0 && loginFrequency === 0) {
    return 'dropped';
  }
  if (completionRate < 35 || (loginFrequency < 2 && forumActivityCount === 0)) {
    return 'at-risk';
  }
  return 'active';
}

module.exports = { evaluateEngagementStatus };