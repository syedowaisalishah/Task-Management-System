const request = require('supertest');
const fs = require('fs');
const path = require('path');
const app = require('../src/app');
const db = require('../src/db');

const schemaSql = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');
const tenant = 'test-tenant';

async function resetDb() {
  await db.query('TRUNCATE idempotency_keys, outbox, orders RESTART IDENTITY');
}

beforeAll(async () => {
  await db.query(schemaSql);
});

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await resetDb();
  await db.close();
});

describe('Orders API', () => {
  test('idempotent create replays same response and conflicts on body mismatch', async () => {
    const first = await request(app)
      .post('/orders')
      .set('X-Tenant-Id', tenant)
      .set('Idempotency-Key', 'idem-1')
      .send({ note: 'a' })
      .expect(201);

    expect(first.body.id).toBeDefined();
    expect(first.body.status).toBe('draft');
    expect(first.body.version).toBe(1);

    const replay = await request(app)
      .post('/orders')
      .set('X-Tenant-Id', tenant)
      .set('Idempotency-Key', 'idem-1')
      .send({ note: 'a' })
      .expect(200);

    expect(replay.body).toEqual(first.body);

    await request(app)
      .post('/orders')
      .set('X-Tenant-Id', tenant)
      .set('Idempotency-Key', 'idem-1')
      .send({ note: 'b' })
      .expect(409);
  });

  test('optimistic confirm succeeds then rejects stale version', async () => {
    const created = await request(app)
      .post('/orders')
      .set('X-Tenant-Id', tenant)
      .set('Idempotency-Key', 'idem-2')
      .send({})
      .expect(201);

    const orderId = created.body.id;

    const confirmed = await request(app)
      .patch(`/orders/${orderId}/confirm`)
      .set('X-Tenant-Id', tenant)
      .set('If-Match', '"1"')
      .send({ totalCents: 1234 })
      .expect(200);

    expect(confirmed.body.status).toBe('confirmed');
    expect(confirmed.body.version).toBe(2);
    expect(confirmed.body.totalCents).toBe(1234);

    await request(app)
      .patch(`/orders/${orderId}/confirm`)
      .set('X-Tenant-Id', tenant)
      .set('If-Match', '"1"')
      .send({ totalCents: 2000 })
      .expect(409);
  });

  test('close writes outbox in same transaction', async () => {
    const created = await request(app)
      .post('/orders')
      .set('X-Tenant-Id', tenant)
      .set('Idempotency-Key', 'idem-3')
      .send({})
      .expect(201);
    const orderId = created.body.id;

    await request(app)
      .patch(`/orders/${orderId}/confirm`)
      .set('X-Tenant-Id', tenant)
      .set('If-Match', '"1"')
      .send({ totalCents: 1500 })
      .expect(200);

    const closed = await request(app)
      .post(`/orders/${orderId}/close`)
      .set('X-Tenant-Id', tenant)
      .send()
      .expect(200);

    expect(closed.body.status).toBe('closed');
    expect(closed.body.version).toBe(3);

    const outbox = await db.query('SELECT * FROM outbox WHERE order_id = $1 AND tenant_id = $2', [orderId, tenant]);
    expect(outbox.rows.length).toBe(1);
    expect(outbox.rows[0].event_type).toBe('orders.closed');
    expect(outbox.rows[0].payload.orderId).toBe(orderId);
  });

  test('keyset pagination returns stable pages without duplicates', async () => {
    const total = 15;
    for (let i = 0; i < total; i++) {
      await request(app)
        .post('/orders')
        .set('X-Tenant-Id', tenant)
        .set('Idempotency-Key', `page-${i}`)
        .send({ idx: i })
        .expect(201);
    }

    const page1 = await request(app)
      .get('/orders')
      .set('X-Tenant-Id', tenant)
      .query({ limit: 10 })
      .expect(200);

    expect(page1.body.items).toHaveLength(10);
    expect(page1.body.nextCursor).toBeTruthy();

    const page2 = await request(app)
      .get('/orders')
      .set('X-Tenant-Id', tenant)
      .query({ limit: 10, cursor: page1.body.nextCursor })
      .expect(200);

    expect(page2.body.items).toHaveLength(5);

    const ids1 = page1.body.items.map((o) => o.id);
    const ids2 = page2.body.items.map((o) => o.id);
    const all = new Set([...ids1, ...ids2]);
    expect(all.size).toBe(total);
  });

  test('requires tenant and idempotency headers for create', async () => {
    await request(app)
      .post('/orders')
      .send({})
      .expect(400)
      .expect((res) => {
        expect(res.body.code).toBe('invalid_request');
      });

    await request(app)
      .post('/orders')
      .set('X-Tenant-Id', tenant)
      .send({})
      .expect(400)
      .expect((res) => {
        expect(res.body.code).toBe('invalid_request');
      });
  });

  test('rejects invalid cursor on list', async () => {
    await request(app)
      .get('/orders')
      .set('X-Tenant-Id', tenant)
      .query({ cursor: 'not-base64' })
      .expect(400)
      .expect((res) => {
        expect(res.body.code).toBe('invalid_request');
      });
  });

  test('cannot close order that is not confirmed', async () => {
    const created = await request(app)
      .post('/orders')
      .set('X-Tenant-Id', tenant)
      .set('Idempotency-Key', 'idem-not-confirmed')
      .send({})
      .expect(201);

    const orderId = created.body.id;

    await request(app)
      .post(`/orders/${orderId}/close`)
      .set('X-Tenant-Id', tenant)
      .expect(400)
      .expect((res) => {
        expect(res.body.code).toBe('invalid_request');
      });
  });
});
