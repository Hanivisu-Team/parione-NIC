const crypto = require('crypto');
const axios = require('axios');
const fs = require('fs');

/**
 * NIC e-Invoice GET GST Details v1.04 - Node.js
 * Express middleware + handler
 */

/* ----------------------------- Helper Utils ----------------------------- */

// Extract Bearer token from Authorization header
function getBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7);
  }
  return null;
}

// Validate token against database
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

// Get header value (case-insensitive)
function getHeader(req, headerName) {
  return req.headers[headerName.toLowerCase()] || null;
}

/* --------------------------- Cryptography Utils -------------------------- */

// Decrypt SEK using AES-256-ECB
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

// Decrypt API response data using SEK
function decryptData(encryptedDataBase64, base64Sek) {
  try {
    const key = Buffer.from(base64Sek, 'base64');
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

/* -------------------------- NIC AUTH HANDLER ----------------------------- */

async function nicAuthHandler(req, db) {
  try {
    // Step 1: Bearer Token
    const token = getBearerToken(req);
    if (!token) {
      return {
        statusCode: 401,
        body: { error: 'Unauthorized: Missing Bearer token' }
      };
    }

    // Step 2: Client validation
    const client = await getClientByToken(db, token);
    if (!client) {
      return {
        statusCode: 401,
        body: { error: 'Unauthorized: Invalid token or inactive client' }
      };
    }

    // Step 3: Query params
    const email = req.query.email;
    const searchGstin = req.query.search_gstin || 'false';

    if (!email || !searchGstin) {
      return {
        statusCode: 400,
        body: { error: 'Bad Request: Missing email or GSTIN parameter' }
      };
    }

    if (email !== client.email) {
      return {
        statusCode: 401,
        body: { error: 'Email does not match token' }
      };
    }

    //original Nic credentials for testing
    const clientId = 'AARFB29ERP2LWJX';
    const clientSecret = 'vB0Ppd4J8XLl2zFfTthN';
    const gstin = '29AARFB4347G000';
    const username = 'Bluefox';
    const password = 'Bluefox@123'; 

    // Step 4: Headers
    const u_clientId = getHeader(req, 'client-id');
    const u_clientSecret = getHeader(req, 'client-secret');
    const u_gstin = getHeader(req, 'gstin');
    const authToken = getHeader(req, 'auth-token');
    const ipAddress = getHeader(req, 'ip-address');
    const u_username = getHeader(req, 'username');

    // Validate required headers
    if (!u_username ||!u_clientId || !u_clientSecret || !u_gstin || !ipAddress || !authToken) {
      return {
        statusCode: 400,
        body: { 
          error: 'Missing required headers: client-id, client-secret, gstin, ip-address, username, password' 
        }
      }; 
    }
    
    if (u_username !== client.api_username ||u_clientId !== client.api_key || u_clientSecret !== client.api_secret || u_gstin !== client.gstin) {
      return {
        statusCode: 401,
        body: { error: 'Invalid client credentials' }
      };
    }




    const requiredHeaders = {
      'client-id': clientId,
      'client-secret': clientSecret,
      gstin,
      'auth-token': authToken,
      'ip-address': ipAddress,
      username,
      password
    };

    for (const [key, value] of Object.entries(requiredHeaders)) {
      if (!value) {
        return {
          statusCode: 400,
          body: { error: `Bad Request: Missing required header '${key}'` }
        };
      }
    }

    // Step 5: Generate AppKey
    const appKeyBase64 = crypto.randomBytes(32).toString('base64');

    // Step 6: Prepare payload
    const payload = {
      UserName: username,
      Password: password,
      AppKey: appKeyBase64,
      ForceRefreshAccessToken: false
    };

    const payloadBase64 = Buffer.from(JSON.stringify(payload)).toString('base64');

    // Step 7: Encrypt payload using NIC public key
    const publicKeyPath =
      process.env.NIC_PUBLIC_KEY_PATH || './keys/einv_sandbox.pem';

    const publicKey = fs.readFileSync(publicKeyPath, 'utf8');

    const encryptedPayload = crypto
      .publicEncrypt(
        { key: publicKey, padding: crypto.constants.RSA_PKCS1_PADDING },
        Buffer.from(payloadBase64)
      )
      .toString('base64');

    // Step 8: Call NIC Auth API
    const txn = crypto.randomBytes(16).toString('hex');
    const nicAuthUrl =
      process.env.NIC_AUTH_URL ||
      'https://einv1api.gstsandbox.nic.in/eivital/v1.04/auth';

    const nicHeaders = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'client-id': clientId,
      'client-secret': clientSecret,
      gstin,
      'auth-token': authToken,
      'ip-address': ipAddress,
      username,
      password,
      txn
    };

    const nicResponse = await axios.post(
      nicAuthUrl,
      { Data: encryptedPayload },
      { headers: nicHeaders, timeout: 30000 }
    );

    return {
      statusCode: 200,
      body: nicResponse.data
    };
  } catch (err) {
    console.error('NIC Auth error:', err.message);
    return {
      statusCode: 500,
      body: { error: 'Internal server error' }
    };
  }
}

/* ------------------------ FULL GSTIN HANDLER ----------------------------- */

async function getGstHandler(req, db) {
  try {
    // Bearer validation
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

    // Params
    const searchGstin = req.query.param1 || req.query.gstin;
    const email = req.query.email;

    if (!searchGstin || !email) {
      return {
        statusCode: 400,
        body: { status_cd: '0', status_desc: 'GSTIN and email required' }
      };
    }

    if (email !== client.email) {
      return {
        statusCode: 401,
        body: { status_cd: '0', status_desc: 'Email mismatch' }
      };
    }

    // Headers
    const u_clientId = getHeader(req, 'client-id');
    const u_clientSecret = getHeader(req, 'client-secret');
    const u_gstin = getHeader(req, 'gstin');
    const providedAuthToken = getHeader(req, 'auth-token');
    const ipAddress = getHeader(req, 'ip-address');
    const u_username = getHeader(req, 'username');

    // Validate required headers
    if (!u_username ||!u_clientId || !u_clientSecret || !u_gstin || !ipAddress ||  !providedAuthToken) {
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

    // Step 1: NIC AUTH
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
      'auth-token': providedAuthToken,
      'ip-address': ipAddress,
      'username': username,
      'password': password,
      'txn': txn
    };

    console.log('[AUTH] Calling NIC Auth API at:', nicAuthUrl);
    const authResponse = await axios.post(nicAuthUrl, { Data: encryptedAuthPayload }, { headers: authHeaders, timeout: 30000 });
    const authData = authResponse.data;

    console.log('[AUTH] Response Status:', authData.Status);

    if (authData.Status !== 1) {
      return {
        statusCode: 200,
        body: {
          irp: 'NIC1',
          data: [],
          status_cd: '0',
          status_desc: 'NIC auth failed',
          authResponse: authData
        }
      };
    }

    // Step 2: Decrypt SEK
    const decryptedSekBase64 = decryptSEK(authData.Data.Sek, appKeyBase64);
    if (!decryptedSekBase64) {
      return {
        statusCode: 500,
        body: { status_cd: '0', status_desc: 'SEK decryption failed' }
      };
    }

    console.log('[AUTH] SEK decrypted successfully');

    // Step 3: Validate AuthToken
    const authTokenFromNIC = authData.Data.AuthToken;
    if (!authTokenFromNIC || providedAuthToken !== authTokenFromNIC) {
      console.error('[AUTH] AuthToken mismatch. Provided:', providedAuthToken, 'From NIC:', authTokenFromNIC);
      return {
        statusCode: 401,
        body: { status_cd: '0', status_desc: 'Invalid AuthToken' }
      };
    }

    console.log('[AUTH] AuthToken validated');

    // Step 4: Call GSTIN endpoint
    const gstinUrl = process.env.NIC_GSTIN_URL || 'https://einv1api.gstsandbox.nic.in/eivital/v1.04/Master/gstin/';
    const gstHeaders = {
      'Content-Type': 'application/json',
      'client_id': clientId,
      'client_secret': clientSecret,
      'Gstin': gstin,
      'user_name': username,
      'AuthToken': providedAuthToken
    };

    console.log('[GSTIN] Calling GSTIN endpoint:', gstinUrl + searchGstin);
    let gstResponse;
    try {
      gstResponse = await axios.get(gstinUrl + encodeURIComponent(searchGstin), { headers: gstHeaders, timeout: 30000 });
    } catch (err) {
      console.error('[GSTIN] Error:', err.message);
      if (err.response) {
        console.error('[GSTIN] Response status:', err.response.status);
        console.error('[GSTIN] Response data:', err.response.data);
      }
      return {
        statusCode: err.response?.status || 500,
        body: {
          status_cd: '0',
          status_desc: 'GSTIN API call failed: ' + err.message,
          errorDetails: err.response?.data?.ErrorDetails || null
        }
      };
    }

    const gstData = gstResponse.data;
    console.log('[GSTIN] Response status field:', gstData.status || gstData.Status);

    // Step 5: Check response status
    if ((gstData.status !== '1' && gstData.Status !== 1) || !gstData.Data) {
      console.log('[GSTIN] Response indicates failure or no data:', gstData);
      return {
        statusCode: 200,
        body: {
          irp: 'NIC1',
          data: [],
          status_cd: '0',
          status_desc: 'GSTIN lookup failed',
          errorDetails: gstData?.ErrorDetails || null,
          infoDtls: gstData?.InfoDtls || null
        }
      };
    }

    // Step 6: Decrypt GSTIN data
    console.log('[GSTIN] Encrypted Data length:', gstData.Data?.length || 0);
    const decryptedGstData = decryptData(gstData.Data, decryptedSekBase64);
    
    if (!decryptedGstData) {
      console.error('[GSTIN] Decryption returned null');
      return {
        statusCode: 500,
        body: { status_cd: '0', status_desc: 'GSTIN data decryption failed' }
      };
    }

    console.log('[GSTIN] Decrypted data (first 200 chars):', decryptedGstData.substring(0, 200));

    let plainData = [];
    try {
      plainData = JSON.parse(decryptedGstData);
      console.log('[GSTIN] Successfully parsed decrypted data');
    } catch (err) {
      console.error('[GSTIN] JSON parse error:', err.message);
      return {
        statusCode: 500,
        body: { status_cd: '0', status_desc: 'Failed to parse GSTIN data: ' + err.message }
      };
    }

    return {
      statusCode: 200,
      body: {
        irp: 'NIC1',
        data: plainData,
        status_cd: '1',
        status_desc: 'GSTR request succeeds'
      }
    };
  } catch (err) {
    console.error('getGstHandler error:', err.message);
    return {
      statusCode: 500,
      body: { status_cd: '0', status_desc: err.message }
    };
  }
}

module.exports = {
  getGstHandler
};
