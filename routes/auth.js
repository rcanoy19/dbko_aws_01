// routes/auth.js - Authentication routes (register, login, logout)
const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const db = require('../db');

// Salt rounds for bcrypt hashing
const SALT_ROUNDS = 10;

/**
 * POST /api/auth/register
 * Register a new user
 * Body: { username, password, email, firstName, lastName, countryPhoneCode, phone }
 */
router.post('/register', async (req, res) => {
  let connection;
  
  try {
    let { username, password, email, firstName, lastName, countryPhoneCode, phone } = req.body;
    
    // Trim whitespace from string fields (but not password to preserve user intent)
    username = username?.trim();
    email = email?.trim();
    firstName = firstName?.trim();
    lastName = lastName?.trim();
    
    // Basic validation
    if (!username || !password) {
      return res.status(400).json({ 
        success: false, 
        message: 'Username and password are required' 
      });
    }
    
    // Validate email format if provided
    if (email && email.length > 0) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        console.log(`Email validation failed for: "${email}"`);
        return res.status(400).json({ 
          success: false, 
          message: 'Please provide a valid email address' 
        });
      }
    }
    
    // Validate password length
    if (password.length < 6) {
      return res.status(400).json({ 
        success: false, 
        message: 'Password must be at least 6 characters long' 
      });
    }
    
    // Get database connection from pool
    connection = await db.getConnection();
    
    // Check if username already exists
    const checkUsername = await connection.execute(
      `SELECT USER_ID FROM DBKO_USERS WHERE USERNAME = :username`,
      { username: username.toLowerCase() }
    );
    
    if (checkUsername.rows.length > 0) {
      return res.status(400).json({ 
        success: false, 
        message: 'This username is already taken' 
      });
    }
    
    // Check if email already exists (if email is provided)
    if (email && email.length > 0) {
      const checkEmail = await connection.execute(
        `SELECT USER_ID FROM DBKO_USERS WHERE EMAIL = :email`,
        { email: email.toLowerCase() }
      );
      
      if (checkEmail.rows.length > 0) {
        return res.status(400).json({ 
          success: false, 
          message: 'This email address is already registered' 
        });
      }
    }
    
    // Hash the password
    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
    
    // Insert new user into database using bind variables (prevents SQL injection)
    const insertResult = await connection.execute(
      `INSERT INTO DBKO_USERS 
       (USERNAME, PASSWORD, EMAIL, FIRST_NAME, LAST_NAME, COUNTRY_PHONE_CODE, PHONE, IS_ADMIN) 
       VALUES 
       (:username, :password, :email, :firstName, :lastName, :countryPhoneCode, :phone, 'N')`,
      {
        username: username.toLowerCase(),
        password: hashedPassword,
        email: email ? email.toLowerCase() : null,
        firstName: firstName || null,
        lastName: lastName || null,
        countryPhoneCode: countryPhoneCode || null,
        phone: phone || null
      },
      { autoCommit: true } // Commit the transaction
    );
    
    console.log(`✓ New user registered: ${username} (email: ${email || 'not provided'})`);
    
    res.json({ 
      success: true, 
      message: 'Registration successful! Please login with your username.' 
    });
    
  } catch (err) {
    console.error('Error during registration:', err);
    res.status(500).json({ 
      success: false, 
      message: 'An error occurred during registration. Please try again.' 
    });
  } finally {
    // Always release the connection back to the pool
    if (connection) {
      try {
        await connection.close();
      } catch (err) {
        console.error('Error closing connection:', err);
      }
    }
  }
});

/**
 * POST /api/auth/login
 * Login an existing user
 * Body: { username, password }
 */
router.post('/login', async (req, res) => {
  let connection;
  
  try {
    const { username, password } = req.body;
    
    // Basic validation
    if (!username || !password) {
      return res.status(400).json({ 
        success: false, 
        message: 'Username and password are required' 
      });
    }
    
    // Get database connection from pool
    connection = await db.getConnection();
    
    // Retrieve user from database
    const result = await connection.execute(
      `SELECT USER_ID, USERNAME, PASSWORD, FIRST_NAME, LAST_NAME, IS_ADMIN 
       FROM DBKO_USERS 
       WHERE USERNAME = :username`,
      { username: username.toLowerCase() }
    );
    
    if (result.rows.length === 0) {
      return res.status(401).json({ 
        success: false, 
        message: 'Invalid username or password' 
      });
    }
    
    const user = result.rows[0];
    
    // Compare provided password with hashed password in database
    const passwordMatch = await bcrypt.compare(password, user.PASSWORD);
    
    if (!passwordMatch) {
      return res.status(401).json({ 
        success: false, 
        message: 'Invalid username or password' 
      });
    }
    
    // Password is correct - create session
    req.session.userId = user.USER_ID;
    req.session.username = user.USERNAME;
    req.session.firstName = user.FIRST_NAME;
    req.session.lastName = user.LAST_NAME;
    req.session.isAdmin = user.IS_ADMIN === 'Y';
    
    console.log(`✓ User logged in: ${user.USERNAME}`);
    
    res.json({ 
      success: true, 
      message: 'Login successful!',
      user: {
        username: user.USERNAME,
        firstName: user.FIRST_NAME,
        lastName: user.LAST_NAME
      }
    });
    
  } catch (err) {
    console.error('Error during login:', err);
    res.status(500).json({ 
      success: false, 
      message: 'An error occurred during login. Please try again.' 
    });
  } finally {
    // Always release the connection back to the pool
    if (connection) {
      try {
        await connection.close();
      } catch (err) {
        console.error('Error closing connection:', err);
      }
    }
  }
});

/**
 * POST /api/auth/logout
 * Logout the current user (destroy session)
 */
router.post('/logout', (req, res) => {
  const username = req.session.username;
  
  req.session.destroy((err) => {
    if (err) {
      console.error('Error destroying session:', err);
      return res.status(500).json({ 
        success: false, 
        message: 'Error logging out' 
      });
    }
    
    console.log(`✓ User logged out: ${username}`);
    res.json({ 
      success: true, 
      message: 'Logged out successfully' 
    });
  });
});

/**
 * GET /api/auth/check
 * Check if user is authenticated (useful for client-side checks)
 */
router.get('/check', (req, res) => {
  if (req.session && req.session.userId) {
    res.json({
      authenticated: true,
      user: {
        username: req.session.username,
        firstName: req.session.firstName,
        lastName: req.session.lastName,
        isAdmin: req.session.isAdmin
      }
    });
  } else {
    res.json({ authenticated: false });
  }
});

module.exports = router;
