'use strict';

const Joi = require('joi');
const tasksRepo = require('../repositories/tasksRepo');

const statusEnum = ['pending', 'in_progress', 'completed'];
const priorityEnum = ['low', 'medium', 'high'];

const createSchema = Joi.object({
  title: Joi.string().max(255).required(),
  description: Joi.string().allow('', null),
  status: Joi.string().valid(...statusEnum).default('pending'),
  dueDate: Joi.date().iso().allow(null),
  priority: Joi.string().valid(...priorityEnum).allow(null)
});

const updateSchema = Joi.object({
  title: Joi.string().max(255),
  description: Joi.string().allow('', null),
  status: Joi.string().valid(...statusEnum),
  dueDate: Joi.date().iso().allow(null),
  priority: Joi.string().valid(...priorityEnum).allow(null)
}).min(1);

exports.createTask = async (req, res, next) => {
  const { error, value } = createSchema.validate(req.body);
  if (error) return res.status(400).json({ code: 'invalid_request', message: error.message });

  try {
    const task = await tasksRepo.createTask(req.user.id, value);
    return res.status(201).json(task);
  } catch (err) {
    return next(err);
  }
};

exports.listTasks = async (req, res, next) => {
  const { status, priority } = req.query;
  if (status && !statusEnum.includes(status)) {
    return res.status(400).json({ code: 'invalid_request', message: 'invalid status' });
  }
  if (priority && !priorityEnum.includes(priority)) {
    return res.status(400).json({ code: 'invalid_request', message: 'invalid priority' });
  }
  try {
    const items = await tasksRepo.listTasks(req.user.id, { status, priority });
    return res.json({ items, total: items.length });
  } catch (err) {
    return next(err);
  }
};

exports.getTask = async (req, res, next) => {
  try {
    const task = await tasksRepo.getTaskById(req.user.id, req.params.id);
    if (!task) return res.status(404).json({ code: 'not_found', message: 'task not found' });
    return res.json(task);
  } catch (err) {
    return next(err);
  }
};

exports.updateTask = async (req, res, next) => {
  const { error, value } = updateSchema.validate(req.body);
  if (error) return res.status(400).json({ code: 'invalid_request', message: error.message });
  try {
    const updated = await tasksRepo.updateTask(req.user.id, req.params.id, value);
    if (!updated) return res.status(404).json({ code: 'not_found', message: 'task not found' });
    return res.json(updated);
  } catch (err) {
    return next(err);
  }
};

exports.deleteTask = async (req, res, next) => {
  try {
    const ok = await tasksRepo.deleteTask(req.user.id, req.params.id);
    if (!ok) return res.status(404).json({ code: 'not_found', message: 'task not found' });
    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
};
