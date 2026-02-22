const crypto = require('crypto');
const axios = require('axios');
const fs = require('fs');

/**
 * NIC e-Waybill Vehicle Number Update Part B - Node.js
 */

// Bearer Token Function
function getBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7);
  }
  return null;
}

// Client Authentication Token Function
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

// Header Retrieval Function (FIXED)
function getHeader(req, name) {
  return req.headers[name.toLowerCase()] || null;
}

// AES Encryption
function encryptAES(plain, keyBase64) {
  const key = Buffer.from(keyBase64, 'base64');
  const cipher = crypto.createCipheriv('aes-256-ecb', key, null);
  cipher.setAutoPadding(true);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return encrypted.toString('base64');
}

// AES Decryption (FIXED)
function decryptAES(encryptedBase64, keyBase64) {
  try {
    const key = Buffer.from(keyBase64, 'base64');
    const encrypted = Buffer.from(encryptedBase64, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-ecb', key, null);
    decipher.setAutoPadding(true);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  } catch (err) {
    console.error('decryptAES error:', err.message);
    return null;
  }
}

// SEK Decryption
function decryptSEK(encryptedSekBase64, appKeyBase64) {
  try {
    if (!encryptedSekBase64) return null;

    const aesKey = Buffer.from(appKeyBase64, 'base64');
    if (aesKey.length !== 32) throw new Error('Invalid AppKey length');

    const encryptedSek = Buffer.from(encryptedSekBase64, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-ecb', aesKey, null);
    decipher.setAutoPadding(true);

    const decryptedSek = Buffer.concat([
      decipher.update(encryptedSek),
      decipher.final()
    ]);

    return decryptedSek.toString('base64');
  } catch (err) {
    console.error('SEK decryption error:', err.message);
    return null;
  }
}

// Main Handler
async function updateTranspoterewbHandler(req, db) {
  try {

    // 1️⃣ Authenticate Client
    const token = getBearerToken(req);
    if (!token) {
      return { status: 401, message: 'Unauthorized: Missing Bearer token' };
    }

    const clientData = await getClientByToken(db, token);
    if (!clientData) {
      return { status: 401, message: 'Unauthorized: Invalid or inactive token' };
    }

    // 2️⃣ Email Validation
    const u_email = req.query.email;
    if (!u_email) {
      return { status: 400, message: 'Missing email query parameter' };
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(u_email)) {
      return { status: 400, message: 'Invalid email format' };
    }

    if (u_email !== clientData.email) {
      return { status: 401, message: 'Email does not match token' };
    }

    // 3️⃣ Required Headers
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
    if (u_clientId !== clientData.api_key || u_clientSecret !== clientData.api_secret || u_gstin !== clientData.gstin) {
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

    // 4️⃣ Generate AppKey
    const appKeyRaw = crypto.randomBytes(32);
    const appKeyBase64 = appKeyRaw.toString('base64');

    // 5️⃣ AUTH PAYLOAD (IMPORTANT FIX)
    const authPayload = {
      action: 'ACCESSTOKEN',
      username,
      password,
      app_key: appKeyBase64
    };

    const base64Payload = Buffer
      .from(JSON.stringify(authPayload))
      .toString('base64');

    // 6️⃣ RSA Encrypt
    const publicKeyPath =
      process.env.EWB_PUBLIC_KEY_PATH || './keys/ewaybill_sandbox.pem';

    let publicKey;
    try {
      publicKey = fs.readFileSync(publicKeyPath, 'utf8');
    } catch (err) {
      return { status: 500, message: 'Unable to read public key' };
    }

    const encrypted = crypto.publicEncrypt(
      { key: publicKey, padding: crypto.constants.RSA_PKCS1_PADDING },
      Buffer.from(base64Payload)
    );

    const finalEncryptedPayload = encrypted.toString('base64');

    // 7️⃣ CALL AUTH API
    const authUrl =
      process.env.EWB_AUTH_URL ||
      'https://ewb1api.gstsandbox.nic.in/ewaybillapi/v1.03/Auth';

    const authResponse = await axios.post(
      authUrl,
      { Data: finalEncryptedPayload },
      {
        headers: {
          'Content-Type': 'application/json',
          'client-id': clientId,
          'client-secret': clientSecret,
          'gstin': gstin
        },
        timeout: 30000
      }
    );

    const authRes = authResponse.data || {};
    const nicStatus = authRes.status ?? authRes.Status;

    if (String(nicStatus) !== '1') {
      return { status: 200, body: authRes };
    }

    const authToken =
      authRes.authtoken ??
      authRes.AuthToken ??
      authRes.auth_token ??
      null;

    if (!authToken) {
      return { status: 500, message: 'Missing auth token from NIC' };
    }

    // 8️⃣ Decrypt SEK
    const sekEncrypted = authRes.sek ?? authRes.Sek ?? null;
    const sekBase64 = decryptSEK(sekEncrypted, appKeyBase64);

    if (!sekBase64) {
      return { status: 500, message: 'SEK decryption failed' };
    }

    // 9️⃣ Read Request Body
    let ewayData = req.body;
    if (typeof ewayData === 'string') {
      ewayData = JSON.parse(ewayData);
    }

    if (!ewayData || typeof ewayData !== 'object') {
      return { status: 400, message: 'Invalid vehicle update JSON' };
    }

    // 🔟 Encrypt Vehicle Update Payload
    const encryptedPayload = encryptAES(
      JSON.stringify(ewayData),
      sekBase64
    );

    const ewayUrl =
      process.env.EWB_EWAY_URL ||
      'https://ewb1api.gstsandbox.nic.in/ewaybillapi/v1.03/ewayapi';

    const ewayResponse = await axios.post(
      ewayUrl,
      {
        action: 'UPDATETRANSPORTER',
        data: encryptedPayload
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'client-id': clientId,
          'client-secret': clientSecret,
          'gstin': gstin,
          'ip-address': ip_address,
          'authtoken': authToken   // IMPORTANT FIX
        },
        timeout: 30000
      }
    );

    const eRes = ewayResponse.data || {};

    if (String(eRes.status) !== '1') {
      const errDecoded = eRes.error
        ? JSON.parse(Buffer.from(eRes.error, 'base64').toString())
        : eRes;

      return { status: 200, body: errDecoded };
    }

    // 1️⃣1️⃣ Decrypt Final Response
    const finalDecrypted = decryptAES(eRes.data, sekBase64);

    let finalObj = {};
    try {
      finalObj = JSON.parse(finalDecrypted);
    } catch (err) {
      return { status: 500, message: 'Final response parse failed' };
    }

    return {
      status: 200,
      body: {
        data: finalObj,
        status_cd: eRes.status,
        status_desc: 'E-waybill request succeeds'
      }
    };

  } catch (err) {
    console.error('Unexpected error:', err.message);
    return { status: 500, message: 'Internal Server Error: ' + err.message };
  }
}

module.exports = { updateTranspoterewbHandler };
