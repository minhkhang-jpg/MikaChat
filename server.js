const express = require('express');
const fs = require('fs');
const path = require('path');
const db = require('./db');
const { handleCommand, handleChatReply } = require('./bots');

const app = express();
const PORT = process.env.PORT || 10000;

const ROOT_APP_HTML = path.join(__dirname, 'app.html');
const PUBLIC_APP_HTML = path.join(__dirname, 'public', 'app.html');
const APP_HTML_PATH = fs.existsSync(ROOT_APP_HTML) ? ROOT_APP_HTML : PUBLIC_APP_HTML;

const ROOT_ICON_SVG = path.join(__dirname, 'icon.svg');
const PUBLIC_ICON_SVG = path.join(__dirname, 'public', 'icon.svg');
const ICON_SVG_PATH = fs.existsSync(ROOT_ICON_SVG) ? ROOT_ICON_SVG : PUBLIC_ICON_SVG;

app.use(express.json({ limit: '5mb' }));

const SAFE_ROOT_FILES = new Set(['sw.js', 'manifest.webmanifest', 'icon.svg', 'app.html']);
app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  const clean = req.path.replace(/^\/+/, '');
  if (SAFE_ROOT_FILES.has(clean)) {
    const candidate = clean === 'icon.svg' ? ICON_SVG_PATH : path.join(__dirname, clean);
    if (fs.existsSync(candidate)) return res.sendFile(candidate);
  }
  return next();
});
app.use('/public', express.static(path.join(__dirname, 'public')));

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

// ===== AUTH & PROFILE =====
app.post('/api/auth/register', async (req, res) => {
  try {
    const user = await db.registerUser(req.body || {});
    res.json({ ok: true, user });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const user = await db.loginUser(req.body || {});
    res.json({ ok: true, user });
  } catch (err) {
    res.status(401).json({ ok: false, error: err.message });
  }
});

app.get('/api/users/search', async (req, res) => {
  try {
    const users = await db.searchUsers(req.query.q || '', req.query.excludeId || '');
    res.json({ ok: true, users });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/user/:userId', async (req, res) => {
  try {
    const user = await db.getUserById(req.params.userId);
    if (!user) return res.status(404).json({ ok: false, error: 'Không tìm thấy user' });
    res.json({ ok: true, user });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.put('/api/user/:userId', async (req, res) => {
  try {
    const user = await db.updateProfile(req.params.userId, req.body || {});
    res.json({ ok: true, user });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// ===== CHATS & GROUPS =====
app.get('/api/chats', async (req, res) => {
  try {
    const chats = await db.getUserChats(req.query.userId || '');
    res.json({ ok: true, chats });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/chats/dm', async (req, res) => {
  try {
    const { userA, userB } = req.body || {};
    const chat = await db.createDmChat(userA, userB);
    res.json({ ok: true, chat });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/chats/group', async (req, res) => {
  try {
    const chat = await db.createGroupChat(req.body || {});
    res.json({ ok: true, chat });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.get('/api/chats/:chatId', async (req, res) => {
  try {
    const chat = await db.getChatDetails(req.params.chatId);
    if (!chat) return res.status(404).json({ ok: false, error: 'Không tìm thấy phòng chat' });
    res.json({ ok: true, chat });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.put('/api/chats/:chatId', async (req, res) => {
  try {
    const chat = await db.updateChatSettings(req.params.chatId, req.body || {});
    res.json({ ok: true, chat });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/chats/:chatId/members', async (req, res) => {
  try {
    await db.addMember(req.params.chatId, req.body.userId, req.body.role || 'member');
    res.json({ ok: true, chat: await db.getChatDetails(req.params.chatId) });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.delete('/api/chats/:chatId/members/:userId', async (req, res) => {
  try {
    await db.removeMember(req.params.chatId, req.params.userId);
    res.json({ ok: true, chat: await db.getChatDetails(req.params.chatId) });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/chats/:chatId/role', async (req, res) => {
  try {
    await db.setMemberRole(req.params.chatId, req.body.userId, req.body.role || 'member');
    res.json({ ok: true, chat: await db.getChatDetails(req.params.chatId) });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/chats/:chatId/nickname', async (req, res) => {
  try {
    await db.setMemberNickname(req.params.chatId, req.body.userId, req.body.nickname || '');
    res.json({ ok: true, chat: await db.getChatDetails(req.params.chatId) });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// ===== BLOCKS =====
app.get('/api/blocks/:userId', async (req, res) => {
  try {
    const result = await db.db.execute({
      sql: 'SELECT blocked_id FROM blocks WHERE blocker_id = ?',
      args: [req.params.userId]
    });
    res.json({ ok: true, blockedIds: result.rows.map((r) => r.blocked_id) });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/blocks', async (req, res) => {
  try {
    const { blockerId, blockedId } = req.body || {};
    if (!blockerId || !blockedId) {
      return res.status(400).json({ ok: false, error: 'Thiếu blockerId hoặc blockedId' });
    }
    const result = await db.toggleBlock(blockerId, blockedId);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// ===== MESSAGES & REACTIONS =====
app.get('/api/messages', async (req, res) => {
  try {
    const chatId = req.query.chatId || 'general';
    const viewerId = String(req.query.viewerId || '').trim();
    let messages = await db.getMessages(chatId, 120);

    if (viewerId) {
      const blockedRes = await db.db.execute({
        sql: 'SELECT blocked_id FROM blocks WHERE blocker_id = ?',
        args: [viewerId]
      });
      const blocked = new Set(blockedRes.rows.map((r) => r.blocked_id));
      if (blocked.size > 0) {
        messages = messages.filter((m) => m.role === 'bot' || !blocked.has(m.senderId));
      }
    }

    res.json({ ok: true, messages });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/messages', async (req, res) => {
  try {
    const { chatId = 'general', userId, text = '', replyToId = null } = req.body || {};
    const cleanText = String(text || '').trim();
    if (!userId || !cleanText) return res.status(400).json({ ok: false, error: 'Thiếu dữ liệu' });

    const user = await db.getUserById(userId);
    if (!user) return res.status(401).json({ ok: false, error: 'Chưa đăng nhập' });

    const saved = await db.saveMessage({
      chatId,
      senderId: user.id,
      senderName: user.display_name,
      role: 'user',
      content: cleanText,
      replyToId
    });

    let replies = [];
    if (cleanText.startsWith('/')) {
      replies = await handleCommand({
        chatId,
        userId: user.id,
        userName: user.display_name,
        text: cleanText
      });
    } else if (process.env.AI_AUTO_REPLY === 'true' || chatId === 'general') {
      const chatDetails = await db.getChatDetails(chatId);
      replies = await handleChatReply({
        chatId,
        chatTitle: chatDetails?.title || 'Mikachat',
        userId: user.id,
        userName: user.display_name,
        text: cleanText
      });
    }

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

    const updatedUser = await db.getUserById(user.id);
    res.json({ ok: true, messageId: saved.id, replies, user: updatedUser });
  } catch (err) {
    console.error('API /api/messages error:', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/messages/:id/react', async (req, res) => {
  try {
    const reactions = await db.toggleReaction(
      Number(req.params.id),
      req.body.emoji || '❤️',
      req.body.userId
    );
    res.json({ ok: true, reactions });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.get('*', (req, res) => {
  if (!fs.existsSync(APP_HTML_PATH)) {
    return res.status(500).send('Error: ENOENT app.html not found');
  }
  res.sendFile(APP_HTML_PATH);
});

async function start() {
  try {
    await db.initDb();
    console.log(`Mikachat DB initialized (mode: ${db.mode})`);
    app.listen(PORT, '0.0.0.0', () => console.log(`Mikachat running on port ${PORT}`));
  } catch (err) {
    console.error('Startup failed:', err);
    process.exit(1);
  }
}

start();
