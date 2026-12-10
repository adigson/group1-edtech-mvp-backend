const mongoose = require('mongoose');

async function connectDatabase(mongoUri = process.env.MONGO_URI) {
  if (typeof mongoUri !== 'string' || mongoUri.trim() === '') {
    throw new Error('MONGO_URI is required to start the API');
  }

  await mongoose.connect(mongoUri);
}

module.exports = { connectDatabase };
