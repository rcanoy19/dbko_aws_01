// app.js - Main Express application
const express = require('express');
const session = require('express-session');
const path = require('path');
const { exec } = require('child_process');
require('dotenv').config();

const db = require('./db');
const authRoutes = require('./routes/auth');
const { requireAuth } = require('./middleware/auth');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware to parse JSON and URL-encoded data
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session configuration
app.use(session({
  secret: process.env.SESSION_SECRET || 'your-secret-key-change-this-in-production',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: false, // Set to true if using HTTPS
    httpOnly: true,
    maxAge: 1000 * 60 * 60 * 24 // 24 hours
  }
}));

// Serve static files from 'public' directory
app.use(express.static(path.join(__dirname, 'public')));

// API routes for authentication
app.use('/api/auth', authRoutes);

// Serve dashboard page (protected route)
app.get('/dashboard', requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'dashboard.html'));
});

// Root route - redirect to login page
app.get('/', (req, res) => {
  if (req.session && req.session.userId) {
    res.redirect('/dashboard');
  } else {
    res.redirect('/login.html');
  }
});

// 404 handler
app.use((req, res) => {
  res.status(404).send('<h1>404 - Page Not Found</h1>');
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).send('<h1>500 - Internal Server Error</h1>');
});

// Initialize database connection pool and start server
async function startServer() {
  try {
    // Initialize Oracle Database connection pool
    await db.initialize();
    
    // Start Express server
    app.listen(PORT, () => {
      console.log('');
      console.log('═══════════════════════════════════════════════════');
      console.log(`🚀 Server is running on http://localhost:${PORT}`);
      console.log('═══════════════════════════════════════════════════');
      console.log('');
      console.log('Available routes:');
      console.log(`  → Login:      http://localhost:${PORT}/login.html`);
      console.log(`  → Register:   http://localhost:${PORT}/register.html`);
      console.log(`  → Dashboard:  http://localhost:${PORT}/dashboard`);
      console.log('');
      
      // Automatically open login page in default browser
      const loginUrl = `http://localhost:${PORT}/login.html`;
      console.log(`Opening browser to ${loginUrl}...`);
      
      // Platform-specific command to open browser
      const command = process.platform === 'win32' 
        ? `start ${loginUrl}` 
        : process.platform === 'darwin' 
          ? `open ${loginUrl}` 
          : `xdg-open ${loginUrl}`;
      
      exec(command, (error) => {
        if (error) {
          console.log('Could not open browser automatically. Please navigate to the URL above.');
        }
      });
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM received. Closing server gracefully...');
  await db.close();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('\nSIGINT received. Closing server gracefully...');
  await db.close();
  process.exit(0);
});

// Start the server
startServer();
