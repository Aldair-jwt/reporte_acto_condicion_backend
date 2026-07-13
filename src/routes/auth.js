const express = require('express');
const jwt = require('jsonwebtoken');
const { COOKIE_NAME } = require('../middleware/auth');

const router = express.Router();

// La cookie solo debe marcarse "secure" cuando el sitio se sirve por HTTPS;
// si no, el navegador la descarta y el login de supervisor nunca "pega".
const cookieSecure = process.env.COOKIE_SECURE === 'true';

router.post('/supervisor-login', (req, res) => {
  const { password } = req.body || {};

  if (!password || password !== process.env.SUPERVISOR_PASSWORD) {
    return res.status(401).json({ error: 'Clave incorrecta.' });
  }

  const token = jwt.sign({ role: 'supervisor' }, process.env.JWT_SECRET, { expiresIn: '8h' });

  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cookieSecure,
    maxAge: 8 * 60 * 60 * 1000,
  });

  res.json({ ok: true });
});

router.post('/logout', (req, res) => {
  res.clearCookie(COOKIE_NAME);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  const token = req.cookies[COOKIE_NAME];
  if (!token) return res.json({ authenticated: false });
  try {
    jwt.verify(token, process.env.JWT_SECRET);
    res.json({ authenticated: true });
  } catch {
    res.json({ authenticated: false });
  }
});

module.exports = router;
