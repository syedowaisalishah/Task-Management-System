/* Simplified service file – full logic should mirror your assignment */
import { pool } from '../db.js';
import { v4 as uuidv4 } from 'uuid';

export async function createOrder(req, res) {
  const tenant = req.headers['x-tenant-id'];
  const key = req.headers['idempotency-key'];

  if (!tenant || !key)
    return res.status(400).json({ code: 'bad_request', message: 'Missing tenant or key' });

  const existing = await pool.query(
    'SELECT response_json FROM idempotency_keys WHERE tenant_id=$1 AND key=$2',
    [tenant, key]
  );

  if (existing.rows.length)
    return res.json(existing.rows[0].response_json);

  const id = uuidv4();
  const now = new Date().toISOString();

  const order = {
    id,
    tenantId: tenant,
    status: "draft",
    version: 1,
    createdAt: now
  };

  await pool.query('BEGIN');
  try {
    await pool.query(
      `INSERT INTO orders (id, tenant_id, status, version, created_at, updated_at)
       VALUES ($1,$2,'draft',1,$3,$3)`,
      [id, tenant, now]
    );
    await pool.query(
      `INSERT INTO idempotency_keys (tenant_id, key, response_json, created_at)
       VALUES ($1,$2,$3,$4)`,
      [tenant, key, order, now]
    );
    await pool.query('COMMIT');
    res.json(order);
  } catch (e) {
    await pool.query('ROLLBACK');
    res.status(500).json({ code: 'error', message: e.message });
  }
}

export async function confirmOrder(req, res) {
  return res.status(501).json({ message: "confirmOrder logic trimmed for demo" });
}

export async function closeOrder(req, res) {
  return res.status(501).json({ message: "closeOrder logic trimmed for demo" });
}

export async function listOrders(req, res) {
  return res.status(501).json({ message: "pagination logic trimmed for demo" });
}