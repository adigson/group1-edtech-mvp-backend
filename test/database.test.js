const assert = require('node:assert/strict');
const test = require('node:test');
const { connectDatabase } = require('../config/database');

test('requires a MongoDB URI before connecting', async () => {
  await assert.rejects(
    connectDatabase(''),
    /MONGO_URI is required to start the API/
  );
});
