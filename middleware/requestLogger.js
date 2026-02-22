// Simple logger to write user/client request events to `user_logs` table
// Usage: const rl = require('../middleware/requestLogger'); rl.log(db, req, 'einvoice', statusCode);
async function log(db, req, product = 'einvoice', statusCode = null) {
  try {
    if (!db || !req) return;

    // allow routes to opt-out of logging by setting `req._skipLogging = true` before calling verifyToken
    if (req._skipLogging) return;

    const clientId = req.user && (req.user.id || req.user.ID || req.user.client_id) ? (req.user.id || req.user.ID || req.user.client_id) : null;
    if (!clientId) return; // only log for registered clients

    const userId = req.user && req.user.id ? req.user.id : null;
    // store endpoint path only (no query string)
    let endpoint = '/';
    if (req.path) endpoint = req.path;
    else if (req.originalUrl) endpoint = (req.originalUrl.split('?')[0]) || '/';
    else if (req.url) endpoint = (req.url.split('?')[0]) || '/';
    const method = req.method || 'GET';
    const ip = (req.headers && (req.headers['x-forwarded-for'] || req.headers['X-Forwarded-For'])) || (req.connection && req.connection.remoteAddress) || '';
    const ua = (req.get && req.get('User-Agent')) || (req.headers && req.headers['user-agent']) || '';

      const sql = 'INSERT INTO user_logs (client_id, user_id, product, endpoint, method, ip, user_agent, status_code) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)';
      const params = [clientId, userId, product, endpoint, method, ip, ua, statusCode];
      if (db && typeof db.query === 'function') {
        await db.query(sql, params);
      }
  } catch (e) {
    // swallow logging errors
  }
}

module.exports = { log };
