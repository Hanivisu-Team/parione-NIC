# parione-nic-backend

Node.js + Express backend for testing APIs with Postman. Connects to your `u875903240_api` database (clients & logs tables) and supports NIC e-Invoice authentication.

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment (create `.env` from `.env.example`):**
   ```bash
   cp .env.example .env
   ```
   Edit `.env` with your database and NIC API credentials:
   ```
   PORT=3001
   USE_MYSQL=true
   DB_HOST=127.0.0.1
   DB_USER=root
   DB_PASSWORD=
   DB_DATABASE=u875903240_api
   
   NIC_AUTH_URL=https://einv1api.gstsandbox.nic.in/eivital/v1.04/auth
   NIC_PUBLIC_KEY_PATH=./keys/einv_sandbox.pem
   ```

3. **Add NIC Public Key:**
   - Download `einv_sandbox.pem` from NIC
   - Place it in `./keys/` directory

4. **Run in development mode:**
   ```bash
   npm run dev
   ```

5. **Server starts on `http://localhost:3001`**

## API Endpoints

### NIC e-Invoice Authentication
- `POST /api/auth/nic?email={email}` — Authenticate with NIC e-Invoice API
  - **Authorization:** Bearer token (from clients table)
  - **Required Headers:**
    - `client-id` — Client ID
    - `client-secret` — Client secret
    - `gstin` — GSTIN
    - `ip-address` — IP address
    - `username` — GST username
    - `password` — GST password
  - **Query Params:**
    - `email` — Email address (must match token's email)

### Clients
- `GET /api/clients` — list all clients
- `GET /api/clients/:id` — get client by ID
- `POST /api/clients` — create new client
- `PUT /api/clients/:id` — update client
- `DELETE /api/clients/:id` — delete client

### API Logs
- `GET /api/logs` — list all logs (last 100)
- `GET /api/logs?client_id=1` — filter logs by client
- `GET /api/logs/:id` — get single log
- `POST /api/logs` — create log entry
- `DELETE /api/logs/:id` — delete log

## Testing with Postman

1. Open Postman
2. Import `postman_collection.json`
3. Update variables in Postman:
   - `baseUrl` — `http://localhost:3001`
   - `bearer_token` — Token from clients table (default: `MXwxNzcwMzg0Nzk3`)
   - `email` — Email from clients table (default: `testapi@gmail.com`)
   - `client_id` — Client ID (default: `1`)
4. Try the **NIC e-INVOICE AUTH** folder first:
   - Fill in headers: `client-id`, `client-secret`, `gstin`, `ip-address`, `username`, `password`
   - Send the POST request

## Database Schema

Your existing tables:
- **clients** — company info, API credentials, token, status
- **api_logs** — request logs with timestamp, status code, response time

Both tables are already in your `u875903240_api` database.

## NIC Auth Flow (PHP→Node.js)

Your PHP auth logic converted to Node.js:
1. Validates Bearer token against clients table
2. Validates email parameter matches token email
3. Validates all required headers are present
4. Generates 32-byte AppKey
5. Encrypts payload with NIC's public key (RSA-2048)
6. Calls NIC Auth API with encrypted payload
7. Decrypts response SEK using AES-256-ECB
8. Returns formatted auth response

See `auth.js` for implementation details.
