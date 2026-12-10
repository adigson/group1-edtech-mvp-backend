require('dotenv').config();
const app = require('./app');
const { connectDatabase } = require('./config/database');

const PORT = process.env.PORT || 3000;

async function startServer() {
  await connectDatabase();

  app.listen(PORT, () => {
    console.log(`Server running on http://127.0.0.1:${PORT}`);
  });
}

startServer().catch((error) => {
  if (error.message === 'MONGO_URI is required to start the API') {
    console.error(error.message);
  } else {
    console.error(
      'MongoDB connection failed. Check MONGO_URI and database availability.',
      error.name
    );
  }
  process.exitCode = 1;
});