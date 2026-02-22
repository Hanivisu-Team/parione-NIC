const express = require('express');   // Web framework for Node.js
// const dotenv = require('dotenv');  // Moved dotenv import to top of index.js to ensure environment variables are loaded before any other module
const cors = require('cors');         // Enable CORS for all routes
require('dotenv').config();           // Load environment variables from .env file
const db = require('./db');           // Database module (MySQL or PostgreSQL based on configuration)


// ===== E-Invoice =====
const { nicAuthHandler }          = require('./components/e-invoice/auth');
const { getGstHandler }           = require('./components/e-invoice/get_gst');
const { irnHandler }              = require('./components/e-invoice/IRN');
const { getIRNHandler }           = require('./components/e-invoice/get_IRN');
const { cancelIRNHandler }        = require('./components/e-invoice/cancel_IRN');
const { ebwHandler }              = require('./components/e-invoice/generate_ewb');
const { getEwayBillByIrnHandler } = require('./components/e-invoice/get_ewb');
const { cancelEwayBillHandler }   = require('./components/e-invoice/cancel_ewb');

// ===== E-Waybill =====
const { ewbAuthHandler }               = require('./components/e-waybill/auth');
const { genewaybillHandler }           = require('./components/e-waybill/genewaybill');
const { vehewbHandler }                = require('./components/e-waybill/vehewb');
const { consolidatedEwbHandler }       = require('./components/e-waybill/consolidated_EWB');
const { cancelewbHandler }             = require('./components/e-waybill/cancelEwb');
const { rejectewbHandler }             = require('./components/e-waybill/rejectEwb');
const { updateTranspoterewbHandler }   = require('./components/e-waybill/updateTransport');
const { extendValidityHandler }        = require('./components/e-waybill/extendValidity');
const {reGenConsolidateHandler }       = require('./components/e-waybill/regeneration_consolidate');
const { getEwbHandler }                = require('./components/e-waybill/getgstdetails');
const { getOtherPartyHandler }         = require('./components/e-waybill/getOtherParty');
const { getConsolidateHandler }        = require('./components/e-waybill/get_consolidate_EWB');
const { getGstEwbHandler }             = require('./components/e-waybill/get_gst_EWB');
const { getTransinEwbHandler }         = require('./components/e-waybill/get_transin_details');
const { getErrorHandler }              = require('./components/e-waybill/get_error_list');
const { getHsnCodeHandler }            = require('./components/e-waybill/get_hsncode');
const { intiateMultiVehicleHandler }   = require('./components/e-waybill/intiate_multi_vehicle');
const { addMultiVehicleHandler }       = require('./components/e-waybill/add_multi_vehicle');
const { changeMultiVehicleHandler }    = require('./components/e-waybill/change_multi_vehicle');
const { GetConsignerHandler }          = require('./components/e-waybill/GetEwayBillGeneratedByConsigner');
const { GetTransporterByStateHandler } = require('./components/e-waybill/GetEwayBillsForTransporterByState');
const { GetEwbByDateHandler }          = require('./components/e-waybill/GetEwayBillsByDate');
const { GetRejectByOtherHandler }      = require('./components/e-waybill/GetEwayBillsRejectedByOthers');
const { GetTransproterByDateHandler}   = require('./components/e-waybill/GetEwayBillsForTransporter');
const { TransporterGstinHandler }      = require('./components/e-waybill/GetEwayBillsForTransporterByGstin');
const { transporterAssignedHandler }   = require('./components/e-waybill/TransporterassignedDate');


// ===== Login =====
const { loginHandler, verifyToken } = require('./components/login');
const { registerHandler, generateClientId, generateClientSecret, isValidEmail, isValidGSTIN } = require('./components/register');

//dotenv.config(); // Load environment variables from .env file

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static('frontend'));

// Metrics route
const metricsRouter = require('./routes/metrics');
app.use('/api/metrics', metricsRouter);

// Helper to normalize handler results which may use `status` or `statusCode`
function sendResult(res, result) {
  const status = (result && (result.status || result.statusCode)) || 200;
  const body = (result && (result.body !== undefined ? result.body : (result.message !== undefined ? { message: result.message } : result))) || {};
  return res.status(status).json(body);
}

const PORT = process.env.PORT || 3000;
//const USE_MYSQL = (process.env.USE_MYSQL || 'false').toLowerCase() === 'true';

// Initialize database connection
// let db;
// if (USE_MYSQL) {
//   try {
//     db = require('./db');
//     console.log('MySQL enabled: using database', process.env.DB_DATABASE);
//   } catch (err) {
//     console.error('Failed to load db module:', err.message);
//     process.exit(1);
//   }
// }

app.get('/alldetails/', (req, res) => {
  res.json({ 
    status: 'ok', 
    version: '1.0.0',
    database: process.env.DB_NAME || 'not configured',
    endpoints: {
      Loginendpoints: [
        'POST /api/login - Login with email and password to get token',
        'POST /api/register - Register a new client account'
        // 'GET /api/clients - Get all clients (requires token)',
        // 'GET /api/clients/:id - Get client by ID (requires token)',
        // 'POST /api/clients - Create client (requires token)',
        // 'PUT /api/clients/:id - Update client (requires token)',
        // 'DELETE /api/clients/:id - Delete client (requires token)',
        // 'GET /api/logs - Get logs (requires token)',
        // 'GET /api/logs?client_id=X - Get logs by client_id (requires token)',
        // 'POST /api/logs - Create log entry (requires token)',
        // 'DELETE /api/logs/:id - Delete log (requires token)'
      ],
      EInovoice: [
        'POST /api/login - Login with email and password to get token',
        'POST /api/auth - NIC e-Invoice authentication (requires token)',      
        'GET  /api/gst - Get GST details (requires token)',
        'GET  /api/irn - Get invoice by IRN (requires token)',
        'POST /api/irn - Generate IRN for invoice (requires token)',
        'POST /api/cancelirn - Cancel IRN for invoice (requires token)',
        'POST /api/ebw - Generate Eway Bill (requires token)',
        'GET  /api/ewaybyirn - Get Eway Bill by IRN (requires token)',
        'post /api/cancelebw - Cancel Eway Bill (requires token)'        
      ],
      EWayBill: [
        'POST /api/ewb-auth - NIC e-Waybill authentication (requires token)',
        'POST /api/ewb - Generate Eway Bill (requires token)',
        'POST /api/vehewb - Update vehicle number for Eway Bill (requires token)',
        'POST /api/consolidateEwb - Consolidate Eway Bill (requires token)',
        'POST /api/canceleewb - cancel Eway Bill  in one step (requires token)',
        'post /api/rejectewb - Reject Eway Bill (requires token)',
        'POST /api/updatetransportewb - Update transporter details for Eway Bill (requires token)',
        'POST /api/extendvalidityewb - Extend validity of Eway Bill (requires token)',
        'POST /api/regenerateconsolidateewb - Regenerate and Consolidate Eway Bill (requires token)',
        'GET  /api/getewb - Get E-way Bill GST details using GSTIN or email (requires token)',
        'GET  /api/getotherparty - Get other party details for Eway Bill using email and EWB number (requires token)',
        'GET  /api/getconsolidate - Get consolidated Eway Bill details using email and tripSheetNo (requires token)',
        'GET  /api/gstewb - Get GST details for Eway Bill using GSTIN or email (requires token)',
        'GET  /api/gettransin - Get transporter details for Eway Bill using email and trn_no (requires token)',
        'GET  /api/geterrorlist - Get error list for Eway Bill using email and trn_no (requires token)',
        'GET  /api/gethsncode - Get HSN code details for Eway Bill using email and hsncode (requires token)',
        'POST /api/intiateMultiVehicle - Intiate multi vehicle movement for Eway Bill (requires token)',
        'POST /api/addMultiVehicle - Add vehicle details for multi vehicle movement (requires token)',
        'POST /api/changeMultiVehicle - Change vehicle details for multi vehicle movement (requires token)',
        'GET  /api/getconsigner - Get Eway Bill details generated by consigner using email, docType and docNo (requires token)',
        'GET  /api/gettransporterbyState - Get Eway Bills for transporter by state using email, date and stateCode (requires token)',
        'GET  /api/getewbbydate - Get Eway Bills for transporter by date using email and date (requires token)',
        'GET  /api/getrejectbyother - Get Eway Bills rejected by others using email and date (requires token)',
        'GET  /api/getewbtransproterbydate - Get Eway Bills for transporter by date using email and date (requires token)',
        'GET  /api/getewbtransproterbyGSTIN - Get Eway Bills for transporter by date using email and date (requires token)',
        'GET  /api/transportassigneddate - Get Eway Bills for transporter by date using email and date (requires token)'
      ]
    }
  });
});

// ===== LOGIN ENDPOINT =====

// POST /api/login - Login with email and password to get token
app.post('/api/login', async (req, res) => {
  await loginHandler(req, res, db);
});

// ===== REGISTER ENDPOINT =====
// POST /api/register - Register a new client account
app.post('/api/register', async (req, res) => {
  await registerHandler(req, res, db);
});


// ===== CREDENTIALS ENDPOINT =====
// GET /api/credentials - return company_name, api_key, api_secret for authenticated client
app.get('/api/credentials', async (req, res) => {
  // do not record credentials fetches in logs
  req._skipLogging = true;
  await verifyToken(req, res, async () => {
    try {
      let rowsRes = await db.query('SELECT company_name, api_key, api_secret FROM clients WHERE id = $1', [req.user.id]);
      const rows = rowsRes && rowsRes.rows ? rowsRes.rows : rowsRes;
      if (!rows || rows.length === 0) return res.status(404).json({ error: 'Client not found' });
      const r = rows[0];
      return res.json({ company_name: r.company_name, api_key: r.api_key, api_secret: r.api_secret });
    } catch (err) {
      return res.status(500).json({ error: 'server_error', detail: err.message });
    }
  }, db);
});


// ===== E-Invoice ENDPOINTS =====

// ===== E-Invoice AUTHENTICATION ENDPOINT =====

// POST /api/auth - Authenticate with NIC e-Invoice API (protected)
app.post('/api/auth', async (req, res) => {
  req._product = 'einvoice';
  await verifyToken(req, res, async () => {
    const result = await nicAuthHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== GET GST DETAILS ENDPOINT =====

// GET /api/gst - Get GST details using GSTIN or email (protected)
app.get('/api/gst', async (req, res) => {
  req._product = 'einvoice';
  await verifyToken(req, res, async () => {
    const result = await getGstHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== IRN GENERATION ENDPOINT =====

// POST /api/irn - Generate IRN for invoice (protected)
app.post('/api/irn', async (req, res) => {
  req._product = 'einvoice';
  await verifyToken(req, res, async () => {
    const result = await irnHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== GET INVOICE BY IRN ENDPOINT =====

// GET /api/irn - Get invoice details by IRN (protected)
app.get('/api/irn', async (req, res) => {
  req._product = 'einvoice';
  await verifyToken(req, res, async () => {
    const result = await getIRNHandler(req, db);
    sendResult(res, result);
  }, db); 
});

// ===== CANCEL IRN ENDPOINT =====

// POST /api/cancelirn - Cancel IRN for invoice (protected)
app.post('/api/cancelirn', async (req, res) => {
  req._product = 'einvoice';
  await verifyToken(req, res, async () => {
    const result = await cancelIRNHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== GET EWAY BILL BY IRN ENDPOINT =====

// GET /api/ewaybyirn - Get Eway Bill details by IRN (protected)  
app.get('/api/ewaybyirn', async (req, res) => {
  req._product = 'einvoice';
  await verifyToken(req, res, async () => {
    const result = await getEwayBillByIrnHandler(req, db);
    sendResult(res, result);
  }, db); 
});

// ===== GENERATE EWAY BILL ENDPOINT =====

// POST /api/ebw - Generate Eway Bill (protected) 
app.post('/api/ebw', async (req, res) => {
  req._product = 'einvoice';
  await verifyToken(req, res, async () => {
    const result = await ebwHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== CANCEL EWAY BILL ENDPOINT =====

// POST /api/cancelebw - Cancel Eway Bill (protected) 
app.post('/api/cancelebw', async (req, res) => {
  req._product = 'einvoice';
  await verifyToken(req, res, async () => {
    const result = await cancelEwayBillHandler(req, db);
    sendResult(res, result);
  }, db);
});


// ===== E-Waybill ENDPOINTS =====

// ===== E-WAYBILL AUTHENTICATION ENDPOINT =====

// POST /api/ewb-auth - Authenticate with NIC e-Waybill API (protected)
app.post('/api/ewb-auth', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await ewbAuthHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== GENERATE EWAY BILL ENDPOINT =====

// POST /api/ebw - Generate Eway Bill (protected)
app.post('/api/ewb', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await genewaybillHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== UPDATE VEHICLE NUMBER ENDPOINT =====

// POST /api/vehewb - Update vehicle number for Eway Bill (protected)
app.post('/api/vehewb', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await vehewbHandler(req, db);
    sendResult(res, result);
  }, db);
});


// ===== CONSOLIDATED EWAY BILL ENDPOINT =====

// POST /api/consolidate-ewb - Generate Eway Bill and update vehicle number in one step (protected)
app.post('/api/consolidateEwb', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await consolidatedEwbHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== CANCEL EWAY BILL ENDPOINT =====

// POST /api/canceleewb - Cancel Eway Bill (protected)
app.post('/api/canceleewb', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await cancelewbHandler(req, db);
    sendResult(res, result);
  }, db);
});


// ===== REJECT EWAY BILL ENDPOINT =====

// POST /api/rejectewb - Reject Eway Bill (protected)
app.post('/api/rejectewb', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await rejectewbHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== UPDATE TRANSPORTER DETAILS ENDPOINT =====

// POST /api/updatetransportewb - Update transporter details for Eway Bill (protected)    
app.post('/api/updatetransportewb', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await updateTranspoterewbHandler(req, db);
    sendResult(res, result);
  }, db);
});

  // ===== EXTEND VALIDITY ENDPOINT =====

// POST /api/extendvalidityewb - Extend validity of Eway Bill (protected)
app.post('/api/extendvalidityewb', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await extendValidityHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== REGENERATE AND CONSOLIDATE EWAY BILL ENDPOINT =====

// POST /api/regenerateconsolidateewb - Regenerate and Consolidate Eway Bill (protected)
app.post('/api/regenerateconsolidateewb', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await reGenConsolidateHandler(req, db);
    sendResult(res, result);
  }, db);
});


// ==== GET GST DETAILS ENDPOINT =====

// GET /api/gst - Get GST details using GSTIN or email (protected)
app.get('/api/getewb', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await getEwbHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== GET OTHER PARTY DETAILS ENDPOINT =====

// GET /api/getotherparty - Get other party details for Eway Bill using email and EWB number (protected)  
app.get('/api/getotherparty', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await getOtherPartyHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== GET CONSOLIDATED EWAY BILL DETAILS ENDPOINT =====
// GET /api/getconsolidate - Get consolidated Eway Bill details using email and tripSheetNo (protected)
app.get('/api/getconsolidate', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await getConsolidateHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== GET GST DETAILS FOR EWAY BILL ENDPOINT =====
// GET /api/gst - Get GST details for Eway Bill using GSTIN or email (protected)
app.get('/api/gstewb', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await getGstEwbHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== GET TRANSPORTER DETAILS FOR EWAY BILL ENDPOINT =====
// GET /api/gettransin - Get transporter details for Eway Bill using email and trn_no (protected)
app.get('/api/gettransin', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await getTransinEwbHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== GET ERROR LIST FOR EWAY BILL ENDPOINT =====
// GET /api/geterrorlist - Get error list for Eway Bill using email and trn_no (protected)
app.get('/api/geterrorlist', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await getErrorHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== GET HSN CODE DETAILS FOR EWAY BILL ENDPOINT =====
// GET /api/gethsncode - Get HSN code details for Eway Bill using email and hsncode (protected)
app.get('/api/gethsncode', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await getHsnCodeHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== INTIATE MULTI VEHICLE MOVEMENT ENDPOINT =====
// POST /api/intiateMultiVehicle - Intiate multi vehicle movement for Eway Bill (protected)
app.post('/api/intiateMultiVehicle', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await intiateMultiVehicleHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== ADD VEHICLE DETAILS FOR MULTI VEHICLE MOVEMENT ENDPOINT =====
// POST /api/addMultiVehicle - Add vehicle details for multi vehicle movement (protected)
app.post('/api/addMultiVehicle', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await addMultiVehicleHandler(req, db);
    sendResult(res, result);
  }, db);
});


// ===== CHANGE VEHICLE DETAILS FOR MULTI VEHICLE MOVEMENT ENDPOINT =====
// POST /api/changeMultiVehicle - Change vehicle details for multi vehicle movement (protected)
app.post('/api/changeMultiVehicle', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await changeMultiVehicleHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== GET EWAY BILL DETAILS GENERATED BY CONSIGNER ENDPOINT =====
// GET /api/getconsigner - Get Eway Bill details generated by consigner using email, docType and docNo (protected)
app.get('/api/getconsigner', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await GetConsignerHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== GET EWAY BILLS FOR TRANSPORTER BY STATE ENDPOINT =====
// GET /api/gettransporterbyState - Get Eway Bills for transporter by state using email, date and stateCode (protected)
app.get('/api/gettransporterbyState', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await GetTransporterByStateHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== GET EWAY BILLS FOR TRANSPORTER BY DATE ENDPOINT =====
// GET /api/getewbbydate - Get Eway Bills for transporter by date using email and date (protected)
app.get('/api/getewbbydate', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await GetEwbByDateHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== GET EWAY BILLS REJECTED BY OTHERS ENDPOINT =====
// GET /api/getrejectbyother - Get Eway Bills rejected by others using email and date (protected)
app.get('/api/getrejectbyother', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await GetRejectByOtherHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== GET EWAY BILLS FOR TRANSPORTER BY DATE ENDPOINT =====
// GET /api/getewbtransproterbydate - Get Eway Bills for transporter by date using email and date (protected)
app.get('/api/getewbtransproterbydate', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await GetTransproterByDateHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== GET EWAY BILLS FOR TRANSPORTER BY GSTIN ENDPOINT =====
// GET /api/getewbtransproterbyGSTIN - Get Eway Bills for transporter by date using email and date (protected)
app.get('/api/getewbtransproterbyGSTIN', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await TransporterGstinHandler(req, db);
    sendResult(res, result);
  }, db);
});

// ===== GET EWAY BILLS FOR TRANSPORTER BY DATE ENDPOINT =====
// GET /api/transportassigneddate - Get Eway Bills for transporter by date using email and date (protected)
app.get('/api/transportassigneddate', async (req, res) => {
  req._product = 'ewaybill';
  await verifyToken(req, res, async () => {
    const result = await transporterAssignedHandler(req, db);
    sendResult(res, result);
  }, db);
});





// ===== CLIENTS ENDPOINTS =====

// GET all clients (protected)
app.get('/api/clients', async (req, res) => {
  await verifyToken(req, res, async () => {
    try {
      const rows = await db.query('SELECT id, company_name, email, gstin, api_username, token, status FROM clients ORDER BY id');
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }, db);
});

// GET single client (protected)
app.get('/api/clients/:id', async (req, res) => {
  await verifyToken(req, res, async () => {
    try {
      const id = Number(req.params.id);
      const rows = await db.query('SELECT id, company_name, email, gstin, api_username, token, status FROM clients WHERE id = ?', [id]);
      if (!rows || rows.length === 0) return res.status(404).json({ error: 'Client not found' });
      res.json(rows[0]);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }, db);
});

// CREATE client (protected)
app.post('/api/clients', async (req, res) => {
  await verifyToken(req, res, async () => {
    try {
      const { company_name, email, gstin, api_username, api_password, token, status } = req.body;
      if (!company_name || !email) return res.status(400).json({ error: 'company_name and email are required' });

      const clientStatus = status || 'ACTIVE';
      const result = await db.query(
        'INSERT INTO clients (company_name, email, gstin, api_username, api_password, token, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [company_name, email, gstin || null, api_username || null, api_password || null, token || null, clientStatus]
      );

      const id = result.insertId;
      const rows = await db.query('SELECT id, company_name, email, gstin, api_username, token, status FROM clients WHERE id = ?', [id]);
      res.status(201).json(rows[0] || { id, company_name, email, gstin, api_username, token, status: clientStatus });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }, db);
});

// UPDATE client (protected)
app.put('/api/clients/:id', async (req, res) => {
  await verifyToken(req, res, async () => {
    try {
      const id = Number(req.params.id);
      const { company_name, email, gstin, api_username, api_password, token, status } = req.body;

      // Check if client exists
      const existing = await db.query('SELECT id FROM clients WHERE id = ?', [id]);
      if (!existing || existing.length === 0) return res.status(404).json({ error: 'Client not found' });

      // Build update query dynamically
      const updates = [];
      const values = [];
      if (company_name !== undefined) { updates.push('company_name = ?'); values.push(company_name); }
      if (email !== undefined) { updates.push('email = ?'); values.push(email); }
      if (gstin !== undefined) { updates.push('gstin = ?'); values.push(gstin); }
      if (api_username !== undefined) { updates.push('api_username = ?'); values.push(api_username); }
      if (api_password !== undefined) { updates.push('api_password = ?'); values.push(api_password); }
      if (token !== undefined) { updates.push('token = ?'); values.push(token); }
      if (status !== undefined) { updates.push('status = ?'); values.push(status); }

      if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });

      values.push(id);
      await db.query(`UPDATE clients SET ${updates.join(', ')} WHERE id = ?`, values);

      const rows = await db.query('SELECT id, company_name, email, gstin, api_username, token, status FROM clients WHERE id = ?', [id]);
      res.json(rows[0]);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }, db);
});

// DELETE client (protected)
app.delete('/api/clients/:id', async (req, res) => {
  await verifyToken(req, res, async () => {
    try {
      const id = Number(req.params.id);
      const rows = await db.query('SELECT id, company_name, email, gstin, api_username, token, status FROM clients WHERE id = ?', [id]);
      if (!rows || rows.length === 0) return res.status(404).json({ error: 'Client not found' });

      await db.query('DELETE FROM clients WHERE id = ?', [id]);
      res.json({ message: 'Client deleted', client: rows[0] });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }, db);
});

// ===== API LOGS ENDPOINTS =====

// GET logs (with optional client_id filter) (protected)
app.get('/api/logs', async (req, res) => {
  await verifyToken(req, res, async () => {
    try {
      const clientId = req.query.client_id;
      let query = 'SELECT id, client_id, email, endpoint, method, status_code, response_time_ms, ip_address, created_at FROM api_logs';
      let params = [];

      if (clientId) {
        query += ' WHERE client_id = ?';
        params.push(Number(clientId));
      }

      query += ' ORDER BY created_at DESC LIMIT 100';
      const rows = await db.query(query, params);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }, db);
});

// GET single log (protected)
app.get('/api/logs/:id', async (req, res) => {
  await verifyToken(req, res, async () => {
    try {
      const id = req.params.id;
      const rows = await db.query('SELECT id, client_id, email, endpoint, method, status_code, response_time_ms, ip_address, created_at FROM api_logs WHERE id = ?', [id]);
      if (!rows || rows.length === 0) return res.status(404).json({ error: 'Log not found' });
      res.json(rows[0]);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }, db);
});

// CREATE log entry (protected)
app.post('/api/logs', async (req, res) => {
  await verifyToken(req, res, async () => {
    try {
      const { client_id, email, endpoint, method, status_code, response_time_ms, ip_address } = req.body;
      if (!client_id || !endpoint || !method) return res.status(400).json({ error: 'client_id, endpoint, and method are required' });

      const now = new Date();
      await db.query(
        'INSERT INTO api_logs (client_id, email, endpoint, method, status_code, response_time_ms, ip_address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [client_id, email || null, endpoint, method, status_code || null, response_time_ms || null, ip_address || null, now]
      );

      res.status(201).json({ message: 'Log created', client_id, endpoint, method, status_code, response_time_ms, ip_address, created_at: now });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }, db);
});

// DELETE log (protected)
app.delete('/api/logs/:id', async (req, res) => {
  await verifyToken(req, res, async () => {
    try {
      const id = req.params.id;
      const rows = await db.query('SELECT id, client_id, email, endpoint, method, status_code FROM api_logs WHERE id = ?', [id]);
      if (!rows || rows.length === 0) return res.status(404).json({ error: 'Log not found' });

      await db.query('DELETE FROM api_logs WHERE id = ?', [id]);
      res.json({ message: 'Log deleted', log: rows[0] });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }, db);
});

app.listen(PORT, () => console.log(`Server listening on port ${PORT}`));
