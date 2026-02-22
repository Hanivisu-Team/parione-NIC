const crypto = require('crypto');

// Generate a unique client ID
function generateClientId() {
  return crypto.randomBytes(16).toString('hex');
}

// Generate a secure client secret
function generateClientSecret() {
  return crypto.randomBytes(32).toString('hex');
}

// Validate email format
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

// Validate GSTIN format (Indian GSTIN is 15 characters)
function isValidGSTIN(gstin) {
  return gstin && gstin.length === 15 && /^[0-9A-Z]{15}$/.test(gstin);
}

// Register handler
async function registerHandler(req, res, db) {
  try {
    // Check if database is configured
    if (!db) {
      return res.status(503).json({
        success: false,
        message: 'Database service is not available.'
      });
    }

    const { company_name, email, gstin, username, password } = req.body;

    // Validate required fields
    if (!company_name || !email || !username || !password) {
      return res.status(400).json({
        success: false,
        message: 'company_name, email, username, and password are required'
      });
    }

    // Validate email
    if (!isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid email format'
      });
    }

    // Validate GSTIN (optional)
    if (gstin && !isValidGSTIN(gstin)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid GSTIN format. GSTIN must be 15 characters'
      });
    }

    // 🔹 Check if email already exists
    const existingEmail = await db.query(
      'SELECT id FROM clients WHERE email = $1',
      [email]
    );

    if (existingEmail.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'Email already registered'
      });
    }

    // 🔹 Check if username already exists
    const existingUsername = await db.query(
      'SELECT id FROM clients WHERE api_username = $1',
      [username]
    );

    if (existingUsername.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'Username already taken'
      });
    }

    // Generate client credentials
    const clientId = generateClientId();
    const clientSecret = generateClientSecret();

    // 🔹 Insert into PostgreSQL
    const result = await db.query(
      `INSERT INTO clients 
      (company_name, email, gstin, api_username, api_password, api_key, api_secret, status) 
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id`,
      [
        company_name,
        email,
        gstin || null,
        username,
        password,   // normal password as requested
        clientId,
        clientSecret,
        'ACTIVE'
      ]
    );

    const newClientId = result.rows[0].id;

    // Success response
    return res.status(201).json({
      success: true,
      message: 'Registration successful',
      data: {
        id: newClientId,
        company_name,
        email,
        gstin: gstin || null,
        username,
        client_id: clientId,
        client_secret: clientSecret,
        status: 'ACTIVE'
      }
    });

  } catch (err) {    
    console.error('Registration error:', err);
    return res.status(500).json({
      success: false,
      message: 'Registration failed. Please try again later.',
      error: err.message
    });
  }
}

module.exports = {
  registerHandler,
  generateClientId,
  generateClientSecret,
  isValidEmail,
  isValidGSTIN
};