require('dotenv').config();

module.exports = {
  port: process.env.PORT || 3000,
  db: {
    // When running in Docker, DATABASE_URL comes from docker-compose (db:5432).
    // When running locally, this default points to the exposed port 5433.
    connectionString: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5433/orders_db'
  }
};