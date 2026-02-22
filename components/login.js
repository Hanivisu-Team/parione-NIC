const crypto = require('crypto');
const requestLogger = require('../middleware/requestLogger');

// Generate a secure token
function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

// =====================
// LOGIN HANDLER
// =====================
async function loginHandler(req, res, db) {
  try {
    const { email, password } = req.body;

    // Validate input
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required'
      });
    }

    // Query user
    const result = await db.query(
      `SELECT id, company_name, email, api_username 
       FROM clients 
       WHERE email = $1 
       AND api_password = $2 
       AND status = $3`,
      [email, password, 'ACTIVE']
    );

    // Check if user exists
    if (result.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    const user = result.rows[0];

    // Generate token
    const token = generateToken();

    // Save token in DB
    await db.query(
      `UPDATE clients SET token = $1 WHERE id = $2`,
      [token, user.id]
    );

    // Success response
    return res.status(200).json({
      success: true,
      message: 'Login successful',
      data: {
        userId: user.id,
        company_name: user.company_name,
        email: user.email,
        token: token
      }
    });

  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error',
      error: err.message
    });
  }
}


// =====================
// VERIFY TOKEN MIDDLEWARE
// =====================
async function verifyToken(req, res, next, db) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Token is required'
      });
    }

    const token = authHeader.split(' ')[1];

    const result = await db.query(
      `SELECT id, company_name, email 
       FROM clients 
       WHERE token = $1 
       AND status = $2`,
      [token, 'ACTIVE']
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired token'
      });
    }

    // Attach user to request
    req.user = result.rows[0];

    // Optional request logging
    const product = req._product || 'einvoice';

    try {
      res.on('finish', () => {
        try {
          requestLogger.log(db, req, product, res.statusCode).catch(() => {});
        } catch (e) {}
      });
    } catch (e) {}

    next();

  } catch (err) {
     console.log("BODY:", req.body);
      console.log("DB:", db);
       console.error('login error:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error',
      error: err.message
    });
  }
}

module.exports = {
  loginHandler,
  verifyToken
};