const crypto = require('crypto');
const axios = require('axios');
const fs = require('fs');

/**
 * NIC e-Invoice Auth v1.04 - Node.js version
 *  Express middleware + handler
 */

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



// Get header value with lowercase conversion support
function getHeader(req, headerName) {
  return req.headers[headerName.toLowerCase()] || null;
}

// Decrypt SEK using AES-256-ECB
function decryptSEK(encryptedSekBase64, appKeyBase64) {
  try {
    const aesKey = Buffer.from(appKeyBase64, 'base64');

    if (aesKey.length !== 32) {
      throw new Error('Invalid AppKey length');
    }

    const encryptedSek = Buffer.from(encryptedSekBase64, 'base64');
    const decipher = crypto.createDecipher('aes-256-ecb', aesKey);
    let decrypted = decipher.update(encryptedSek, 'binary', 'hex');
    decrypted += decipher.final('hex');

    return Buffer.from(decrypted, 'hex').toString('base64');
  } catch (err) {
    console.error('SEK decryption error:', err.message);
    return null;
  }
}

// Main NIC Auth endpoint handler
async function nicAuthHandler(req, db) {
  try {
    // Step 1: Validate Bearer token
    const token = getBearerToken(req);
    if (!token) {
      return {
        statusCode: 401,
        body: { error: 'Unauthorized: Missing Bearer token' }
      };
    }

    // Step 2: Get client from database
    const clientData = await getClientByToken(db, token);
    if (!clientData) {
      return {
        statusCode: 401,
        body: { error: 'Unauthorized: Invalid or inactive token' }
      };
    }

    // Step 3: Validate email parameter
    // const email = req.query.email;
    const u_email = req.query.email;
    if (!u_email) {
      return {
        statusCode: 400,
        body: { error: 'Missing required parameter: email' }
      };
    }

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(u_email)) {
      return {
        statusCode: 400,
        body: { error: 'Invalid email format' }
      };
    }

    // Step 4: Validate email matches token
    if (u_email !== clientData.email) {
      return {
        statusCode: 401,
        body: { error: 'Email does not match token' }
      };
    }

    // Step 4: Get headers
    const u_clientId = getHeader(req, 'client-id');
    const u_clientSecret = getHeader(req, 'client-secret');
    const u_gstin = getHeader(req, 'gstin');
    const ipAddress = getHeader(req, 'ip-address');
    const u_username = getHeader(req, 'username');
    const u_password = getHeader(req, 'password');
    
    
    
    // Validate required headers
    if (!u_username ||!u_password ||!u_clientId || !u_clientSecret || !u_gstin || !ipAddress) {
      return {
        statusCode: 400,
        body: { 
          error: 'Missing required headers: client-id, client-secret, gstin, ip-address, username, password' 
        }
      }; 
    }
    
    if (u_username !== clientData.api_username ||u_password !== clientData.api_password ||u_clientId !== clientData.api_key || u_clientSecret !== clientData.api_secret || u_gstin !== clientData.gstin) {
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

    // Validate all required headers are present
    const requiredHeaders = {
      'client-id': u_clientId,
      'client-secret': u_clientSecret,
      gstin: u_gstin,
      'ip-address': ipAddress,
      username: u_username,
      password: u_password
    };

    for (const [headerName, headerValue] of Object.entries(requiredHeaders)) {
      if (!headerValue) {
        return {
          statusCode: 400,
          body: { error: `Missing header: ${headerName}` }
        };
      }
    }

    // Step 6: Generate AppKey (32 bytes)
    const appKeyBase64 = crypto.randomBytes(32).toString('base64');

    // Step 7: Prepare and encrypt payload
    const plainPayload = {
      UserName: username,
      Password: password,
      AppKey: appKeyBase64,
      ForceRefreshAccessToken: false
    };

    const jsonPayload = JSON.stringify(plainPayload);
    const base64Payload = Buffer.from(jsonPayload).toString('base64');

    // Step 8: Read public key and encrypt with RSA
    const publicKeyPath = process.env.NIC_PUBLIC_KEY_PATH || './keys/einv_sandbox.pem';
    let publicKeyContent;
    try {
      publicKeyContent = fs.readFileSync(publicKeyPath, 'utf8');
    } catch (err) {
      console.error('Public key read error:', err.message);
      return {
        statusCode: 500,
        body: { error: 'Unable to read public key' }
      };
    }

    let encryptedPayload;
    try {
      const encryptedBinary = crypto.publicEncrypt(
        {
          key: publicKeyContent,
          padding: crypto.constants.RSA_PKCS1_PADDING
        },
        Buffer.from(base64Payload)
      );
      encryptedPayload = encryptedBinary.toString('base64');
    } catch (err) {
      return {
        statusCode: 500,
        body: { error: 'RSA encryption failed: ' + err.message }
      };
    }

    // Step 9: Build request body
    const requestBody = {
      Data: encryptedPayload
    };

    // Step 10: Generate transaction ID
    const txn = crypto.randomBytes(16).toString('hex');

    // Step 11: Call NIC Auth API
    const nicAuthUrl = process.env.NIC_AUTH_URL || 'https://einv1api.gstsandbox.nic.in/eivital/v1.04/auth';

    const nicHeaders = {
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
    
    let nicResponse;
    try {
      nicResponse = await axios.post(nicAuthUrl, requestBody, {
        headers: nicHeaders,
        timeout: 30000
      });
    } catch (err) {
      console.error('NIC API call error:', err.message);
      return {
        statusCode: err.response?.status || 500,
        body: {
          error: 'NIC API call failed',
          message: err.message,
          nicStatus: err.response?.status
        }
      };
    }

    // Step 12: Process response
    const nicData = nicResponse.data;

    if (nicData.Status === 1) {
      let decryptedSek = null;
      if (nicData.Data && nicData.Data.Sek) {
        decryptedSek = decryptSEK(nicData.Data.Sek, appKeyBase64);
      }

      return {
        statusCode: 200,
        body: {
          irp: 'NIC1',
          data: {
            UserName: u_username,
            TokenExpiry: nicData.Data?.TokenExpiry || null,
            Sek: nicData.Data?.Sek || null,
            ClientId: clientId,
            AuthToken: nicData.Data?.AuthToken || null
          },
          status_cd: 'Success',
          status_desc: 'GSTR request succeeds',
          header: {
            ip_address: ipAddress,
            client_id: u_clientId,
            username: u_username,
            gstin: u_gstin,
            client_secret: u_clientSecret,
            password: u_password,
            gst_username: u_username,
            txn: txn
          }
        }
      };
    } else {
      return {
        statusCode: 200,
        body: {
          status_cd: 'Error',
          status_desc: 'NIC API returned error',
          nicResponse: nicData
        }
      };
    }
  } catch (err) {
    console.error('Auth handler error:', err.message);
    return {
      statusCode: 500,
      body: { error: 'Internal server error: ' + err.message }
    };
  }
}

module.exports = {
  getBearerToken,
  getClientByToken,
  nicAuthHandler
};
