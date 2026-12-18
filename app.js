// src/app.js
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const { sendResponse } = require('./utils/apiResponse');
const { COLLECTION_NAME } = require('./scripts/import-risk-csv');

const app = express();

app.use(cors());
app.use(express.json());

app.get('/api/v1/health', (req, res) => {
  return sendResponse(res, 200, true, 'Group 1 EdTech MVP API is healthy', {
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/v1/risk-data', async (req, res, next) => {
  if (Array.isArray(app.locals.riskData)) {
    return sendResponse(res, 200, true, 'Synthetic learner risk data retrieved', {
      count: app.locals.riskData.length,
      records: app.locals.riskData,
    });
  }

  if (mongoose.connection.readyState !== 1) {
    return sendResponse(res, 503, false, 'Database is not connected');
  }

  try {
    const records = await mongoose.connection.db
      .collection(COLLECTION_NAME)
      .find({})
      .sort({ learner_id: 1 })
      .toArray();
    return sendResponse(res, 200, true, 'Synthetic learner risk data retrieved', {
      count: records.length,
      records,
    });
  } catch (error) {
    return next(error);
  }
});

// Centralized error handler
app.use((err, req, res, next) => {
  const statusCode = err.statusCode || 500;
  return sendResponse(
    res,
    statusCode,
    false,
    err.message || 'Internal Server Error'
  );
});

module.exports = app;