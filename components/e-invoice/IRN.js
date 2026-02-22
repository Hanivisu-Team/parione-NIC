const crypto = require('crypto');
const axios = require('axios');
const fs = require('fs');

/**
 * NIC e-Invoice IRN Generation v1.03 - Node.js
 * Generates IRN for invoice submission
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

/* ----------------------- IRN GENERATION HANDLER ------------------------- */

async function irnHandler(req, db) {
  try {
    // Step 1: Bearer token validation
    const token = getBearerToken(req);
    if (!token) {
      return {
        statusCode: 401,
        body: { success: false, error: 'Missing Bearer token' }
      };
    }

    const client = await getClientByToken(db, token);
    if (!client) {
      return {
        statusCode: 401,
        body: { success: false, error: 'Invalid token' }
      };
    }

    // Step 2: Get email from query
    const email = req.query.email;
    if (!email) {
      return {
        statusCode: 400,
        body: { success: false, error: 'Missing email parameter' }
      };
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return {
        statusCode: 400,
        body: { success: false, error: 'Invalid email format' }
      };
    }

    // Step 3: Validate email matches token
    if (email !== client.email) {
      return {
        statusCode: 401,
        body: { success: false, error: 'Email does not match token' }
      };
    }

    // Step 4: Parse invoice from request body
    const invoice = req.body;
    if (!invoice || typeof invoice !== 'object') {
      return {
        statusCode: 400,
        body: { success: false, error: 'Invalid or missing invoice JSON' }
      };
    }

    console.log('[IRN] Invoice received, keys:', Object.keys(invoice));

   

    // Step 5: Get headers
    const u_clientId = getHeader(req, 'client-id');
    const u_clientSecret = getHeader(req, 'client-secret');
    const u_gstin = getHeader(req, 'gstin');
    const u_username = getHeader(req, 'username');
    const u_authToken = getHeader(req, 'auth-token');
    const ipAddress = getHeader(req, 'ip-address');

    if (!u_clientId || !u_clientSecret || !u_username || !u_authToken || !u_gstin || !ipAddress) {
      return {
        statusCode: 400,
        body: { success: false, error: 'Missing required headers' }
      };
    }

    if (u_username !== client.api_username || u_clientId !== client.api_key || u_clientSecret !== client.api_secret || u_gstin !== client.gstin) {
      return {
        statusCode: 401,
        body: { error: 'Invalid client credentials' }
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
        body: { success: false, error: 'Unable to read public key' }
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
      'ip-address': ipAddress || '',
      'username': username,
      'password': password,
      'txn': txn
    };

    console.log('[IRN-AUTH] Calling NIC Auth API');
    const authResponse = await axios.post(nicAuthUrl, { Data: encryptedAuthPayload }, {
      headers: authHeaders,
      timeout: 30000
    });

    const authData = authResponse.data;

    if (authData.Status !== 1) {
      return {
        statusCode: 500,
        body: { success: false, error: 'NIC auth failed', authResponse: authData }
      };
    }

    console.log('[IRN-AUTH] Auth successful');

    // Step 7: Decrypt SEK
    const sekBase64 = decryptSEK(authData.Data.Sek, appKeyBase64);
    if (!sekBase64) {
      return {
        statusCode: 500,
        body: { success: false, error: 'SEK decryption failed' }
      };
    }

    console.log('[IRN-AUTH] SEK decrypted');

    // Step 8: Validate AuthToken
    const authTokenFromNIC = authData.Data.AuthToken;
    if (!authTokenFromNIC || u_authToken !== authTokenFromNIC) {
      console.error('[IRN] AuthToken mismatch');
      return {
        statusCode: 401,
        body: { success: false, error: 'Invalid AuthToken' }
      };
    }

    console.log('[IRN-AUTH] AuthToken validated');

    // Step 9: Encrypt invoice data
    const invoiceJson = JSON.stringify(invoice);
    const encryptedInvoice = encryptData(invoiceJson, sekBase64);

    if (!encryptedInvoice) {
      return {
        statusCode: 500,
        body: { success: false, error: 'Invoice encryption failed' }
      };
    }

    console.log('[IRN] Invoice encrypted, length:', encryptedInvoice.length);

    // Step 10: Call NIC IRN endpoint
    const irnUrl = process.env.NIC_IRN_URL || 'https://einv1api.gstsandbox.nic.in/eicore/v1.03/Invoice';
    const irnHeaders = {
      'Content-Type': 'application/json',
      'client_id': clientId,
      'client_secret': clientSecret,
      'gstin': gstin || '',
      'user_name': username,
      'AuthToken': u_authToken
    };

    console.log('[IRN] Calling NIC IRN endpoint:', irnUrl);
    let irnResponse;
    try {
      irnResponse = await axios.post(irnUrl, { Data: encryptedInvoice }, {
        headers: irnHeaders,
        timeout: 30000
      });
    } catch (err) {
      console.error('[IRN] Error:', err.message);
      if (err.response) {
        console.error('[IRN] Response status:', err.response.status);
        console.error('[IRN] Response data:', err.response.data);
      }
      return {
        statusCode: err.response?.status || 500,
        body: {
          success: false,
          error: 'IRN API call failed: ' + err.message,
          errorDetails: err.response?.data?.ErrorDetails || null
        }
      };
    }

    const irnData = irnResponse.data;
    console.log('[IRN] Response status:', irnData.Status || irnData.status);

    // Step 11: Check response
    if ((irnData.Status !== 1 && irnData.status !== '1') || !irnData.Data) {
      console.log('[IRN] Response indicates failure');
      return {
        statusCode: 200,
        body: {
          success: false,
          error: 'IRN generation failed',
          errorDetails: irnData?.ErrorDetails || null,
          infoDtls: irnData?.InfoDtls || null,
          nicResponse: irnData
        }
      };
    }

    // Step 12: Decrypt IRN response
    console.log('[IRN] Decrypting response data');
    const decryptedResponse = decryptData(irnData.Data, sekBase64);

    if (!decryptedResponse) {
      return {
        statusCode: 500,
        body: { success: false, error: 'IRN response decryption failed' }
      };
    }

    console.log('[IRN] Decrypted response (first 200 chars):', decryptedResponse.substring(0, 200));

    let finalData = {};
    try {
      finalData = JSON.parse(decryptedResponse);
      console.log('[IRN] Successfully parsed IRN response');
    } catch (err) {
      console.error('[IRN] JSON parse error:', err.message);
      return {
        statusCode: 500,
        body: { success: false, error: 'Failed to parse IRN response: ' + err.message }
      };
    }

    return {
      statusCode: 200,
      body: {
        success: true,
        data: finalData
      }
    };
  } catch (err) {
    console.error('irnHandler error:', err.message, err.stack);
    return {
      statusCode: 500,
      body: { success: false, error: err.message }
    };
  }
}

module.exports = {
  irnHandler
};