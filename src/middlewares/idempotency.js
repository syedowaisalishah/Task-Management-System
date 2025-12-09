const crypto = require('crypto');
const db = require('../db');


function hashBody(body) {
return crypto.createHash('sha256').update(JSON.stringify(body || {})).digest('hex');
}


module.exports = async (req, res, next) => {
const key = req.header('Idempotency-Key');
if (!key) return res.status(400).json({ code: 'invalid_request', message: 'Idempotency-Key header required' });
const tenant = req.tenantId;
const bodyHash = hashBody(req.body);
try {
const { rows } = await db.query('SELECT response_json, body_hash, created_at FROM idempotency_keys WHERE tenant_id=$1 AND key=$2', [tenant, key]);
if (rows.length) {
const row = rows[0];
const ageMs = new Date() - new Date(row.created_at);
const oneHour = 1000 * 60 * 60;
if (ageMs <= oneHour) {
if (row.body_hash === bodyHash) {
return res.status(200).json(row.response_json);
} else {
return res.status(409).json({ code: 'conflict', message: 'Idempotency key collision with different body' });
}
}
}
// attach idempotency info for controller to store after success
req.idempotency = { key, bodyHash };
next();
} catch (err) {
next(err);
}
};