const assert = require('node:assert/strict');
const test = require('node:test');
const { getInitialWorkflowState, transitionWorkflow } = require('../services/workflow.service');

test('starts the configured learner journey and follows its provisional transitions', () => {
  assert.equal(getInitialWorkflowState('learnerLearningJourney'), 'not_started');
  assert.equal(
    transitionWorkflow('learnerLearningJourney', 'not_started', 'registered'),
    'registered'
  );
  assert.equal(
    transitionWorkflow('learnerLearningJourney', 'activity_recorded', 'content_viewed'),
    'content_viewed'
  );
});

test('rejects unknown workflows, states, and disallowed transitions', () => {
  assert.throws(() => getInitialWorkflowState('missing'), /Unknown workflow/);
  assert.throws(
    () => transitionWorkflow('learnerLearningJourney', 'not_started', 'authenticated'),
    /is not allowed/
  );
  assert.throws(
    () => transitionWorkflow('learnerLearningJourney', 'missing', 'registered'),
    /Unknown state/
  );
});

test('supports explicit workflow definitions without changing defaults', () => {
  const definitions = {
    oneStep: {
      initialState: 'queued',
      transitions: { queued: ['done'], done: [] },
    },
  };

  assert.equal(getInitialWorkflowState('oneStep', definitions), 'queued');
  assert.equal(transitionWorkflow('oneStep', 'queued', 'done', definitions), 'done');
  assert.equal(getInitialWorkflowState('learnerLearningJourney'), 'not_started');
});
