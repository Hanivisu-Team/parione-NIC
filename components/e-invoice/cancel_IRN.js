const crypto = require('crypto');
const axios = require('axios');
const fs = require('fs');

/**
 * NIC e-Invoice IRN Cancellation v1.03 - Node.js
 * Matches PHP implementation exactly
 * Endpoint: /eicore/v1.03/Invoice/Cancel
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

/* ----------------------- IRN CANCELLATION HANDLER ------------------------- */

async function cancelIRNHandler(req, db) {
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

    // Step 4: Parse cancel-irn payload from request body
    let cancelPayload = req.body;
    if (typeof cancelPayload === 'string') {
      try {
        cancelPayload = JSON.parse(cancelPayload);
      } catch (err) {
        return {
          statusCode: 400,
          body: { irp: 'NIC1', status_cd: '0', status_desc: 'Invalid JSON payload' }
        };
      }
    }

    if (!cancelPayload || typeof cancelPayload !== 'object') {
      return {
        statusCode: 400,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Invalid JSON payload' }
      };
    }

    // Validate required cancel-irn fields (from NIC spec + PHP implementation)
    if (!cancelPayload.Irn || !cancelPayload.CnlRsn) {
      return {
        statusCode: 400,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Missing required fields: Irn and CnlRsn (1-4)' }
      };
    }

    // Validate Irn format (must be 64 character hex string)
    if (!/^[a-fA-F0-9]{64}$/.test(cancelPayload.Irn)) {
      return {
        statusCode: 400,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Invalid Irn format: must be 64-character hexadecimal string' }
      };
    }

    // Validate CnlRsn format (must be exactly one character: 1, 2, 3, or 4)
    if (!/^[1-4]$/.test(String(cancelPayload.CnlRsn).trim())) {
      return {
        statusCode: 400,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Invalid CnlRsn (Cancel Reason): must be "1" (Duplicate), "2" (Data Error), "3" (Order Cancelled), or "4" (Others)' }
      };
    }

    console.log('[CANCEL-IRN] Payload received, Irn:', cancelPayload.Irn.substring(0, 16) + '..., CnlRsn:', cancelPayload.CnlRsn);

    // Step 5: Get headers
    const u_clientId = getHeader(req, 'client-id');
    const u_clientSecret = getHeader(req, 'client-secret');
    const u_gstinHeader = getHeader(req, 'gstin');
    const u_username = getHeader(req, 'username');
    const providedAuthToken = getHeader(req, 'auth-token');
    const ipAddress = getHeader(req, 'ip-address');

    if (!u_clientId || !u_clientSecret || !u_username || !providedAuthToken || !ipAddress || !u_gstinHeader) {
      return {
        statusCode: 400,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Missing required headers' }
      };
    }

    if (u_username !== client.api_username ||u_clientId !== client.api_key || u_clientSecret !== client.api_secret || u_gstinHeader !== client.gstin) {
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
      'client_id': clientId,
      'client_secret': clientSecret,
      'gstin': gstin,
      'ip-address': ipAddress,
      'username': username,
      'password': password,
      'txn': txn
    };

    console.log('[CANCEL-IRN-AUTH] Calling NIC Auth API');
    const authResponse = await axios.post(nicAuthUrl, { Data: encryptedAuthPayload }, {
      headers: authHeaders,
      timeout: 30000
    });

    const authData = authResponse.data || {};
    const authStatus = authData.Status ?? authData.status;

    if (!authStatus || authStatus !== 1) {
      return {
        statusCode: 500,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'NIC authentication failed' }
      };
    }

    console.log('[CANCEL-IRN-AUTH] Auth successful');

    // Step 7: Decrypt SEK
    const sekEncrypted = authData?.Data?.Sek ?? authData?.Data?.sek ?? null;
    if (!sekEncrypted) {
      return {
        statusCode: 500,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'SEK not found in auth response' }
      };
    }
    const sekBase64 = decryptSEK(sekEncrypted, appKeyBase64);
    if (!sekBase64) {
      return {
        statusCode: 500,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'SEK decryption failed' }
      };
    }

    console.log('[CANCEL-IRN-AUTH] SEK decrypted');

    // Step 8: Validate AuthToken
    const authTokenFromNIC = authData?.Data?.AuthToken ?? null;
    if (!authTokenFromNIC || providedAuthToken !== authTokenFromNIC) {
      console.error('[CANCEL-IRN] AuthToken mismatch');
      return {
        statusCode: 401,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Invalid AuthToken' }
      };
    }

    console.log('[CANCEL-IRN-AUTH] AuthToken validated');

    // Step 9: Encrypt cancel-irn payload with required fields
    // Per NIC spec + PHP implementation: Irn, CnlRsn (required), CnlRem (optional)
    const encryptPayload = {
      Irn: cancelPayload.Irn,
      CnlRsn: cancelPayload.CnlRsn,
      CnlRem: cancelPayload.CnlRem || ''
    };
    const payloadJson = JSON.stringify(encryptPayload);
    const encryptedPayload = encryptData(payloadJson, sekBase64);

    if (!encryptedPayload) {
      return {
        statusCode: 500,
        body: { irp: 'NIC1', status_cd: '0', status_desc: 'Payload encryption failed' }
      };
    }

    console.log('[CANCEL-IRN] Payload encrypted, length:', encryptedPayload.length);

    // Step 10: Call NIC Cancel-IRN endpoint
    // EXACT PATH FROM PHP: /eicore/v1.03/Invoice/Cancel
    const cancelUrl = process.env.NIC_CANCEL_URL || 'https://einv1api.gstsandbox.nic.in/eicore/v1.03/Invoice/Cancel';
    const cancelHeaders = {
      'Content-Type': 'application/json',
      'client_id': clientId,
      'client_secret': clientSecret,
      'gstin': gstin,
      'user_name': username,
      'AuthToken': providedAuthToken
    };

    console.log('[CANCEL-IRN] Endpoint URL:', cancelUrl);
    console.log('[CANCEL-IRN] Request headers:', JSON.stringify(cancelHeaders, null, 2));
    console.log('[CANCEL-IRN] Encrypted payload length:', encryptedPayload.length);

    let cancelResponse;
    try {
      cancelResponse = await axios.post(cancelUrl, { Data: encryptedPayload }, {
        headers: cancelHeaders,
        timeout: 30000
      });
    } catch (err) {
      console.error('[CANCEL-IRN] Error:', err.message);
      if (err.response) {
        console.error('[CANCEL-IRN] Response status:', err.response.status);
        console.error('[CANCEL-IRN] Response headers:', JSON.stringify(err.response.headers, null, 2));
        console.error('[CANCEL-IRN] Response data:', err.response.data);
      } else {
        console.error('[CANCEL-IRN] No response object, network/timeout error');
      }
      return {
        statusCode: err.response?.status || 500,
        body: {
          irp: 'NIC1',
          status_cd: '0',
          status_desc: 'Cancel-IRN API call failed: ' + err.message
        }
      };
    }

    const cancelResp = cancelResponse.data || {};
    // PHP code checks for uppercase Status and Data
    const cancelStatus = cancelResp.Status ?? cancelResp.status;
    console.log('[CANCEL-IRN] Response Status:', cancelStatus);

    // Step 11: Check response (PHP checks: if (!isset($responseArr['Status']) || $responseArr['Status'] != 1))
    if (!cancelStatus || cancelStatus !== 1) {
      console.log('[CANCEL-IRN] Response indicates failure');
      const errorMsg = cancelResp?.ErrorDetails?.[0]?.ErrorMessage || cancelResp?.error || 'Unknown NIC error';
      return {
        statusCode: 200,
        body: {
          irp: 'NIC1',
          status_cd: '0',
          status_desc: errorMsg
        }
      };
    }

    // Step 12: Decrypt cancel-irn response
    // PHP code uses: $responseArr['Data']
    const encryptedData = cancelResp.Data || cancelResp.data;
    if (!encryptedData) {
      return {
        statusCode: 500,
        body: {
          irp: 'NIC1',
          status_cd: '0',
          status_desc: 'No encrypted data in cancel-irn response'
        }
      };
    }

    console.log('[CANCEL-IRN] Decrypting response data');
    const decryptedResponse = decryptData(encryptedData, sekBase64);

    if (!decryptedResponse) {
      return {
        statusCode: 500,
        body: {
          irp: 'NIC1',
          status_cd: '0',
          status_desc: 'Cancel-IRN response decryption failed'
        }
      };
    }

    console.log('[CANCEL-IRN] Decrypted response (first 200 chars):', decryptedResponse.substring(0, 200));

    let plainData = {};
    try {
      plainData = JSON.parse(decryptedResponse);
      console.log('[CANCEL-IRN] Successfully parsed cancel-irn response');
    } catch (err) {
      console.error('[CANCEL-IRN] JSON parse error:', err.message);
      return {
        statusCode: 500,
        body: {
          irp: 'NIC1',
          status_cd: '0',
          status_desc: 'Failed to parse cancel-irn response: ' + err.message
        }
      };
    }

    // Step 13: Format standardized response - matching PHP format
    return {
      statusCode: 200,
      body: {
        irp: 'NIC1',
        data: {
          Irn: plainData?.Irn || null,
          CancelDate: plainData?.CancelDate || null
        },
        status_cd: '1',
        status_desc: 'GSTR request succeeds'
      }
    };
  } catch (err) {
    console.error('[CANCEL-IRN] Handler error:', err.message, err.stack);
    return {
      statusCode: 500,
      body: { irp: 'NIC1', status_cd: '0', status_desc: err.message }
    };
  }
}

module.exports = {
 cancelIRNHandler
};
