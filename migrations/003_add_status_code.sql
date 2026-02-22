-- Add status_code column to user_logs for storing HTTP response status
ALTER TABLE user_logs
ADD COLUMN status_code INT NULL AFTER method;
