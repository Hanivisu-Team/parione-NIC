const crypto = require('crypto');
const axios = require('axios');
const fs = require('fs');

/**
 * NIC e-Waybill: Get EWB Details of Other Party
 * Handler:
 * 1️⃣ Authenticate client via Bearer token & DB
 * 2️⃣ Validate email & date
 * 3️⃣ Authenticate with NIC API (AppKey → SEK → AuthToken)
 * 4️⃣ Call GetEwayBillsofOtherParty API
 * 5️⃣ Decrypt response (rek → AES key → data)
 * 6️⃣ Return clean JSON response
 */

// --- Helper Functions ---

function getBearerToken(req) {
  const authHeader = req.headers.authorization;
  return authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
}

async function getClientByToken(db, token) {
  try {
    const result = await db.query(
      'SELECT * FROM clients WHERE token = $1 AND status = $2 LIMIT 1',
      [token, 'ACTIVE']
    );
    return result.rows.length > 0 ? result.rows[0] : null;
  } catch (err) {
    console.error('DB query error:', err.message);
    return null;
  }
}

function getHeader(req, name) {
  return req.headers[name.toLowerCase()] || null;
}

function decryptAES(base64Data, base64Key) {
  try {
    const key = Buffer.from(base64Key, 'base64');
    const encryptedData = Buffer.from(base64Data, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-ecb', key, null);
    decipher.setAutoPadding(true);
    return Buffer.concat([decipher.update(encryptedData), decipher.final()]).toString('utf8');
  } catch (err) {
    console.error('decryptAES error:', err.message);
    return null;
  }
}

function decryptSEK(encryptedSekBase64, appKeyBase64) {
  try {
    if (!encryptedSekBase64) return null;
    const aesKey = Buffer.from(appKeyBase64, 'base64');
    if (aesKey.length !== 32) throw new Error('Invalid AppKey length');
    const encryptedSek = Buffer.from(encryptedSekBase64, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-ecb', aesKey, null);
    decipher.setAutoPadding(true);
    return Buffer.concat([decipher.update(encryptedSek), decipher.final()]).toString('base64');
  } catch (err) {
    console.error('SEK decryption error:', err.message);
    return null;
  }
}

function rsaEncrypt(publicKey, data) {
  return crypto.publicEncrypt(
    { key: publicKey, padding: crypto.constants.RSA_PKCS1_PADDING },
    Buffer.from(data)
  ).toString('base64');
}

function isValidEmail(email) {
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return regex.test(email);
}

// --- Main Handler ---

async function GetTransporterByStateHandler(req, db) {
  try {
    // Step 1: Authenticate client
    const token = getBearerToken(req);
    if (!token) return { status: 401, message: 'Missing Bearer token' };

    const client = await getClientByToken(db, token);
    if (!client) return { status: 401, message: 'Invalid or inactive token' };

    // Step 2: Validate query params
    const u_email = req.query.email;
    const date  = req.query.date;
    const stateCode = req.query.stateCode;
    if (!u_email || !date || !stateCode) return { status: 400, message: 'Missing email or date or stateCode' };
    if (!isValidEmail(u_email)) return { status: 400, message: 'Invalid email format' };
    if (u_email !== client.email) return { status: 401, message: 'Email does not match token' };

    // 3️⃣ Get headers
    const u_clientId = getHeader(req, 'client-id');
    const u_clientSecret = getHeader(req, 'client-secret');
    const u_gstin = getHeader(req, 'gstin');
    const ip_address  = getHeader(req, 'ip-address');
    
    
    //  Validate required headers
    if (!u_clientId || !u_clientSecret || !u_gstin || !ip_address) {
      return {
        statusCode: 400,
        body: {
          error: 'Missing required headers: client-id, client-secret, gstin, ip-address' 
        }
      }; 
    }
    if (u_clientId !== client.api_key || u_clientSecret !== client.api_secret || u_gstin !== client.gstin) {
      return {
        statusCode: 401,
        body: { error: 'Invalid client credentials' }
      };
    }

    // 4️⃣ Username / Password validation
    const clientId = 'AARFB29ERP2LWJX';
    const clientSecret = 'vB0Ppd4J8XLl2zFfTthN';
    const gstin = '29AARFB4347G000';
    const username = 'Bluefox';
    const password = 'Bluefox@123'; 

    // Step 4: Generate AppKey
    const appKeyBase64 = crypto.randomBytes(32).toString('base64');

    // Step 5: NIC Auth Payload
    const authPayload = { action: 'ACCESSTOKEN', username, password, app_key: appKeyBase64 };
    const base64Payload = Buffer.from(JSON.stringify(authPayload)).toString('base64');

    // Step 6: Encrypt payload with NIC public key
    const publicKeyPath = process.env.EWB_PUBLIC_KEY_PATH || './keys/ewaybill_sandbox.pem';
    let publicKey;
    try { publicKey = fs.readFileSync(publicKeyPath, 'utf8'); }
    catch (err) { return { status: 500, message: 'Unable to read NIC public key' }; }

    const encryptedPayload = rsaEncrypt(publicKey, base64Payload);

    // Step 7: Call NIC Auth API
    const authUrl = process.env.EWB_AUTH_URL || 'https://ewb1api.gstsandbox.nic.in/ewaybillapi/v1.03/Auth';
    const authResp = await axios.post(authUrl, { Data: encryptedPayload }, {
      headers: { 'Content-Type': 'application/json', 'client-id': clientId, 'client-secret': clientSecret, 'gstin': gstin },
      timeout: 30000
    });

    const authData = authResp.data;
    if (String(authData.status ?? authData.Status) !== '1') return { status: 200, body: authData };

    const authToken = authData.authtoken ?? authData.AuthToken ?? authData.auth_token;
    if (!authToken) return { status: 500, message: 'NIC auth token missing' };

    const sekEncrypted = authData.sek ?? authData.Sek;
    const sekBase64 = decryptSEK(sekEncrypted, appKeyBase64);
    if (!sekBase64) return { status: 500, message: 'SEK decryption failed' };

    // Step 8: Call GetEwayBillsofOtherParty API
    const ewayUrl = process.env.EWB_EWAY_URL || 'https://ewb1api.gstsandbox.nic.in/ewaybillapi/v1.03/ewayapi/GetEwayBillsForTransporterByState';
    const url = `${ewayUrl}?date=${encodeURIComponent(date)}&stateCode=${encodeURIComponent(stateCode)}`;
    
    const ewayResp = await axios.get(url, {
      headers: {
        'Content-Type': 'application/json',
        'client-id': clientId,
        'client-secret': clientSecret,
        'gstin': gstin,
        'authtoken': authToken,
        'ip-address': ip_address
      },
      timeout: 30000
    });

    const eRes = ewayResp.data;    

    // Step 9: Check NIC error before decryption
    if (String(eRes.status) !== '1') {
      const errMsg = eRes.error
        ? JSON.parse(Buffer.from(eRes.error, 'base64').toString())
        : eRes;
      return { status: 200, body: { status_cd: eRes.status, error: errMsg } };
    }

    // Step 10: Decrypt rek → AES key → data
    const aesKeyBase64 = decryptSEK(eRes.rek, sekBase64);
    if (!aesKeyBase64) return { status: 500, message: 'AES key decryption failed' };

    const decryptedData = decryptAES(eRes.data, aesKeyBase64);
    let finalObj = {};
    try { finalObj = JSON.parse(decryptedData); }
    catch (err) { return { status: 500, message: 'Failed to parse decrypted JSON' }; }
    
    // Step 11: Return final response
    return { status: 200, body: { data: finalObj, status_cd: eRes.status, status_desc: 'E-waybill request succeeds' } };

  } catch (err) {
    console.error('Unexpected error:', err.message);
    return { status: 500, message: 'Internal Server Error: ' + err.message };
  }
}

module.exports = { GetTransporterByStateHandler };
