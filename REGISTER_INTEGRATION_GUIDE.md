# Registration Feature Integration Guide

## Overview
This guide explains how to integrate the new registration feature into your Parione NIC application.

## Files Created
1. **components/register.js** - Backend registration handler
2. **frontend/register.html** - User registration form
3. **migrations/001_add_client_credentials.sql** - Database migration script

## Step 1: Database Setup

Run the migration script to add the necessary columns to the clients table:

```sql
ALTER TABLE clients ADD COLUMN IF NOT EXISTS api_key VARCHAR(255) UNIQUE AFTER api_password;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS api_secret VARCHAR(255) AFTER api_key;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS created_at DATETIME DEFAULT CURRENT_TIMESTAMP AFTER status;
```

Expected clients table structure after migration:
```sql
id INT AUTO_INCREMENT PRIMARY KEY
company_name VARCHAR(255)
email VARCHAR(255) UNIQUE
gstin VARCHAR(15)
api_username VARCHAR(255) UNIQUE
api_password VARCHAR(255)
api_key VARCHAR(255) UNIQUE (client-id)
api_secret VARCHAR(255) (client-secret)
status VARCHAR(50) DEFAULT 'ACTIVE'
token VARCHAR(255)
created_at DATETIME DEFAULT CURRENT_TIMESTAMP
```

## Step 2: Update index.js

### Add the import at the top of index.js (near other imports like login):

```javascript
// ===== Register =====
const { registerHandler } = require('./components/register');
```

### Add the register endpoint (after the login endpoint around line 130):

```javascript
// ===== REGISTER ENDPOINT =====

// POST /api/register - Register a new user (publicly accessible)
app.post('/api/register', async (req, res) => {
  await registerHandler(req, res, db);
});
```

### Optional: Add register to the alldetails endpoint info:

Update the `app.get('/alldetails/')` response to include:

```javascript
'POST /api/register - Register a new user account'
```

## Step 3: Update Frontend Navigation

Add a link to the registration page in your [login.html](login.html):

```html
<p class="signup-link">
  Don't have an account? <a href="register.html">Register here</a>
</p>
```

## API Endpoint

### POST /api/register

**Description:** Register a new user and automatically generate API credentials

**Request Body:**
```json
{
  "company_name": "Your Company Ltd",
  "email": "company@example.com",
  "gstin": "27AAPCT1234A1Z0",
  "username": "company_user",
  "password": "SecurePass123"
}
```

**Success Response (201):**
```json
{
  "success": true,
  "message": "Registration successful",
  "data": {
    "id": 1,
    "company_name": "Your Company Ltd",
    "email": "company@example.com",
    "gstin": "27AAPCT1234A1Z0",
    "username": "company_user",
    "client_id": "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6",
    "client_secret": "x9y8z7w6v5u4t3s2r1q0p9o8n7m6l5k4j3i2h1g0f9e8d7c6b5a4",
    "status": "ACTIVE"
  }
}
```

**Error Response (400/409/500):**
```json
{
  "success": false,
  "message": "Error description",
  "error": "Additional error details"
}
```

## Validation Rules

### Company Name
- Required
- Any string value accepted

### Email
- Required
- Must be valid email format
- Must be unique (no duplicate registrations)

### GSTIN
- Optional
- If provided, must be exactly 15 characters
- Must contain only uppercase letters and numbers (e.g., 27AAPCT1234A1Z0)

### Username
- Required
- Minimum 4 characters
- Only alphanumeric characters and underscores allowed
- Must be unique

### Password
- Required
- Minimum 8 characters
- Must contain at least one uppercase letter
- Must contain at least one lowercase letter
- Must contain at least one number

## Generated Credentials

When a user registers, the system automatically generates:

1. **client_id (client-id)**: 32-character hexadecimal string
   - Used to identify the client in API requests
   - Stored in database as `api_key`

2. **client_secret (client-secret)**: 64-character hexadecimal string
   - Used for authentication/authorization
   - Stored in database as `api_secret`

These credentials are displayed on the frontend during registration and should be saved securely by the user.

## Frontend Features

The registration form includes:

### User Interface
- Clean, responsive design with gradient background
- Real-time client-side validation
- Loading spinner during submission
- Credentials display box after successful registration

### Validation Features
- Email format validation
- GSTIN format validation (15 characters, alphanumeric)
- Username format validation (4+ chars, alphanumeric + underscore)
- Password strength validation (8+ chars, uppercase, lowercase, numbers)
- Server-side duplicate checking (email and username)

### Credential Management
- Generated credentials displayed clearly
- Copy-to-clipboard functionality for each credential
- Credential display box only shows after successful registration

## Testing

### Using cURL:
```bash
curl -X POST http://localhost:3000/api/register \
  -H "Content-Type: application/json" \
  -d '{
    "company_name": "Test Company",
    "email": "test@example.com",
    "gstin": "27AAPCT1234A1Z0",
    "username": "testuser",
    "password": "TestPass123"
  }'
```

### Using Postman:
1. Create a new POST request to `http://localhost:3000/api/register`
2. Set header: `Content-Type: application/json`
3. Set body (raw JSON):
```json
{
  "company_name": "Test Company",
  "email": "test@example.com",
  "gstin": "27AAPCT1234A1Z0",
  "username": "testuser",
  "password": "TestPass123"
}
```

## Next Steps for User

After successful registration, users can:

1. **Login**: Use email and password to login via `/api/login`
2. **Use API**: Use the generated `client_id` and `client_secret` for API authentication
3. **Update Profile**: Use available API endpoints to update their information

## Security Considerations

1. **Client Secret**: Store securely, never share or expose in client-side code (except during registration display)
2. **Password**: Never log or transmit in plain text except over HTTPS
3. **Credentials Storage**: Advise users to save credentials immediately after generation
4. **Token-based Auth**: Use tokens for subsequent API requests after login

## Troubleshooting

### "Email already registered"
- Check if email exists in database
- Use a different email address

### "Username already taken"
- Use a different username
- Usernames are case-sensitive

### "Invalid GSTIN format"
- Check GSTIN is exactly 15 characters
- Must be uppercase letters and numbers only

### Client credentials not visible
- Check browser console for errors
- Ensure API endpoint is correctly configured
- Try refreshing the page

## Database Queries for Management

### View all registered clients:
```sql
SELECT id, company_name, email, gstin, api_username, status, created_at FROM clients;
```

### View user credentials:
```sql
SELECT id, company_name, email, api_username, api_key, api_secret FROM clients WHERE email = 'user@example.com';
```

### Delete a user account:
```sql
DELETE FROM clients WHERE id = 1;
```

### Reset client credentials:
```sql
UPDATE clients 
SET api_key = HEX(RANDOM_BYTES(16)), 
    api_secret = HEX(RANDOM_BYTES(32)) 
WHERE id = 1;
```
