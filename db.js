/* ========================= Using PostgreSQL Database ========================= */
const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: process.env.DB_PORT || 5432,
  ssl: false
});


/**
 * Keeps MySQL-like usage:
 * const rows = await db.query(...)
 */
async function query(sql, params = []) {
  const result = await pool.query(sql, params);
  return result.rows;
}

module.exports = { query: (text, params) => pool.query(text, params) };




 
 
/* ========================= Using MySQL Database ========================= */
// const mysql = require('mysql2/promise');
// const dotenv = require('dotenv');

// dotenv.config();

// const pool = mysql.createPool({
//   host: process.env.DB_HOST || 'localhost',
//   user: process.env.DB_USER || 'root',
//   password: process.env.DB_PASSWORD || '',
//   database: process.env.DB_DATABASE || 'u875903240_api',
//   waitForConnections: true,
//   connectionLimit: 10,
//   queueLimit: 0
// });

// async function query(sql, params) {
//   const [rows] = await pool.execute(sql, params);
//   return rows;
// }

// module.exports = { query, pool };



