'use strict';

const db = require('../db');

async function createTask(userId, { title, description, status, dueDate, priority }) {
  const q = `
    INSERT INTO tasks (user_id, title, description, status, due_date, priority)
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING id, user_id AS "userId", title, description, status,
              due_date AS "dueDate", priority,
              created_at AS "createdAt", updated_at AS "updatedAt"
  `;
  const { rows } = await db.query(q, [userId, title, description || null, status, dueDate || null, priority || null]);
  return rows[0];
}

async function listTasks(userId, { status, priority }) {
  const clauses = ['user_id = $1'];
  const params = [userId];
  let idx = 2;
  if (status) {
    clauses.push(`status = $${idx++}`);
    params.push(status);
  }
  if (priority) {
    clauses.push(`priority = $${idx++}`);
    params.push(priority);
  }
  const where = clauses.join(' AND ');
  const q = `
    SELECT id, user_id AS "userId", title, description, status,
           due_date AS "dueDate", priority,
           created_at AS "createdAt", updated_at AS "updatedAt"
    FROM tasks
    WHERE ${where}
    ORDER BY created_at DESC, id DESC
  `;
  const { rows } = await db.query(q, params);
  return rows;
}

async function getTaskById(userId, id) {
  const { rows } = await db.query(
    `SELECT id, user_id AS "userId", title, description, status,
            due_date AS "dueDate", priority,
            created_at AS "createdAt", updated_at AS "updatedAt"
     FROM tasks
     WHERE id = $1 AND user_id = $2`,
    [id, userId]
  );
  return rows[0];
}

async function updateTask(userId, id, patch) {
  const fields = [];
  const params = [];
  let idx = 1;
  if (Object.prototype.hasOwnProperty.call(patch, 'title')) {
    fields.push(`title = $${idx++}`);
    params.push(patch.title);
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'description')) {
    fields.push(`description = $${idx++}`);
    params.push(patch.description);
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'status')) {
    fields.push(`status = $${idx++}`);
    params.push(patch.status);
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'dueDate')) {
    fields.push(`due_date = $${idx++}`);
    params.push(patch.dueDate);
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'priority')) {
    fields.push(`priority = $${idx++}`);
    params.push(patch.priority);
  }
  if (fields.length === 0) return getTaskById(userId, id);

  params.push(id);
  params.push(userId);

  const q = `
    UPDATE tasks
    SET ${fields.join(', ')}
    WHERE id = $${idx++} AND user_id = $${idx}
    RETURNING id, user_id AS "userId", title, description, status,
              due_date AS "dueDate", priority,
              created_at AS "createdAt", updated_at AS "updatedAt"
  `;
  const { rows } = await db.query(q, params);
  return rows[0];
}

async function deleteTask(userId, id) {
  const { rowCount } = await db.query('DELETE FROM tasks WHERE id = $1 AND user_id = $2', [id, userId]);
  return rowCount > 0;
}

module.exports = {
  createTask,
  listTasks,
  getTaskById,
  updateTask,
  deleteTask
};
