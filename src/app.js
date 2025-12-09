const express = require('express');
const bodyParser = require('body-parser');
const helmet = require('helmet');
const morgan = require('morgan');
const ordersRouter = require('./routes/orders');
const authRouter = require('./routes/auth');
const tasksRouter = require('./routes/tasks');
const authMiddleware = require('./middlewares/auth');
const errorHandler = require('./middlewares/errorHandler');
const app = express();


app.use(helmet());
app.use(morgan('dev'));
app.use(bodyParser.json());

app.use('/auth', authRouter);
app.use('/tasks', authMiddleware, tasksRouter);
app.use('/orders', ordersRouter);

app.use(errorHandler);


module.exports = app;