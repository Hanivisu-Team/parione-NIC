const crypto = require('crypto');
const axios = require('axios');
const fs = require('fs');

/**
 * NIC e-Waybill Authentication v1.03 - Node.js
 * Matches PHP implementation exactly
 * Endpoint: https://ewb1api.gstsandbox.nic.in/ewaybillapi/v1.03/Auth
 */

/* ========================= GET AUTHORIZATION HEADER ========================= */

function getBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7);
  }
  return null;
}

/* ========================= GET CLIENT BY TOKEN ========================= */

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

/* ========================= GET HEADER CASE-INSENSITIVE ========================= */

function getHeader(req, headerName) {
  return req.headers[headerName.toLowerCase()] || null;
}

/* ========================= DECRYPT SEK ========================= */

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

/* ========================= E-WAYBILL AUTH HANDLER ========================= */

async function ewbAuthHandler(req, db) {
  try {
    // Step 1: Check Bearer token
    const token = getBearerToken(req);
    if (!token) {
      return {
        statusCode: 401,
        body: { error: 'Unauthorized: Missing Bearer token' }
      };
    }

    const clientData = await getClientByToken(db, token);
    if (!clientData) {
      return {
        statusCode: 401,
        body: { error: 'Unauthorized: Invalid or inactive token' }
      };
    }

    // Step 2: Get query parameters
    const u_email = req.query.email;
    const u_username = req.query.username;
    const u_password = req.query.password;
    console.log('[EWB-AUTH] Received query params:', { u_email, u_username, u_password });

    if (!u_email || !u_username || !u_password) {
      return {
        statusCode: 400,
        body: { error: 'Missing required parameters: email, username, password' }
      };
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(u_email)) {
      return {
        statusCode: 400,
        body: { error: 'Invalid email format' }
      };
    }

    // Step 3: Validate email matches token
    if (u_email !== clientData.email || u_username !== clientData.api_username || u_password !== clientData.api_password) {
      return {
        statusCode: 401,
        body: { error: 'Invalid email, username, or password' }
      };
    }

    // Step 4: Get headers
    const u_clientId = getHeader(req, 'client-id');
    const u_clientSecret = getHeader(req, 'client-secret');
    const u_gstin = getHeader(req, 'gstin');
    const ipAddress = getHeader(req, 'ip-address');
    
    
    // Validate required headers
    if (!u_clientId || !u_clientSecret || !u_gstin || !ipAddress) {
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


    //original Nic credentials for testing
    const clientId = 'AARFB29ERP2LWJX';
    const clientSecret = 'vB0Ppd4J8XLl2zFfTthN';
    const gstin = '29AARFB4347G000';
    const username = 'Bluefox';
    const password = 'Bluefox@123';   

    // Step 5: Generate 32-byte AppKey
    const appKeyBinary = crypto.randomBytes(32);
    const appKeyBase64 = appKeyBinary.toString('base64');

    // Step 6: Create auth payload (PHP structure)
    const authPayload = {
      action: 'ACCESSTOKEN',
      username: username,
      password: password,
      app_key: appKeyBase64
    };

    const jsonPayload = JSON.stringify(authPayload);
    const base64Payload = Buffer.from(jsonPayload).toString('base64');

    // Step 7: Load public key
    const publicKeyPath = process.env.EWB_PUBLIC_KEY_PATH || './keys/ewaybill_sandbox.pem';
    let publicKey;
    try {
      publicKey = fs.readFileSync(publicKeyPath, 'utf8');
    } catch (err) {
      console.error('Public key read error:', err.message);
      return {
        statusCode: 500,
        body: { error: 'Unable to read public key for e-waybill' }
      };
    }

    // Step 8: RSA encrypt
    let encryptedData;
    try {
      encryptedData = crypto.publicEncrypt(
        { key: publicKey, padding: crypto.constants.RSA_PKCS1_PADDING },
        Buffer.from(base64Payload)
      );
    } catch (err) {
      console.error('RSA encryption error:', err.message);
      return {
        statusCode: 500,
        body: { error: 'RSA encryption failed' }
      };
    }

    const finalEncryptedData = encryptedData.toString('base64');

    // Step 9: Prepare request
    const authUrl = process.env.EWB_AUTH_URL || 'https://ewb1api.gstsandbox.nic.in/ewaybillapi/v1.03/Auth';
    const requestBody = { Data: finalEncryptedData };
    const headers = {
      'Content-Type': 'application/json',
      'client-id': clientId,
      'client-secret': clientSecret,
      'gstin': gstin
    };

    console.log('[EWB-AUTH] Calling NIC e-Waybill Auth API');
    
    // Step 10: Call NIC Auth API
    let authResponse;
    try {
      authResponse = await axios.post(authUrl, requestBody, {
        headers: headers,
        timeout: 30000
      });
    } catch (err) {
      console.error('[EWB-AUTH] Error:', err.message);
      if (err.response) {
        console.error('[EWB-AUTH] Response status:', err.response.status);
        console.error('[EWB-AUTH] Response data:', err.response.data);
      }
      return {
        statusCode: err.response?.status || 500,
        body: { error: 'EWB Auth API call failed: ' + err.message }
      };
    }

    const nicResponse = authResponse.data || {};
    const nicStatus = nicResponse.status ?? nicResponse.Status;

    // console.log('[EWB-AUTH] Response status:', nicStatus);

    // // Step 11: Check response
    // if (!nicStatus || nicStatus !== 1) {
    //   console.log('[EWB-AUTH] Authentication failed');
    //   return {
    //     statusCode: 200,
    //     body: {
    //       status_cd: nicStatus || 0,
    //       status_desc: 'Authentication succefully',
    //       raw: nicResponse
    //     }
    //   };
    // }


    // Step 12: Decrypt SEK
    const encryptedSek = nicResponse.sek ?? nicResponse.Sek;
    if (!encryptedSek) {
      return {
        statusCode: 500,
        body: { error: 'SEK not found in auth response' }
      };
    }

    const decryptedSekBase64 = decryptSEK(encryptedSek, appKeyBase64);
    if (!decryptedSekBase64) {
      return {
        statusCode: 500,
        body: { error: 'SEK decryption failed' }
      };
    }

    console.log('[EWB-AUTH] SEK decrypted successfully');

    // Step 13: Return formatted response matching PHP
    return {
      statusCode: 200,
      body: {
        status_cd: nicStatus,
        client_id: clientId,
        status_desc: 'If authentication succeeds',
        raw_response: nicResponse,
        header: {
          ip_address: ipAddress,
          client_id: u_clientId,
          gstin: u_gstin,
          client_secret: u_clientSecret,
          username: u_username,
          txn: null
        }        
      }
    };
  } catch (err) {
    console.error('[EWB-AUTH] Handler error:', err.message, err.stack);
    return {
      statusCode: 500,
      body: { error: err.message }
    };
  }
}

module.exports = {
  ewbAuthHandler
};
