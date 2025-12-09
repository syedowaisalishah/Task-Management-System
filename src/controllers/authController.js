'use strict';

const Joi = require('joi');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const usersRepo = require('../repositories/usersRepo');

const registerSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().min(6).required(),
  name: Joi.string().min(1).max(255).required()
});

const loginSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().min(6).required()
});

exports.register = async (req, res, next) => {
  const { error, value } = registerSchema.validate(req.body);
  if (error) return res.status(400).json({ code: 'invalid_request', message: error.message });

  const { email, password, name } = value;
  try {
    const existing = await usersRepo.getUserByEmail(email);
    if (existing) {
      return res.status(400).json({ code: 'invalid_request', message: 'email already registered' });
    }
    const hash = await bcrypt.hash(password, 10);
    const user = await usersRepo.createUser(email, hash, name);
    return res.status(201).json(user);
  } catch (err) {
    return next(err);
  }
};

exports.login = async (req, res, next) => {
  const { error, value } = loginSchema.validate(req.body);
  if (error) return res.status(400).json({ code: 'invalid_request', message: error.message });

  const { email, password } = value;
  try {
    const user = await usersRepo.getUserByEmail(email);
    if (!user) {
      return res.status(401).json({ code: 'unauthorized', message: 'invalid credentials' });
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      return res.status(401).json({ code: 'unauthorized', message: 'invalid credentials' });
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      return res.status(500).json({ code: 'internal_error', message: 'JWT secret not configured' });
    }

    const payload = { sub: user.id, email: user.email, name: user.name };
    const token = jwt.sign(payload, secret, { expiresIn: '1h' });

    return res.json({
      token,
      user: { id: user.id, email: user.email, name: user.name }
    });
  } catch (err) {
    return next(err);
  }
};
