const crypto = require('crypto');
const axios = require('axios');
const fs = require('fs');

/**
 * NIC e-Invoice EWB Generation v1.03 - Node.js
 * Generates EWB for invoice submission
 */

/* ----------------------------- Helper Utils ----------------------------- */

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

function getHeader(req, headerName) {
  return req.headers[headerName.toLowerCase()] || null;
}

/* --------------------------- Cryptography Utils -------------------------- */

function decryptSEK(encryptedSekBase64, appKeyBase64) {
  try {
    const aesKey = Buffer.from(appKeyBase64, 'base64');
    if (aesKey.length !== 32) {
      throw new Error('Invalid AppKey length');
    }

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

// Encrypt data using SEK for sending to NIC
function encryptData(plainText, sekBase64) {
  try {
    const key = Buffer.from(sekBase64, 'base64');
    const cipher = crypto.createCipheriv('aes-256-ecb', key, null);
    cipher.setAutoPadding(true);

    const encrypted = Buffer.concat([
      cipher.update(plainText, 'utf8'),
      cipher.final()
    ]);

    return encrypted.toString('base64');
  } catch (err) {
    console.error('Data encryption error:', err.message);
    return null;
  }
}

// Decrypt response data using SEK
function decryptData(encryptedDataBase64, sekBase64) {
  try {
    const key = Buffer.from(sekBase64, 'base64');
    const encrypted = Buffer.from(encryptedDataBase64, 'base64');

    const decipher = crypto.createDecipheriv('aes-256-ecb', key, null);
    decipher.setAutoPadding(true);

    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final()
    ]);

    return decrypted.toString('utf8');
  } catch (err) {
    console.error('Data decryption error:', err.message);
    return null;
  }
}

/* ----------------------- EWB GENERATION HANDLER ------------------------- */

async function ebwHandler(req, db) {
  try {
    // Step 1: Bearer token validation
    const token = getBearerToken(req);
    if (!token) {
      return {
        statusCode: 401,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Missing Bearer token' }
      };
    }

    const client = await getClientByToken(db, token);
    if (!client) {
      return {
        statusCode: 401,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Invalid token' }
      };
    }

    // Step 2: Get email from query
    const email = req.query.email;
    if (!email) {
      return {
        statusCode: 400,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Missing email parameter' }
      };
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return {
        statusCode: 400,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Invalid email format' }
      };
    }

    // Step 3: Validate email matches token
    if (email !== client.email) {
      return {
        statusCode: 401,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Email does not match token' }
      };
    }

    // Step 4: Parse eWayBill payload from request body
    const ewayPayload = req.body;
    if (!ewayPayload || typeof ewayPayload !== 'object') {
      return {
        statusCode: 400,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Invalid JSON payload' }
      };
    }

    console.log('[EWB] Payload received, keys:', Object.keys(ewayPayload));

    // Step 5: Get headers
    const u_clientId = getHeader(req, 'client-id');
    const u_clientSecret = getHeader(req, 'client-secret');
    const u_gstin = getHeader(req, 'gstin');
    const u_username = getHeader(req, 'username');
    const providedAuthToken = getHeader(req, 'auth-token');
    const ipAddress = getHeader(req, 'ip-address');

    if (!u_clientId || !u_clientSecret || !u_username || !providedAuthToken || !u_gstin || !ipAddress) {
      return {
        statusCode: 400,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Missing required headers' }
      };
    }

    if (u_username !== client.api_username || u_clientId !== client.api_key || u_clientSecret !== client.api_secret || u_gstin !== client.gstin) {
      return {
        statusCode: 401,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Invalid client credentials' }
      };
    }

    const clientId = 'AARFB29ERP2LWJX';
    const clientSecret = 'vB0Ppd4J8XLl2zFfTthN';
    const gstin = '29AARFB4347G000';
    const username = 'Bluefox';
    const password = 'Bluefox@123';

    // Step 6: NIC AUTH
    const appKeyBinary = crypto.randomBytes(32);
    const appKeyBase64 = appKeyBinary.toString('base64');

    const authPayload = {
      UserName: username,
      Password: password,
      AppKey: appKeyBase64,
      ForceRefreshAccessToken: false
    };

    const authPayloadBase64 = Buffer.from(JSON.stringify(authPayload)).toString('base64');

    const publicKeyPath = process.env.NIC_PUBLIC_KEY_PATH || './keys/einv_sandbox.pem';
    let publicKey;
    try {
      publicKey = fs.readFileSync(publicKeyPath, 'utf8');
    } catch (err) {
      console.error('Public key read error:', err.message);
      return {
        statusCode: 500,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Unable to read public key' }
      };
    }

    const encryptedAuthPayload = crypto
      .publicEncrypt(
        { key: publicKey, padding: crypto.constants.RSA_PKCS1_PADDING },
        Buffer.from(authPayloadBase64)
      )
      .toString('base64');

    const nicAuthUrl = process.env.NIC_AUTH_URL || 'https://einv1api.gstsandbox.nic.in/eivital/v1.04/auth';
    const txn = crypto.randomBytes(16).toString('hex');

    const authHeaders = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'client-id': clientId,
      'client-secret': clientSecret,
      'gstin': gstin,
      'ip-address': ipAddress,
      'username': username,
      'password': password,
      'txn': txn
    };

    console.log('[EWB-AUTH] Calling NIC Auth API');
    const authResponse = await axios.post(nicAuthUrl, { Data: encryptedAuthPayload }, {
      headers: authHeaders,
      timeout: 30000
    });

    const authData = authResponse.data;

    if (authData.Status !== 1) {
      return {
        statusCode: 500,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'NIC authentication failed' }
      };
    }

    console.log('[EWB-AUTH] Auth successful');

    // Step 7: Decrypt SEK
    const sekBase64 = decryptSEK(authData.Data.Sek, appKeyBase64);
    if (!sekBase64) {
      return {
        statusCode: 500,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'SEK decryption failed' }
      };
    }

    console.log('[EWB-AUTH] SEK decrypted');

    // Step 8: Validate AuthToken
    const authTokenFromNIC = authData.Data.AuthToken;
    if (!authTokenFromNIC || providedAuthToken !== authTokenFromNIC) {
      console.error('[EWB] AuthToken mismatch');
      return {
        statusCode: 401,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Invalid AuthToken' }
      };
    }

    console.log('[EWB-AUTH] AuthToken validated');

    // Step 9: Encrypt eWay Bill payload
    const payloadJson = JSON.stringify(ewayPayload);
    const encryptedPayload = encryptData(payloadJson, sekBase64);

    if (!encryptedPayload) {
      return {
        statusCode: 500,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Payload encryption failed' }
      };
    }

    console.log('[EWB] Payload encrypted, length:', encryptedPayload.length);

    // Step 10: Call NIC EWB endpoint
    const ewayUrl = process.env.NIC_EWB_URL || 'https://einv1api.gstsandbox.nic.in/eiewb/v1.03/ewaybill';
    const ewayHeaders = {
      'Content-Type': 'application/json',
      'client_id': clientId,
      'client_secret': clientSecret,
      'gstin': gstin,
      'user_name': username,
      'AuthToken': providedAuthToken
    };

    console.log('[EWB] Calling NIC eWayBill endpoint:', ewayUrl);
    let ewayResponse;
    try {
      ewayResponse = await axios.post(ewayUrl, { Data: encryptedPayload }, {
        headers: ewayHeaders,
        timeout: 30000
      });
    } catch (err) {
      console.error('[EWB] Error:', err.message);
      if (err.response) {
        console.error('[EWB] Response status:', err.response.status);
        console.error('[EWB] Response data:', err.response.data);
      }
      return {
        statusCode: err.response?.status || 500,
        body: {
          irp: 'NIC1',
          status_cd: '0',
          status_desc: 'EWB API call failed: ' + err.message
        }
      };
    }

    const ewayArr = ewayResponse.data;
    console.log('[EWB] Response status:', ewayArr.Status || ewayArr.status);

    // Step 11: Check response
    if (ewayArr.Status !== 1 || !ewayArr.Data) {
      console.log('[EWB] Response indicates failure');
      const errorMsg = ewayArr?.ErrorDetails?.[0]?.ErrorMessage || 'Unknown NIC error';
      return {
        statusCode: 200,
        body: {
          irp: 'NIC1',
          status_cd: '0',
          status_desc: errorMsg
        }
      };
    }

    // Step 12: Decrypt eWayBill response
    console.log('[EWB] Decrypting response data');
    const decryptedResponse = decryptData(ewayArr.Data, sekBase64);

    if (!decryptedResponse) {
      return {
        statusCode: 500,
        body: {
          irp: 'NIC1',
          status_cd: '0',
          status_desc: 'EWB response decryption failed'
        }
      };
    }

    console.log('[EWB] Decrypted response (first 200 chars):', decryptedResponse.substring(0, 200));

    let plainData = {};
    try {
      plainData = JSON.parse(decryptedResponse);
      console.log('[EWB] Successfully parsed EWB response');
    } catch (err) {
      console.error('[EWB] JSON parse error:', err.message);
      return {
        statusCode: 500,
        body: {
          irp: 'NIC1',
          status_cd: '0',
          status_desc: 'Failed to parse EWB response: ' + err.message
        }
      };
    }

    // Step 13: Format response with date formatting
    return {
      statusCode: 200,
      body: {
        irp: 'NIC1',
        data: {
          EwbNo: plainData?.EwbNo || null,
          EwbDt: plainData?.EwbDt || null,
          EwbValidTill: plainData?.EwbValidTill || null
        },
        status_cd: '1',
        status_desc: 'GSTR request succeeds'
      }
    };
  } catch (err) {
    console.error('ebwHandler error:', err.message, err.stack);
    return {
      statusCode: 500,
      body: { irp: 'NIC1', status_cd: '0', status_desc: err.message }
    };
  }
}

module.exports = {
  ebwHandler
};
