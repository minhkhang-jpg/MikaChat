const crypto = require('crypto');
const { createClient } = require('@libsql/client');

const DEFAULT_BALANCE = 1_000_000;

const tursoUrl = (process.env.TURSO_DATABASE_URL || '').trim();
const tursoToken = (process.env.TURSO_AUTH_TOKEN || '').trim();

let db;
let mode = 'local-sqlite';

if (tursoUrl) {
  db = createClient({
    url: tursoUrl,
    authToken: tursoToken || undefined
  });
  mode = 'turso';
} else {
  db = createClient({ url: 'file:mikachat.db' });
  mode = 'local-sqlite';
}

function hashPassword(password) {
  return crypto.createHash('sha256').update(`mikachat:${password}`).digest('hex');
}

function genId(prefix = 'u') {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

async function initDb() {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      password_hash TEXT,
      avatar TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      balance INTEGER NOT NULL DEFAULT 1000000,
      created_at TEXT NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS chats (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL DEFAULT 'group',
      title TEXT NOT NULL,
      avatar TEXT DEFAULT '',
      bg TEXT DEFAULT '',
      pinned_text TEXT DEFAULT '',
      created_by TEXT,
      created_at TEXT NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS chat_members (
      chat_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      nickname TEXT DEFAULT '',
      joined_at TEXT NOT NULL,
      PRIMARY KEY (chat_id, user_id)
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS blocks (
      blocker_id TEXT NOT NULL,
      blocked_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (blocker_id, blocked_id)
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      bot_meta TEXT,
      title TEXT,
      content TEXT NOT NULL,
      bill_json TEXT,
      reply_to_id INTEGER,
      reactions_json TEXT DEFAULT '{}',
      created_at TEXT NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS bills (
      receipt_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      sender TEXT NOT NULL,
      receiver TEXT NOT NULL,
      amount INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      reason TEXT NOT NULL,
      bot_order_ref TEXT,
      created_at TEXT NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS tickets (
      order_ref TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      match_code TEXT NOT NULL,
      match_label TEXT NOT NULL,
      side TEXT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      created_at TEXT NOT NULL
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS polls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id TEXT NOT NULL,
      question TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);

  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT OR IGNORE INTO chats (id, type, title, created_by, created_at)
          VALUES ('general', 'group', 'Sảnh Chung Mikachat', 'system', ?)`,
    args: [now]
  });

  await ensureSeedUser('minhkhang', 'Minh Khang', '123456', 'Chủ dự án Mikachat');
  await ensureSeedUser('tan', 'Đỗ Phạm Minh Tân', '123456', '12B2 • Trường THPT Pleiku');
}

async function ensureSeedUser(username, displayName, password, bio = '') {
  const existing = await db.execute({
    sql: 'SELECT id FROM users WHERE username = ?',
    args: [username]
  });
  if (existing.rows.length > 0) return existing.rows[0].id;
  const id = `seed_${username}`;
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT OR IGNORE INTO users (id, username, display_name, password_hash, bio, balance, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [id, username, displayName, hashPassword(password), bio, DEFAULT_BALANCE, now]
  });
  await addMember('general', id, username === 'minhkhang' ? 'admin' : 'member');
  return id;
}

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    avatar: row.avatar || '',
    bio: row.bio || '',
    balance: Number(row.balance || 0),
    created_at: row.created_at
  };
}

async function registerUser({ username, displayName, password }) {
  const cleanUser = String(username || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (cleanUser.length < 3) throw new Error('Tên đăng nhập tối thiểu 3 ký tự (chữ/số/_)');
  if (!password || String(password).length < 4) throw new Error('Mật khẩu tối thiểu 4 ký tự');

  const check = await db.execute({
    sql: 'SELECT id FROM users WHERE username = ?',
    args: [cleanUser]
  });
  if (check.rows.length > 0) throw new Error('Tên đăng nhập đã tồn tại');

  const id = genId('u');
  const name = String(displayName || cleanUser).trim();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO users (id, username, display_name, password_hash, balance, created_at)
          VALUES (?, ?, ?, ?, ?, ?)`,
    args: [id, cleanUser, name, hashPassword(password), DEFAULT_BALANCE, now]
  });
  await addMember('general', id, 'member');
  return getUserById(id);
}

async function loginUser({ username, password }) {
  const cleanUser = String(username || '').trim().toLowerCase();
  const res = await db.execute({
    sql: 'SELECT * FROM users WHERE username = ?',
    args: [cleanUser]
  });
  if (res.rows.length === 0) throw new Error('Không tìm thấy tài khoản');
  const row = res.rows[0];
  if (row.password_hash !== hashPassword(password || '')) {
    throw new Error('Sai mật khẩu');
  }
  await addMember('general', row.id, 'member');
  return sanitizeUser(row);
}

async function getUserById(id) {
  const res = await db.execute({ sql: 'SELECT * FROM users WHERE id = ?', args: [id] });
  return res.rows.length ? sanitizeUser(res.rows[0]) : null;
}

async function searchUsers(query, excludeId = '') {
  const q = `%${String(query || '').trim().toLowerCase()}%`;
  const res = await db.execute({
    sql: `SELECT * FROM users
          WHERE (lower(username) LIKE ? OR lower(display_name) LIKE ?)
            AND id != ?
          ORDER BY display_name ASC LIMIT 20`,
    args: [q, q, excludeId]
  });
  return res.rows.map(sanitizeUser);
}

async function updateProfile(userId, { displayName, bio, avatar }) {
  const user = await getUserById(userId);
  if (!user) throw new Error('Không tìm thấy user');
  await db.execute({
    sql: 'UPDATE users SET display_name = ?, bio = ?, avatar = ? WHERE id = ?',
    args: [
      displayName !== undefined ? String(displayName).trim() || user.display_name : user.display_name,
      bio !== undefined ? String(bio).trim() : user.bio,
      avatar !== undefined ? String(avatar) : user.avatar,
      userId
    ]
  });
  return getUserById(userId);
}

async function addMember(chatId, userId, role = 'member') {
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT OR IGNORE INTO chat_members (chat_id, user_id, role, joined_at)
          VALUES (?, ?, ?, ?)`,
    args: [chatId, userId, role, now]
  });
}

async function removeMember(chatId, userId) {
  await db.execute({
    sql: 'DELETE FROM chat_members WHERE chat_id = ? AND user_id = ?',
    args: [chatId, userId]
  });
}

async function setMemberRole(chatId, userId, role) {
  await db.execute({
    sql: 'UPDATE chat_members SET role = ? WHERE chat_id = ? AND user_id = ?',
    args: [role, chatId, userId]
  });
}

async function setMemberNickname(chatId, userId, nickname) {
  await db.execute({
    sql: 'UPDATE chat_members SET nickname = ? WHERE chat_id = ? AND user_id = ?',
    args: [nickname, chatId, userId]
  });
}

async function createDmChat(userA, userB) {
  const existing = await db.execute({
    sql: `SELECT c.id FROM chats c
          JOIN chat_members m1 ON c.id = m1.chat_id AND m1.user_id = ?
          JOIN chat_members m2 ON c.id = m2.chat_id AND m2.user_id = ?
          WHERE c.type = 'dm' LIMIT 1`,
    args: [userA, userB]
  });
  if (existing.rows.length > 0) return getChatDetails(existing.rows[0].id);

  const other = await getUserById(userB);
  const id = genId('dm');
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO chats (id, type, title, created_by, created_at)
          VALUES (?, 'dm', ?, ?, ?)`,
    args: [id, other ? other.display_name : 'Trò chuyện riêng', userA, now]
  });
  await addMember(id, userA, 'admin');
  await addMember(id, userB, 'admin');
  return getChatDetails(id);
}

async function createGroupChat({ title, creatorId, memberIds = [] }) {
  const id = genId('grp');
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO chats (id, type, title, created_by, created_at)
          VALUES (?, 'group', ?, ?, ?)`,
    args: [id, String(title || 'Nhóm mới').trim(), creatorId, now]
  });
  await addMember(id, creatorId, 'admin');
  for (const mId of memberIds) {
    if (mId && mId !== creatorId) await addMember(id, mId, 'member');
  }
  return getChatDetails(id);
}

async function getUserChats(userId) {
  const res = await db.execute({
    sql: `SELECT c.*,
            (SELECT content FROM messages m WHERE m.chat_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_message,
            (SELECT created_at FROM messages m WHERE m.chat_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_time
          FROM chats c
          JOIN chat_members cm ON c.id = cm.chat_id
          WHERE cm.user_id = ?
          ORDER BY COALESCE(last_time, c.created_at) DESC`,
    args: [userId]
  });

  const chats = [];
  for (const row of res.rows) {
    let title = row.title;
    let avatar = row.avatar || '';
    if (row.type === 'dm') {
      const other = await db.execute({
        sql: `SELECT u.display_name, u.avatar, cm.nickname
              FROM chat_members cm
              JOIN users u ON cm.user_id = u.id
              WHERE cm.chat_id = ? AND cm.user_id != ? LIMIT 1`,
        args: [row.id, userId]
      });
      if (other.rows.length) {
        title = other.rows[0].nickname || other.rows[0].display_name;
        avatar = other.rows[0].avatar || '';
      }
    }
    chats.push({
      id: row.id,
      type: row.type,
      title,
      avatar,
      bg: row.bg || '',
      pinned_text: row.pinned_text || '',
      last_message: row.last_message || 'Bắt đầu trò chuyện...',
      last_time: row.last_time || row.created_at
    });
  }
  return chats;
}

async function getChatDetails(chatId) {
  const chatRes = await db.execute({ sql: 'SELECT * FROM chats WHERE id = ?', args: [chatId] });
  if (!chatRes.rows.length) return null;
  const membersRes = await db.execute({
    sql: `SELECT u.id, u.username, u.display_name, u.avatar, cm.role, cm.nickname
          FROM chat_members cm
          JOIN users u ON cm.user_id = u.id
          WHERE cm.chat_id = ?
          ORDER BY cm.role ASC, u.display_name ASC`,
    args: [chatId]
  });
  return { ...chatRes.rows[0], members: membersRes.rows };
}

async function updateChatSettings(chatId, { title, avatar, bg, pinned_text }) {
  const c = await db.execute({ sql: 'SELECT * FROM chats WHERE id = ?', args: [chatId] });
  if (!c.rows.length) return null;
  const row = c.rows[0];
  await db.execute({
    sql: 'UPDATE chats SET title = ?, avatar = ?, bg = ?, pinned_text = ? WHERE id = ?',
    args: [
      title !== undefined ? String(title).trim() || row.title : row.title,
      avatar !== undefined ? String(avatar) : (row.avatar || ''),
      bg !== undefined ? String(bg) : (row.bg || ''),
      pinned_text !== undefined ? String(pinned_text) : (row.pinned_text || ''),
      chatId
    ]
  });
  return getChatDetails(chatId);
}

async function toggleBlock(blockerId, blockedId) {
  const check = await db.execute({
    sql: 'SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?',
    args: [blockerId, blockedId]
  });
  if (check.rows.length) {
    await db.execute({
      sql: 'DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?',
      args: [blockerId, blockedId]
    });
    return { blocked: false };
  }
  await db.execute({
    sql: 'INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)',
    args: [blockerId, blockedId, new Date().toISOString()]
  });
  return { blocked: true };
}

async function getTopUsers(limit = 10) {
  const res = await db.execute({
    sql: 'SELECT id, username, display_name, balance FROM users ORDER BY balance DESC LIMIT ?',
    args: [limit]
  });
  return res.rows;
}

async function adjustBalance(userId, delta, { type, sender, receiver, reason, botOrderRef = null }) {
  const user = await getUserById(userId);
  if (!user) return { ok: false, balance: 0 };
  const current = Number(user.balance || 0);
  if (delta < 0 && current + delta < 0) return { ok: false, balance: current };
  const next = current + delta;
  await db.execute({ sql: 'UPDATE users SET balance = ? WHERE id = ?', args: [next, userId] });

  const receiptId = `MKB-${Date.now().toString(36).toUpperCase()}-${Math.floor(10 + Math.random() * 89)}`;
  const timestamp = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  await db.execute({
    sql: `INSERT INTO bills (receipt_id, user_id, type, sender, receiver, amount, balance_after, reason, bot_order_ref, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [receiptId, userId, type, sender, receiver, Math.abs(delta), next, reason, botOrderRef, timestamp]
  });

  return {
    ok: true,
    balance: next,
    bill: { receiptId, type, from: sender, to: receiver, amount: Math.abs(delta), balanceAfter: next, reason, botOrderRef, timestamp }
  };
}

async function getRecentBills(userId, limit = 5) {
  const res = await db.execute({
    sql: 'SELECT * FROM bills WHERE user_id = ? ORDER BY rowid DESC LIMIT ?',
    args: [userId, limit]
  });
  return res.rows;
}

async function saveMessage({ chatId, senderId, senderName, role = 'user', botMeta = null, title = null, content, bill = null, replyToId = null }) {
  const now = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  const res = await db.execute({
    sql: `INSERT INTO messages (chat_id, sender_id, sender_name, role, bot_meta, title, content, bill_json, reply_to_id, reactions_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', ?)`,
    args: [
      chatId, senderId, senderName, role,
      botMeta ? JSON.stringify(botMeta) : null,
      title, content, bill ? JSON.stringify(bill) : null,
      replyToId || null, now
    ]
  });
  return { id: Number(res.lastInsertRowid), createdAt: now };
}

async function getMessages(chatId, limit = 120) {
  const res = await db.execute({
    sql: 'SELECT * FROM messages WHERE chat_id = ? ORDER BY id DESC LIMIT ?',
    args: [chatId, limit]
  });
  return res.rows.reverse().map((row) => ({
    id: Number(row.id),
    chatId: row.chat_id,
    senderId: row.sender_id,
    senderName: row.sender_name,
    role: row.role,
    bot: row.bot_meta ? JSON.parse(row.bot_meta) : null,
    title: row.title,
    content: row.content,
    bill: row.bill_json ? JSON.parse(row.bill_json) : null,
    replyToId: row.reply_to_id ? Number(row.reply_to_id) : null,
    reactions: row.reactions_json ? JSON.parse(row.reactions_json) : {},
    createdAt: row.created_at
  }));
}

async function toggleReaction(messageId, emoji, userId) {
  const res = await db.execute({ sql: 'SELECT reactions_json FROM messages WHERE id = ?', args: [messageId] });
  if (!res.rows.length) return {};
  const reactions = res.rows[0].reactions_json ? JSON.parse(res.rows[0].reactions_json) : {};
  const list = Array.isArray(reactions[emoji]) ? reactions[emoji] : [];
  if (list.includes(userId)) {
    reactions[emoji] = list.filter((u) => u !== userId);
    if (!reactions[emoji].length) delete reactions[emoji];
  } else {
    reactions[emoji] = [...list, userId];
  }
  await db.execute({
    sql: 'UPDATE messages SET reactions_json = ? WHERE id = ?',
    args: [JSON.stringify(reactions), messageId]
  });
  return reactions;
}

async function clearChatMessages(chatId) {
  await db.execute({ sql: 'DELETE FROM messages WHERE chat_id = ?', args: [chatId] });
}

async function saveTicket({ orderRef, chatId, userId, matchCode, matchLabel, side, amount }) {
  const now = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  await db.execute({
    sql: `INSERT INTO tickets (order_ref, chat_id, user_id, match_code, match_label, side, amount, status, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
    args: [orderRef, chatId, userId, matchCode, matchLabel, side, amount, now]
  });
}

async function getUserTickets(userId, limit = 10) {
  const res = await db.execute({
    sql: 'SELECT * FROM tickets WHERE user_id = ? ORDER BY rowid DESC LIMIT ?',
    args: [userId, limit]
  });
  return res.rows;
}

async function savePoll(chatId, question, createdBy) {
  const now = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  await db.execute({
    sql: 'INSERT INTO polls (chat_id, question, created_by, created_at) VALUES (?, ?, ?, ?)',
    args: [chatId, question, createdBy, now]
  });
}

module.exports = {
  db,
  mode,
  DEFAULT_BALANCE,
  initDb,
  registerUser,
  loginUser,
  getUserById,
  searchUsers,
  updateProfile,
  addMember,
  removeMember,
  setMemberRole,
  setMemberNickname,
  createDmChat,
  createGroupChat,
  getUserChats,
  getChatDetails,
  updateChatSettings,
  toggleBlock,
  getTopUsers,
  adjustBalance,
  getRecentBills,
  saveMessage,
  getMessages,
  toggleReaction,
  clearChatMessages,
  saveTicket,
  getUserTickets,
  savePoll
};
