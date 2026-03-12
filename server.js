const express = require('express');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
const db = require('./db/database.js');

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS parkings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    timestamp INTEGER NOT NULL,
    active INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (!token) return res.status(401).json({ error: 'Token requerido' });
  
  jwt.verify(token, 'TU_SECRETO_SUPERSECRETO', (err, user) => {
    if (err) return res.status(403).json({ error: 'Token inválido' });
    req.user = user;
    next();
  });
}

app.post('/api/register', async (req, res) => {
  const { username, password } = req.body;
  
  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    const insert = db.prepare('INSERT INTO users (username, password) VALUES (?, ?)');
    const result = insert.run(username, hashedPassword);
    
    const token = jwt.sign({ id: result.lastInsertRowid, username }, 'TU_SECRETO_SUPERSECRETO');
    res.json({ token, user: { id: result.lastInsertRowid, username } });
  } catch (error) {
    res.status(400).json({ error: 'Usuario ya existe' });
  }
});

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user || !await bcrypt.compare(password, user.password)) {
    return res.status(401).json({ error: 'Credenciales inválidas' });
  }
  
  const token = jwt.sign({ id: user.id, username: user.username }, 'TU_SECRETO_SUPERSECRETO');
  res.json({ token, user: { id: user.id, username: user.username } });
});

app.get('/api/me', authenticateToken, (req, res) => {
  res.json(req.user);
});

app.get('/api/parkings/current', authenticateToken, (req, res) => {
  const userId = req.user.id;
  const parking = db.prepare(
    'SELECT * FROM parkings WHERE user_id = ? AND active = 1'
  ).get(userId);
  res.json(parking || null);
});

app.post('/api/parkings/current', authenticateToken, (req, res) => {
  const { lat, lng } = req.body;
  const userId = req.user.id;

  db.prepare('UPDATE parkings SET active = 0 WHERE user_id = ? AND active = 1').run(userId);

  const now = Date.now();
  const insert = db.prepare(
    'INSERT INTO parkings (user_id, lat, lng, timestamp, active) VALUES (?, ?, ?, ?, 1)'
  );
  const result = insert.run(userId, lat, lng, now);

  res.json({ id: result.lastInsertRowid, lat, lng, timestamp: now });
});


app.post('/api/parkings/current/end', authenticateToken, (req, res) => {
  const userId = req.user.id;
  db.prepare('UPDATE parkings SET active = 0 WHERE user_id = ? AND active = 1').run(userId);
  res.json({ success: true });
});

app.get('/api/parkings/history', authenticateToken, (req, res) => {
  const userId = req.user.id;
  const history = db.prepare('SELECT * FROM parkings WHERE user_id = ? ORDER BY timestamp DESC LIMIT 10').all(userId);
  res.json(history);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Servidor escuchando en http://localhost:${PORT}`);
});
