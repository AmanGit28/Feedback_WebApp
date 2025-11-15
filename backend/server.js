const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const app = express();
app.use(cors());
app.use(bodyParser.json());

// use environment PORT or 5000
const PORT = process.env.PORT || 5000;

// DB file in same folder
const dbFile = path.join(__dirname, 'db.sqlite');
const db = new sqlite3.Database(dbFile);

// create table if not exists
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS feedbacks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT,
    message TEXT NOT NULL,
    rating INTEGER NOT NULL,
    createdAt TEXT NOT NULL
  )`);
});

// POST /api/feedback -> Add feedback
app.post('/api/feedback', (req, res) => {
  const { name, email, message, rating } = req.body || {};

  // basic validation
  if (!name || name.trim() === '') {
    return res.status(400).json({ error: 'Name required' });
  }
  if (!message || message.trim() === '') {
    return res.status(400).json({ error: 'Message required' });
  }
  const rateNum = parseInt(rating, 10);
  if (isNaN(rateNum) || rateNum < 1 || rateNum > 5) {
    return res.status(400).json({ error: 'Rating must be 1-5' });
  }

  const createdAt = new Date().toISOString();
  const stmt = db.prepare(`INSERT INTO feedbacks (name, email, message, rating, createdAt) VALUES (?, ?, ?, ?, ?)`);
  stmt.run(name, email || '', message, rateNum, createdAt, function (err) {
    if (err) return res.status(500).json({ error: 'DB insert failed' });
    // return the created row id
    res.status(201).json({ id: this.lastID, name, email, message, rating: rateNum, createdAt });
  });
  stmt.finalize();
});

// GET /api/feedback -> Fetch all feedback (optionally ?minRating=&maxRating=&q=)
app.get('/api/feedback', (req, res) => {
  const { minRating, maxRating, q } = req.query;
  let query = 'SELECT * FROM feedbacks';
  const params = [];

  const where = [];
  if (minRating) {
    where.push('rating >= ?'); params.push(minRating);
  }
  if (maxRating) {
    where.push('rating <= ?'); params.push(maxRating);
  }
  if (q) {
    where.push('(name LIKE ? OR message LIKE ? OR email LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  if (where.length) query += ' WHERE ' + where.join(' AND ');
  query += ' ORDER BY createdAt DESC';

  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: 'DB read failed' });
    res.json(rows);
  });
});

// Optional: GET /api/stats -> analytics data
app.get('/api/stats', (req, res) => {
  const statsQuery = `
    SELECT
      COUNT(*) as total,
      AVG(rating) as avgRating,
      SUM(CASE WHEN rating >= 4 THEN 1 ELSE 0 END) as positiveCount,
      SUM(CASE WHEN rating < 3 THEN 1 ELSE 0 END) as negativeCount
    FROM feedbacks
  `;
  db.get(statsQuery, [], (err, row) => {
    if (err) return res.status(500).json({ error: 'DB stats failed' });
    // convert avgRating to number
    const avg = row.avgRating ? Number(parseFloat(row.avgRating).toFixed(2)) : 0;
    res.json({
      total: row.total || 0,
      avgRating: avg,
      positiveCount: row.positiveCount || 0,
      negativeCount: row.negativeCount || 0
    });
  });
});

// quick health
app.get('/', (req, res) => res.send('Feedback API running'));

// start server
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
