const workflows = Object.freeze({
  learnerLearningJourney: Object.freeze({
    initialState: 'not_started',
    transitions: Object.freeze({
      not_started: Object.freeze(['registered']),
      registered: Object.freeze(['authenticated']),
      authenticated: Object.freeze(['content_viewed']),
      content_viewed: Object.freeze(['activity_recorded']),
      activity_recorded: Object.freeze(['content_viewed']),
    }),
  }),
  mentorInsightJourney: Object.freeze({
    initialState: 'not_started',
    transitions: Object.freeze({
      not_started: Object.freeze(['authenticated']),
      authenticated: Object.freeze(['learner_list_viewed']),
      learner_list_viewed: Object.freeze([]),
    }),
  }),
});

module.exports = workflows;
