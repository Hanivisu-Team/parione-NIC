-- Migration script to add api_key and api_secret columns to clients table
-- This adds the columns needed for storing generated client-id and client-secret

ALTER TABLE clients ADD COLUMN IF NOT EXISTS api_key VARCHAR(255) UNIQUE AFTER api_password;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS api_secret VARCHAR(255) AFTER api_key;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS created_at DATETIME DEFAULT CURRENT_TIMESTAMP AFTER status;
