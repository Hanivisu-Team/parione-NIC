const crypto = require('crypto');
const axios = require('axios');
const fs = require('fs');

/**
 * NIC e-Invoice Get Invoice by IRN v1.03 - Node.js
 * Retrieves invoice details by IRN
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

/* ----------------------- GET EWAY BILL BY IRN HANDLER ----------------------- */

async function getEwayBillByIrnHandler(req, db) {
  try {
    // Step 1: Bearer token validation
    const token = getBearerToken(req);
    if (!token) {
      return {
        statusCode: 401,
        body: { status_cd: '0', status_desc: 'Missing Bearer token' }
      };
    }

    const client = await getClientByToken(db, token);
    if (!client) {
      return {
        statusCode: 401,
        body: { status_cd: '0', status_desc: 'Invalid token' }
      };
    }

    // Step 2: Get IRN from query
    const irn = req.query.param1 || req.query.irn;
    const email = req.query.email;

    if (!irn || !email) {
      return {
        statusCode: 400,
        body: { status_cd: '0', status_desc: 'param1 (IRN) and email are required' }
      };
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return {
        statusCode: 400,
        body: { status_cd: '0', status_desc: 'Invalid email format' }
      };
    }

    // Step 3: Validate email matches token
    if (email !== client.email) {
      return {
        statusCode: 401,
        body: { status_cd: '0', status_desc: 'Email does not match token' }
      };
    }

    console.log('[GET-IRN] IRN requested:', irn);

    // Step 4: Get headers
    const u_clientId = getHeader(req, 'client-id');
    const u_clientSecret = getHeader(req, 'client-secret');
    const u_gstin = getHeader(req, 'gstin');
    const u_username = getHeader(req, 'username');
    const providedAuthToken = getHeader(req, 'auth-token');
    const ipAddress = getHeader(req, 'ip-address');

    if (!u_clientId || !u_clientSecret || !u_username || !u_gstin || !ipAddress || !providedAuthToken) {
      return {
        statusCode: 400,
        body: { status_cd: '0', status_desc: 'Missing required headers' }
      };
    }


    if (u_username !== client.api_username ||u_clientId !== client.api_key || u_clientSecret !== client.api_secret || u_gstin !== client.gstin) {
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

    // Step 5: NIC AUTH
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
        body: { status_cd: '0', status_desc: 'Unable to read public key' }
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

    console.log('[GET-IRN-AUTH] Calling NIC Auth API');
    const authResponse = await axios.post(nicAuthUrl, { Data: encryptedAuthPayload }, {
      headers: authHeaders,
      timeout: 30000
    });

    const authData = authResponse.data;

    if (authData.Status !== 1) {
      return {
        statusCode: 500,
        body: { status_cd: '0', status_desc: 'NIC auth failed', authResponse: authData }
      };
    }

    console.log('[GET-IRN-AUTH] Auth successful');

    // Step 6: Decrypt SEK
    const sekBase64 = decryptSEK(authData.Data.Sek, appKeyBase64);
    if (!sekBase64) {
      return {
        statusCode: 500,
        body: { status_cd: '0', status_desc: 'SEK decryption failed' }
      };
    }

    console.log('[GET-IRN-AUTH] SEK decrypted');

    // Step 7: Validate AuthToken
    const authTokenFromNIC = authData.Data.AuthToken;
    if (!authTokenFromNIC || providedAuthToken !== authTokenFromNIC) {
      console.error('[GET-IRN] AuthToken mismatch');
      return {
        statusCode: 401,
        body: { status_cd: '0', status_desc: 'Invalid AuthToken' }
      };
    }

    console.log('[GET-IRN-AUTH] AuthToken validated');

    // Step 8: Call NIC retrieve invoice by IRN endpoint
    const getIrnUrl = process.env.NIC_GET_IRN_URL || 'https://einv1api.gstsandbox.nic.in/eiewb/v1.03/ewaybill/irn/';
    const getIrnHeaders = {
      'Content-Type': 'application/json',
      'client_id': clientId,
      'client_secret': clientSecret,
      'gstin': gstin,
      'user_name': username,
      'AuthToken': providedAuthToken,
      'sek': sekBase64
    };

    console.log('[GET-IRN] Calling GET IRN endpoint:', getIrnUrl + irn);
    let getIrnResponse;
    try {
      getIrnResponse = await axios.get(getIrnUrl + encodeURIComponent(irn), {
        headers: getIrnHeaders,
        timeout: 30000
      });
    } catch (err) {
      console.error('[GET-IRN] Error:', err.message);
      if (err.response) {
        console.error('[GET-IRN] Response status:', err.response.status);
        console.error('[GET-IRN] Response data:', err.response.data);
      }
      return {
        statusCode: err.response?.status || 500,
        body: {
          status_cd: '0',
          status_desc: 'Get IRN API call failed: ' + err.message,
          errorDetails: err.response?.data?.ErrorDetails || null
        }
      };
    }

    const irnData = getIrnResponse.data;
    console.log('[GET-IRN] Response received');

    // Step 9: Check response
    if (!irnData || !irnData.Data) {
      console.log('[GET-IRN] No data in response');
      return {
        statusCode: 200,
        body: {
          status_cd: '0',
          status_desc: 'IRN not found or no data returned'
        }
      };
    }

    // Step 10: Decrypt invoice data
    console.log('[GET-IRN] Decrypting invoice data');
    const decryptedInvoice = decryptData(irnData.Data, sekBase64);

    if (!decryptedInvoice) {
      return {
        statusCode: 500,
        body: { status_cd: '0', status_desc: 'Invoice data decryption failed' }
      };
    }

    console.log('[GET-IRN] Decrypted data (first 200 chars):', decryptedInvoice.substring(0, 200));

    let plainInvoice = {};
    try {
      plainInvoice = JSON.parse(decryptedInvoice);
      console.log('[GET-IRN] Successfully parsed invoice data');
    } catch (err) {
      console.error('[GET-IRN] JSON parse error:', err.message);
      return {
        statusCode: 500,
        body: { status_cd: '0', status_desc: 'Failed to parse invoice data: ' + err.message }
      };
    }

    return {
      statusCode: 200,
      body: plainInvoice
    };
  } catch (err) {
    console.error('getIRNHandler error:', err.message, err.stack);
    return {
      statusCode: 500,
      body: { status_cd: '0', status_desc: err.message }
    };
  }
}

module.exports = {
  getEwayBillByIrnHandler
};