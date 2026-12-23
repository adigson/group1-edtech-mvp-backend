const PILOT_ARMS = new Set(['intervention', 'control']);

function validatePilotAssignmentPlan(assignments, protocol) {
  if (!Array.isArray(assignments) || assignments.length === 0) {
    throw new TypeError('A non-empty, pre-assigned pilot roster is required');
  }
  if (!protocol || protocol.approved !== true) {
    throw new Error('A Data Analytics-approved assignment protocol is required');
  }
  if (typeof protocol.assignmentMethod !== 'string' ||
    protocol.assignmentMethod.trim() === '') {
    throw new TypeError('The approved assignment method must be recorded');
  }
  if (!Number.isInteger(protocol.maxArmSizeDifference) ||
    protocol.maxArmSizeDifference < 0) {
    throw new RangeError('The approved maximum arm-size difference must be a non-negative integer');
  }

  const learnerIds = new Set();
  const counts = { intervention: 0, control: 0 };
  for (const assignment of assignments) {
    if (!assignment || typeof assignment !== 'object') {
      throw new TypeError('Every pilot assignment must be an object');
    }
    if (typeof assignment.learnerId !== 'string' ||
      assignment.learnerId.trim() === '') {
      throw new TypeError('Every pilot assignment requires a coded learnerId');
    }
    const learnerId = assignment.learnerId.trim();
    if (learnerIds.has(learnerId)) {
      throw new Error(`Duplicate pilot learnerId: ${learnerId}`);
    }
    if (!PILOT_ARMS.has(assignment.arm)) {
      throw new RangeError('Pilot arm must be intervention or control');
    }

    learnerIds.add(learnerId);
    counts[assignment.arm] += 1;
  }

  const armSizeDifference = Math.abs(counts.intervention - counts.control);
  if (armSizeDifference > protocol.maxArmSizeDifference) {
    throw new RangeError('Pilot arms exceed the approved size-balance tolerance');
  }

  return {
    totalLearners: assignments.length,
    counts,
    armSizeDifference,
    assignmentMethod: protocol.assignmentMethod,
  };
}

module.exports = { validatePilotAssignmentPlan };
