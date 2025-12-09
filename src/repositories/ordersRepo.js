const db = require('../db');

/**
 * Insert a draft order. Expects to be called within an open transaction.
 */
async function insertDraft(client, id, tenantId) {
  const q = `
    INSERT INTO orders (id, tenant_id, status, version)
    VALUES ($1, $2, 'draft', 1)
    RETURNING id,
      tenant_id AS "tenantId",
      status,
      version,
      created_at AS "createdAt",
      total_cents AS "totalCents"
  `;
  const { rows } = await client.query(q, [id, tenantId]);
  return rows[0];
}

/**
 * Store or refresh an idempotency key entry with the latest response.
 */
async function upsertIdempotencyKey(client, tenantId, key, responseJson, bodyHash) {
  const q = `
    INSERT INTO idempotency_keys (tenant_id, key, response_json, body_hash, created_at)
    VALUES ($1, $2, $3, $4, now())
    ON CONFLICT (tenant_id, key)
    DO UPDATE
    SET response_json = EXCLUDED.response_json,
        body_hash = EXCLUDED.body_hash,
        created_at = EXCLUDED.created_at
  `;
  await client.query(q, [tenantId, key, responseJson, bodyHash]);
}

/**
 * Lock an order row for update by id and tenant.
 */
async function lockOrder(client, id, tenantId) {
  const { rows } = await client.query(
    `SELECT id,
            status,
            version,
            total_cents AS "totalCents"
     FROM orders
     WHERE id = $1 AND tenant_id = $2
     FOR UPDATE`,
    [id, tenantId]
  );
  return rows[0];
}

async function updateToConfirmed(client, id, tenantId, newVersion, totalCents) {
  const { rows } = await client.query(
    `UPDATE orders
     SET status = 'confirmed',
         version = $1,
         total_cents = $2
     WHERE id = $3 AND tenant_id = $4
     RETURNING id, status, version, total_cents AS "totalCents"`,
    [newVersion, totalCents, id, tenantId]
  );
  return rows[0];
}

async function updateToClosed(client, id, tenantId, newVersion) {
  const { rows } = await client.query(
    `UPDATE orders
     SET status = 'closed',
         version = $1
     WHERE id = $2 AND tenant_id = $3
     RETURNING id, status, version, total_cents AS "totalCents"`,
    [newVersion, id, tenantId]
  );
  return rows[0];
}

async function insertOutbox(client, orderId, tenantId, payload, createdAt) {
  const q = `
    INSERT INTO outbox (event_type, order_id, tenant_id, payload, created_at)
    VALUES ($1, $2, $3, $4, $5)
  `;
  await client.query(q, ['orders.closed', orderId, tenantId, payload, createdAt]);
}

/**
 * List orders for a tenant with keyset pagination (created_at DESC, id DESC).
 * Pass limitPlusOne to detect presence of next page.
 */
async function listOrders(tenantId, limitPlusOne, cursor) {
  const params = [tenantId];
  let where = 'tenant_id = $1';

  if (cursor) {
    params.push(cursor.ts, cursor.id);
    where += ` AND (created_at < $2 OR (created_at = $2 AND id < $3))`;
  }

  params.push(limitPlusOne);
  const limitIdx = params.length;

  const q = `
    SELECT id,
           tenant_id AS "tenantId",
           status,
           version,
           total_cents AS "totalCents",
           created_at AS "createdAt"
    FROM orders
    WHERE ${where}
    ORDER BY created_at DESC, id DESC
    LIMIT $${limitIdx}
  `;

  const { rows } = await db.query(q, params);
  return rows;
}

module.exports = {
  insertDraft,
  upsertIdempotencyKey,
  lockOrder,
  updateToConfirmed,
  updateToClosed,
  insertOutbox,
  listOrders
};
