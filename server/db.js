require('dotenv').config();

const { Pool, types } = require('pg');

// Invoice and due dates are calendar values, not moments in time. Keeping the
// PostgreSQL DATE type as a YYYY-MM-DD string prevents timezone-based shifts.
types.setTypeParser(types.builtins.DATE, (value) => value);

// A pool reuses database connections instead of opening a new one for every request.
// Hosted PostgreSQL uses DATABASE_URL; individual values remain available for local development.
const pool = new Pool(process.env.DATABASE_URL
  ? {
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: true },
  }
  : {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
  });

// Idle connections can fail later, so log the issue without exposing connection details.
pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL pool error:', error.message);
});

module.exports = pool;
