const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'supervisor_token';

function requireSupervisor(req, res, next) {
  const token = req.cookies[COOKIE_NAME];
  if (!token) {
    return res.status(401).json({ error: 'No autorizado. Inicia sesion como supervisor.' });
  }
  try {
    jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Sesion invalida o expirada.' });
  }
}

module.exports = { requireSupervisor, COOKIE_NAME };
