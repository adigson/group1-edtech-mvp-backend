const workflows = require('../config/workflows');

function getWorkflow(workflowName, definitions = workflows) {
  if (!Object.prototype.hasOwnProperty.call(definitions, workflowName)) {
    throw new RangeError(`Unknown workflow: ${workflowName}`);
  }
  const workflow = definitions[workflowName];
  return workflow;
}

function getInitialWorkflowState(workflowName, definitions = workflows) {
  return getWorkflow(workflowName, definitions).initialState;
}

function transitionWorkflow(workflowName, currentState, nextState, definitions = workflows) {
  const { transitions } = getWorkflow(workflowName, definitions);
  if (!Object.prototype.hasOwnProperty.call(transitions, currentState)) {
    throw new RangeError(`Unknown state "${currentState}" in workflow "${workflowName}"`);
  }
  const allowedTransitions = transitions[currentState];
  if (!allowedTransitions.includes(nextState)) {
    throw new Error(
      `Transition from "${currentState}" to "${nextState}" is not allowed in workflow "${workflowName}"`
    );
  }
  return nextState;
}

module.exports = { getInitialWorkflowState, transitionWorkflow };
