'use strict';

const express = require('express');
const router = express.Router();
const tasksCtrl = require('../controllers/tasksController');

router.post('/', tasksCtrl.createTask);
router.get('/', tasksCtrl.listTasks);
router.get('/:id', tasksCtrl.getTask);
router.patch('/:id', tasksCtrl.updateTask);
router.delete('/:id', tasksCtrl.deleteTask);

module.exports = router;
