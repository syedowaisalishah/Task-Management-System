module.exports = (req, res, next) => {
const tenant = req.header('X-Tenant-Id');
if (!tenant) return res.status(400).json({ code: 'invalid_request', message: 'X-Tenant-Id header required' });
req.tenantId = tenant;
next();
};