// app.js
// ===============================
// AI Task Manager – Aplicación Web que "piensa sola"
// Backend: Node.js + Express
// Persistencia: JSON en memoria (exportable)
// Arquitectura: MVC simplificada
// ===============================

const express = require('express');
const jwt = require('jsonwebtoken');
const bodyParser = require('body-parser');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(bodyParser.json());

// ===============================
// CONFIG
// ===============================
const PORT = 3000;
const SECRET = 'ultra_secret_key';
const DECISION_INTERVAL = 5000; // 5 segundos

// ===============================
// MODELS (DB simulada)
// ===============================
const db = {
  users: [],
  tasks: [],
  notifications: [],
  logs: [],
  system: {
    status: 'NORMAL',
    load: 0
  }
};

// ===============================
// HELPERS
// ===============================
const log = (msg) => {
  db.logs.push({ date: new Date(), msg });
};

const notify = (userId, type, message) => {
  db.notifications.push({
    id: Date.now(),
    userId,
    type,
    message,
    date: new Date()
  });
};

// ===============================
// AUTH MIDDLEWARE
// ===============================
function auth(role = null) {
  return (req, res, next) => {
    const token = req.headers.authorization;
    if (!token) return res.status(401).json({ error: 'No token' });

    try {
      const decoded = jwt.verify(token, SECRET);
      if (role && decoded.role !== role) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      req.user = decoded;
      next();
    } catch (e) {
      res.status(401).json({ error: 'Invalid token' });
    }
  };
}

// ===============================
// CONTROLLERS – AUTH
// ===============================
app.post('/register', (req, res) => {
  const { username, password, role } = req.body;
  db.users.push({ id: Date.now(), username, password, role: role || 'USER' });
  log(`Usuario registrado: ${username}`);
  res.json({ ok: true });
});

app.post('/login', (req, res) => {
  const { username, password } = req.body;
  const user = db.users.find(u => u.username === username && u.password === password);
  if (!user) return res.status(401).json({ error: 'Invalid credentials' });

  const token = jwt.sign({ id: user.id, role: user.role }, SECRET);
  res.json({ token });
});

// ===============================
// CONTROLLERS – TASKS
// ===============================
app.post('/tasks', auth(), (req, res) => {
  const activeTasks = db.tasks.filter(t => t.userId === req.user.id && t.status === 'ACTIVE');
  if (activeTasks.length >= 5) {
    notify(req.user.id, 'CRITICAL', 'Bloqueado: demasiadas tareas activas');
    return res.status(403).json({ error: 'Task limit reached' });
  }

  const task = {
    id: Date.now(),
    userId: req.user.id,
    title: req.body.title,
    desc: req.body.desc,
    priority: req.body.priority || 1,
    status: 'ACTIVE',
    due: new Date(req.body.due),
    ignored: 0,
    history: []
  };

  db.tasks.push(task);
  log(`Tarea creada: ${task.title}`);
  res.json(task);
});

app.get('/tasks', auth(), (req, res) => {
  res.json(db.tasks.filter(t => t.userId === req.user.id));
});

// ===============================
// DECISION ENGINE 🤖
// ===============================
const rules = [
  {
    name: 'URGENT_PRIORITY',
    enabled: true,
    priority: 1,
    exec: () => {
      db.tasks.forEach(task => {
        const hoursLeft = (task.due - Date.now()) / 3600000;
        if (hoursLeft < 24 && task.priority < 5) {
          task.priority++;
          task.history.push('Prioridad aumentada automáticamente');
          notify(task.userId, 'WARNING', `Tarea "${task.title}" es urgente`);
          log(`Regla URGENT_PRIORITY aplicada a ${task.title}`);
        }
      });
    }
  },
  {
    name: 'IGNORE_BLOCK',
    enabled: true,
    priority: 2,
    exec: () => {
      db.tasks.forEach(task => {
        if (task.ignored >= 3 && task.status !== 'BLOCKED') {
          task.status = 'BLOCKED';
          task.history.push('Bloqueada por inactividad');
          notify(task.userId, 'CRITICAL', `Tarea bloqueada: ${task.title}`);
          log(`Regla IGNORE_BLOCK aplicada a ${task.title}`);
        }
      });
    }
  }
];

setInterval(() => {
  // Simular carga del sistema
  db.system.load = db.tasks.filter(t => t.status === 'ACTIVE').length;

  if (db.system.load > 10) db.system.status = 'CRITICAL';
  else if (db.system.load > 5) db.system.status = 'CARGADO';
  else db.system.status = 'NORMAL';

  rules
    .filter(r => r.enabled)
    .sort((a, b) => a.priority - b.priority)
    .forEach(rule => rule.exec());

}, DECISION_INTERVAL);

// ===============================
// DASHBOARD
// ===============================
app.get('/dashboard', auth('ADMIN'), (req, res) => {
  res.json({
    system: db.system,
    logs: db.logs.slice(-20),
    rules: rules.map(r => ({ name: r.name, enabled: r.enabled }))
  });
});

// ===============================
// NOTIFICATIONS
// ===============================
app.get('/notifications', auth(), (req, res) => {
  res.json(db.notifications.filter(n => n.userId === req.user.id));
});

// ===============================
app.listen(PORT, () => console.log('AI Task Manager running on ' + PORT));
