const express = require('express');
const fs = require('fs');
const path = require('path');
const db = require('./db');
const { handleCommand } = require('./bots');

const app = express();
const PORT = process.env.PORT || 10000;

const APP_HTML_PATH = fs.existsSync(path.join(__dirname, 'app.html'))
  ? path.join(__dirname, 'app.html')
  : path.join(__dirname, 'public', 'app.html');

app.use(express.json({ limit: '5mb' }));
app.use(express.static(__dirname));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/sw.js', (req, res) => res.sendFile(path.join(__dirname, 'sw.js')));
app.get('/manifest.webmanifest', (req, res) =>
  res.sendFile(path.join(__dirname, 'manifest.webmanifest'))
);
app.get('/icon.svg', (req, res) => {
  const iconPath = fs.existsSync(path.join(__dirname, 'icon.svg'))
    ? path.join(__dirname, 'icon.svg')
    : path.join(__dirname, 'public', 'icon.svg');
  res.sendFile(iconPath);
});

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    app: 'Mikachat',
    by: 'Minh Khang',
    dbMode: db.mode,
    appHtmlFound: fs.existsSync(APP_HTML_PATH),
    time: new Date().toISOString()
  });
});

app.get('/api/user/:userId', async (req, res) => {
  try {
    const user = await db.ensureUser(req.params.userId);
    res.json({ ok: true, user });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/messages', async (req, res) => {
  try {
    const chatId = req.query.chatId || 'main';
    const messages = await db.getMessages(chatId, 100);
    res.json({ ok: true, messages });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/messages', async (req, res) => {
  try {
    const {
      chatId = 'main',
      userId = 'demo_user',
      userName = 'Minh Khang',
      text = ''
    } = req.body || {};

    const cleanText = String(text || '').trim();
    if (!cleanText) return res.status(400).json({ ok: false, error: 'Tin nhắn rỗng' });

    const user = await db.ensureUser(userId, userId, userName);
    const displayName = user.display_name || userName;

    await db.saveMessage({
      chatId,
      senderId: userId,
      senderName: displayName,
      role: 'user',
      content: cleanText
    });

    let replies = [];
    if (cleanText.startsWith('/')) {
      replies = await handleCommand({
        chatId,
        userId,
        userName: displayName,
        text: cleanText
      });

      for (const r of replies) {
        if (r.action?.type === 'CLEAR_CHAT') continue;
        await db.saveMessage({
          chatId,
          senderId: r.bot.id,
          senderName: r.bot.name,
          role: 'bot',
          botMeta: r.bot,
          title: r.title,
          content: (r.lines || []).join('\n'),
          bill: r.bill || null
        });
      }
    }

    const updatedUser = await db.ensureUser(userId);
    res.json({ ok: true, replies, user: updatedUser });
  } catch (err) {
    console.error('API /api/messages error:', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('*', (req, res) => {
  if (!fs.existsSync(APP_HTML_PATH)) {
    return res.status(500).send('Không tìm thấy app.html trên server.');
  }
  res.sendFile(APP_HTML_PATH);
});

async function start() {
  try {
    await db.initDb();
    console.log(`Database initialized (mode: ${db.mode})`);
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Mikachat server running on port ${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start Mikachat:', err);
    process.exit(1);
  }
}

start();
