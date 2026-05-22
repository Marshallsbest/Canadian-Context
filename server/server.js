const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const apiRoutes = require('./routes/api');
const initDb = require('./db/init_db');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// API Routes
app.use('/api', apiRoutes);

// Serve Static Frontend files
app.use(express.static(path.join(__dirname, '../client')));

// Fallback to index.html for single page application routing
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../client/index.html'));
});

// Start Server and initialize DB seeding in background
app.listen(PORT, async () => {
  console.log(`====================================================`);
  console.log(`🇨🇦 CANADIAN CONTEXT APP RUNNING ON PORT ${PORT} 🇨🇦`);
  console.log(`Local Access: http://localhost:${PORT}`);
  console.log(`====================================================`);
  
  // Seed / Initialize database (Bolt or Local JSON MockStore)
  try {
    await initDb();
  } catch (err) {
    console.error('[Startup] Database initialization failed:', err);
  }
});
