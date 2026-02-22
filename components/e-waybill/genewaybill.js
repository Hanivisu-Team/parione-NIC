const crypto = require('crypto');
const axios = require('axios');
const fs = require('fs');

/**
 * NIC e-Waybill Generation - Node.js
 */

function getBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7);
  }
  return null;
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

function encryptAES(plain, keyBase64) {
  const key = Buffer.from(keyBase64, 'base64');
  const cipher = crypto.createCipheriv('aes-256-ecb', key, null);
  cipher.setAutoPadding(true);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return encrypted.toString('base64');
}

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

function decryptSEK(encryptedSekBase64, appKeyBase64) {
  try {
    if (!encryptedSekBase64) return null;

    const aesKey = Buffer.from(appKeyBase64, 'base64');
    if (aesKey.length !== 32) throw new Error('Invalid AppKey length');

    const encryptedSek = Buffer.from(encryptedSekBase64, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-ecb', aesKey, null);
    decipher.setAutoPadding(true);

    const decrypted = Buffer.concat([
      decipher.update(encryptedSek),
      decipher.final()
    ]);

    return decrypted.toString('base64');
  } catch (err) {
    console.error('SEK decryption error:', err.message);
    return null;
  }
}

async function genewaybillHandler(req, db) {
  try {

    // 1️⃣ Bearer token validation
    const token = getBearerToken(req);
    if (!token) {
      return { statusCode: 401, body: { error: 'Unauthorized: Missing Bearer token' } };
    }

    const clientData = await getClientByToken(db, token);
    if (!clientData) {
      return { statusCode: 401, body: { error: 'Unauthorized: Invalid or inactive token' } };
    }

    // 2️⃣ Email validation
    const u_email = req.query.email;
    if (!u_email) {
      return { statusCode: 400, body: { error: 'Missing required parameter: email' } };
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(u_email)) {
      return { statusCode: 400, body: { error: 'Invalid email format' } };
    }

    if (u_email !== clientData.email) {
      return { statusCode: 401, body: { error: 'Email does not match token' } };
    }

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

    // 5️⃣ Generate AppKey
    const appKeyRaw = crypto.randomBytes(32);
    const appKeyBase64 = appKeyRaw.toString('base64');

    // 6️⃣ Prepare Auth payload
    const payload = {
      action: 'ACCESSTOKEN',
      username,
      password,
      app_key: appKeyBase64
    };

    const base64Payload = Buffer
      .from(JSON.stringify(payload))
      .toString('base64');

    // 7️⃣ RSA Encrypt
    const publicKeyPath =
      process.env.EWB_PUBLIC_KEY_PATH || './keys/ewaybill_sandbox.pem';

    let publicKey;
    try {
      publicKey = fs.readFileSync(publicKeyPath, 'utf8');
    } catch (err) {
      console.error('Public key read error:', err.message);
      return { statusCode: 500, body: { error: 'Unable to read public key' } };
    }

    let encrypted;
    try {
      encrypted = crypto.publicEncrypt(
        {
          key: publicKey,
          padding: crypto.constants.RSA_PKCS1_PADDING
        },
        Buffer.from(base64Payload)
      );
    } catch (err) {
      console.error('RSA encrypt error:', err.message);
      return { statusCode: 500, body: { error: 'RSA encryption failed' } };
    }

    const finalEncryptedData = encrypted.toString('base64');

    // 8️⃣ Call Auth API
    const authUrl =
      process.env.EWB_AUTH_URL ||
      'https://ewb1api.gstsandbox.nic.in/ewaybillapi/v1.03/Auth';

    let authResponse;
    try {
      authResponse = await axios.post(
        authUrl,
        { Data: finalEncryptedData },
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
    } catch (err) {
      console.error('Auth API call failed:', err.message);
      return {
        statusCode: err.response?.status || 500,
        body: {
          error: 'Auth API call failed: ' + err.message,
          raw: err.response?.data
        }
      };
    }

    const authRes = authResponse.data || {};
    const nicStatus = authRes.status ?? authRes.Status;

    if (String(nicStatus) !== '1') {
      return { statusCode: 200, body: authRes };
    }

    // 9️⃣ Extract authtoken
    const authToken =
      authRes.authtoken ??
      authRes.AuthToken ??
      authRes.auth_token ??
      null;

    if (!authToken) {
      return { statusCode: 500, body: { error: 'Authtoken not received from NIC' } };
    }

    // 🔟 Decrypt SEK
    const sekEncrypted = authRes.sek ?? authRes.Sek ?? null;
    const sekBase64 = decryptSEK(sekEncrypted, appKeyBase64);

    if (!sekBase64) {
      return { statusCode: 500, body: { error: 'SEK decryption failed' } };
    }

    // 1️⃣1️⃣ Read Invoice Data
    let ewayData = req.body;

    if (typeof ewayData === 'string') {
      try {
        ewayData = JSON.parse(ewayData);
      } catch (err) {
        return { statusCode: 400, body: { error: 'Invalid invoice JSON' } };
      }
    }

    if (!ewayData || typeof ewayData !== 'object') {
      return { statusCode: 400, body: { error: 'Invalid invoice JSON' } };
    }

    // 1️⃣2️⃣ Encrypt Invoice with SEK
    const encryptedPayload = encryptAES(
      JSON.stringify(ewayData),
      sekBase64
    );

    const ewayUrl =
      process.env.EWB_EWAY_URL ||
      'https://ewb1api.gstsandbox.nic.in/ewaybillapi/v1.03/ewayapi';

    let ewayResponse;
    try {
      ewayResponse = await axios.post(
        ewayUrl,
        {
          action: 'GENEWAYBILL',
          data: encryptedPayload
        },
        {
          headers: {
            'Content-Type': 'application/json',
            'client-id': clientId,
            'client-secret': clientSecret,
            'gstin': gstin,
            'ip-address': ip_address,
            'authtoken': authToken
          },
          timeout: 30000
        }
      );
    } catch (err) {
      console.error('Eway API call failed:', err.message);
      return {
        statusCode: err.response?.status || 500,
        body: {
          error: 'Eway API call failed: ' + err.message,
          raw: err.response?.data
        }
      };
    }

    const eRes = ewayResponse.data || {};

    if (String(eRes.status) !== '1') {
      const errDecoded = eRes.error
        ? JSON.parse(Buffer.from(eRes.error, 'base64').toString())
        : eRes;

      return { statusCode: 200, body: errDecoded };
    }

    // 1️⃣3️⃣ Decrypt Final Response
    const finalDecrypted = decryptAES(eRes.data, sekBase64);

    let finalObj = {};
    try {
      finalObj = JSON.parse(finalDecrypted);
    } catch (err) {
      console.error('Final decrypt parse error:', err.message);
    }

    const finalResponse = {
      data: {
        ewayBillNo: finalObj.ewayBillNo || '',
        ewayBillDate: finalObj.ewayBillDate || '',
        validUpto: finalObj.validUpto || '',
        alert: finalObj.alert || ''
      },
      status_cd: eRes.status,
      status_desc: 'EWAYBILL request succeeds',
      header: {
        ip_address,
        client_id: clientId,
        username,
        gstin,
        client_secret: clientSecret,
        'content-type': 'application/json'
      }
    };

    return { statusCode: 200, body: finalResponse };

  } catch (err) {
    console.error('genewaybillHandler error:', err.message, err.stack);
    return { statusCode: 500, body: { error: err.message } };
  }
}

module.exports = {
  genewaybillHandler
};
