'use strict';

const db = require('../db');

async function createUser(email, passwordHash, name) {
  const q = `
    INSERT INTO users (email, password_hash, name)
    VALUES ($1, $2, $3)
    RETURNING id, email, name, created_at AS "createdAt"
  `;
  const { rows } = await db.query(q, [email, passwordHash, name]);
  return rows[0];
}

async function getUserByEmail(email) {
  const { rows } = await db.query(
    'SELECT id, email, password_hash AS "passwordHash", name FROM users WHERE email = $1',
    [email]
  );
  return rows[0];
}

async function getUserById(id) {
  const { rows } = await db.query(
    'SELECT id, email, name, created_at AS "createdAt" FROM users WHERE id = $1',
    [id]
  );
  return rows[0];
}

module.exports = {
  createUser,
  getUserByEmail,
  getUserById
};
