// src/app.js
const express = require('express');
const cors = require('cors');
const { sendResponse } = require('./utils/apiResponse');

const app = express();

app.use(cors());
app.use(express.json());

app.get('/api/v1/health', (req, res) => {
  return sendResponse(res, 200, true, 'Group 1 EdTech MVP API is healthy', {
    timestamp: new Date().toISOString(),
  });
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