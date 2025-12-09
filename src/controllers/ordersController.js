const db = require('../db');
const { v4: uuidv4 } = require('uuid');
const ordersRepo = require('../repositories/ordersRepo');
const Joi = require('joi');
const { encodeCursor, decodeCursor } = require('../utils/cursor');


exports.createOrder = async (req, res, next) => {
  const tenant = req.tenantId;
  const idempotency = req.idempotency; // from middleware
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    const id = uuidv4();
    const resp = await ordersRepo.insertDraft(client, id, tenant);
    // store idempotency
    if (idempotency) {
      await ordersRepo.upsertIdempotencyKey(client, tenant, idempotency.key, resp, idempotency.bodyHash);
    }
    await client.query('COMMIT');
    res.status(201).json(resp);
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
};


exports.confirmOrder = async (req, res, next) => {
  const tenant = req.tenantId;
  const id = req.params.id;
  const ifMatch = req.header('If-Match');
  const schema = Joi.object({ totalCents: Joi.number().integer().min(0).required() });
  const { error, value } = schema.validate(req.body);
  if (error) return res.status(400).json({ code: 'invalid_request', message: error.message });
  if (!ifMatch) return res.status(400).json({ code: 'invalid_request', message: 'If-Match header required' });
  const expectedVersion = parseInt(ifMatch.replace(/"/g, ''), 10);
  if (!Number.isFinite(expectedVersion)) return res.status(400).json({ code: 'invalid_request', message: 'invalid If-Match' });
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    const ord = await ordersRepo.lockOrder(client, id, tenant);
    if (!ord) { await client.query('ROLLBACK'); return res.status(404).json({ code: 'not_found', message: 'order not found' }); }
    if (ord.version !== expectedVersion) { await client.query('ROLLBACK'); return res.status(409).json({ code: 'conflict', message: 'stale version' }); }
    if (ord.status !== 'draft') { await client.query('ROLLBACK'); return res.status(400).json({ code: 'invalid_request', message: 'only draft can be confirmed' }); }
    const newVersion = ord.version + 1;
    const upd = await ordersRepo.updateToConfirmed(client, id, tenant, newVersion, value.totalCents);
    await client.query('COMMIT');
    res.json(upd);
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally { client.release(); }
};

exports.closeOrder = async (req, res, next) => {
  const tenant = req.tenantId;
  const id = req.params.id;
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    const ord = await ordersRepo.lockOrder(client, id, tenant);
    if (!ord) { await client.query('ROLLBACK'); return res.status(404).json({ code: 'not_found', message: 'order not found' }); }
    if (ord.status !== 'confirmed') { await client.query('ROLLBACK'); return res.status(400).json({ code: 'invalid_request', message: 'only confirmed can be closed' }); }
    const newVersion = ord.version + 1;
    const closed = await ordersRepo.updateToClosed(client, id, tenant, newVersion);
    const closedAt = new Date();
    await ordersRepo.insertOutbox(client, id, tenant, { orderId: id, tenantId: tenant, totalCents: ord.totalCents, closedAt }, closedAt);
    await client.query('COMMIT');
    res.json({ id: closed.id, status: closed.status, version: closed.version });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally { client.release(); }
};

exports.listOrders = async (req, res, next) => {
  const tenant = req.tenantId;
  const limitRaw = req.query.limit;
  const cursorRaw = req.query.cursor;

  const limit = Math.min(parseInt(limitRaw || '10', 10), 100);
  if (!Number.isFinite(limit) || limit <= 0) return res.status(400).json({ code: 'invalid_request', message: 'limit must be positive integer' });

  let cursor = null;
  if (cursorRaw) {
    cursor = decodeCursor(cursorRaw);
    if (!cursor || !cursor.ts || !cursor.id) return res.status(400).json({ code: 'invalid_request', message: 'invalid cursor' });
  }

  try {
    const rows = await ordersRepo.listOrders(tenant, limit + 1, cursor);
    const items = rows.slice(0, limit);
    let nextCursor = null;
    if (rows.length > limit) {
      const last = items[items.length - 1];
      nextCursor = encodeCursor({ ts: last.createdAt, id: last.id });
    }
    res.json({ items, nextCursor });
  } catch (err) {
    next(err);
  }
};