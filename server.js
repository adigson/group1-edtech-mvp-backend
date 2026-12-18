require('dotenv').config();
const fs = require('node:fs');
const app = require('./app');
const { connectDatabase } = require('./config/database');
const {
  DATA_FILE,
  loadCsvIntoConnectedDatabase,
  parseAndValidateCsv,
} = require('./scripts/import-risk-csv');

const PORT = process.env.PORT || 3000;

async function startServer() {
  if (process.env.USE_LOCAL_CSV === 'true') {
    const { records } = parseAndValidateCsv(fs.readFileSync(DATA_FILE, 'utf8'));
    app.locals.riskData = records;
    console.log(`Loaded ${records.length} synthetic CSV records directly from the workspace.`);
  } else {
    await connectDatabase();
  }

  if (process.env.USE_IN_MEMORY_DB === 'true' && process.env.USE_LOCAL_CSV !== 'true') {
    const result = await loadCsvIntoConnectedDatabase();
    console.log('Loaded synthetic demo dataset into in-memory MongoDB:', JSON.stringify(result));
  }

  app.listen(PORT, () => {
    console.log(`Server running on http://127.0.0.1:${PORT}`);
  });
}

startServer().catch((error) => {
  if (error.message === 'MONGO_URI is required to start the API') {
    console.error(error.message);
  } else {
    const codes = new Set();
    let cause = error;
    for (let depth = 0; cause && depth < 4; depth += 1) {
      if (cause.code) {
        codes.add(cause.code);
      }
      cause = cause.cause;
    }
    console.error(
      'MongoDB connection failed:',
      error.name,
      codes.size ? `(cause codes: ${Array.from(codes).join(', ')})` : ''
    );
    if (codes.has('ENOTFOUND')) {
      console.error(
        'The hostname in MONGO_URI did not resolve. Copy the full connection string ' +
        'from Atlas > Connect > Drivers and verify the hostname before retrying.'
      );
    }
  }
  process.exitCode = 1;
});