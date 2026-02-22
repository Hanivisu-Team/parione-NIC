-- Create database (if not exists) and items table
CREATE DATABASE IF NOT EXISTS parione CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
USE parione;

CREATE TABLE IF NOT EXISTS items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  data JSON NULL,
  createdAt DATETIME NULL,
  updatedAt DATETIME NULL
);
