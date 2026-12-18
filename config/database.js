const dns = require('node:dns');
dns.setDefaultResultOrder('ipv4first');

const mongoose = require('mongoose');

let memoryServer = null;

async function connectDatabase(mongoUri = process.env.MONGO_URI) {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  const useMemory = process.env.USE_IN_MEMORY_DB === 'true' && arguments.length === 0;
  let uri = mongoUri;

  if (useMemory) {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    if (!memoryServer) {
      memoryServer = await MongoMemoryServer.create();
    }
    uri = memoryServer.getUri('learnpulse');
  }

  if (!uri) {
    throw new Error('MONGO_URI is required to start the API');
  }

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    maxPoolSize: 10,
    family: 4,
  });

  return mongoose.connection;
}

async function disconnectDatabase() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

module.exports = {
  connectDatabase,
  disconnectDatabase,
  connectDB: connectDatabase,
  disconnectDB: disconnectDatabase,
};