const dns = require('node:dns');
dns.setDefaultResultOrder('ipv4first');

require('dotenv').config();
const mongoose = require('mongoose');

function getErrorCodes(error) {
  const codes = new Set();
  const collect = (candidate) => {
    let current = candidate;
    for (let depth = 0; current && depth < 4; depth += 1) {
      if (current.code) {
        codes.add(current.code);
      }
      current = current.cause;
    }
  };

  collect(error);
  const servers = error.reason && error.reason.servers;
  if (servers && typeof servers.values === 'function') {
    for (const server of servers.values()) {
      collect(server.error);
    }
  }

  return Array.from(codes);
}

function getDiagnosticHint(codes, uri) {
  if (codes.includes(8000)) {
    return 'Hint: Atlas authentication/permission failed (code 8000). Regenerate an alphanumeric password in Atlas Database Access and verify the user has readWrite permissions.';
  }
  if (codes.includes('ENOTFOUND')) {
    return 'Hint: The hostname in MONGO_URI did not resolve. Copy the full connection string again from Atlas > Connect > Drivers and verify DNS can resolve its hostname.';
  }
  if (codes.includes('ECONNREFUSED')) {
    const isLocal = /127\.0\.0\.1|localhost/.test(uri);
    return isLocal
      ? 'Hint: MONGO_URI points to localhost/127.0.0.1 where no local mongod is running. Switch MONGO_URI to your Atlas URI or run with USE_IN_MEMORY_DB=true.'
      : 'Hint: Connection refused. Check firewall/ISP blocks or switch from mongodb+srv:// to the standard multi-host mongodb:// URI from Atlas.';
  }
  if (codes.some((c) => String(c).includes('SSL') || String(c).includes('TLS'))) {
    return 'Hint: TLS handshake failed. Ensure 0.0.0.0/0 is Active in Atlas Network Access and your cluster is not paused.';
  }
  return null;
}

async function checkDatabase() {
  const useMemoryDb =
    process.argv.includes('--memory') || process.env.USE_IN_MEMORY_DB === 'true';

  let memoryServer = null;
  let uri = process.env.MONGO_URI;

  if (useMemoryDb) {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    uri = memoryServer.getUri('learnpulse_test');
    console.log('Running database check against in-memory MongoDB...');
  } else if (!uri) {
    throw new Error('MONGO_URI is required to check the database (or pass --memory)');
  }

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      maxPoolSize: 10,
      family: 4,
    });

    const collectionName = `db_connection_check_${new mongoose.Types.ObjectId().toHexString()}`;
    const collection = mongoose.connection.db.collection(collectionName);
    const record = {
      _id: new mongoose.Types.ObjectId(),
      purpose: 'temporary-connection-check',
      createdAt: new Date(),
    };

    try {
      await collection.insertOne(record);
      const storedRecord = await collection.findOne({ _id: record._id });

      if (!storedRecord || storedRecord.purpose !== record.purpose) {
        throw new Error('Database read-back did not match the inserted record');
      }

      console.log(
        `MongoDB insert and read-back passed (${useMemoryDb ? 'in-memory' : 'Atlas/remote'})`
      );
    } finally {
      try {
        await collection.drop();
      } catch (error) {
        if (error.code !== 26 && error.codeName !== 'NamespaceNotFound') {
          throw error;
        }
      }
    }
  } finally {
    await mongoose.disconnect();
    if (memoryServer) {
      await memoryServer.stop();
    }
  }
}

checkDatabase().catch((error) => {
  const codes = getErrorCodes(error);
  console.error(
    'MongoDB check failed:',
    error.name || 'Error',
    codes.length ? `(cause codes: ${codes.join(', ')})` : '(no error code available)'
  );
  const hint = getDiagnosticHint(codes, process.env.MONGO_URI || '');
  if (hint) {
    console.error(hint);
  }
  process.exitCode = 1;
});