const express = require('express');
const tenant = require('../middlewares/tenant');
const idempotency = require('../middlewares/idempotency');
const router = express.Router();
const ctrl = require('../controllers/ordersController');


router.use(tenant);


router.post('/', idempotency, ctrl.createOrder);
router.patch('/:id/confirm', ctrl.confirmOrder);
router.post('/:id/close', ctrl.closeOrder);
router.get('/', ctrl.listOrders);


module.exports = router;