const { createClient } = require('@libsql/client');

const DEFAULT_BALANCE = 1_000_000;

const tursoUrl = (process.env.TURSO_DATABASE_URL || '').trim();
const tursoToken = (process.env.TURSO_AUTH_TOKEN || '').trim();

let db;
let mode = 'local';

if (tursoUrl) {
  db = createClient({
    url: tursoUrl,
    authToken: tursoToken || undefined
  });
  mode = 'turso';
} else {
  // Fallback local SQLite file so the server never crashes if env vars are missing
  db = createClient({ url: 'file:mikachat.db' });
  mode = 'local-sqlite';
}

async function initDb() {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      balance INTEGER NOT NULL DEFAULT 1000000,
      last_daily TEXT,
      created_at TEXT NOT NULL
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

  await ensureUser('demo_user', 'minhkhang', 'Minh Khang');
}

async function ensureUser(userId, username = null, displayName = null) {
  const res = await db.execute({
    sql: 'SELECT * FROM users WHERE id = ?',
    args: [userId]
  });
  if (res.rows.length > 0) return res.rows[0];

  const safeUsername = (username || userId).toLowerCase().replace(/[^a-z0-9_]/g, '');
  const safeName = displayName || username || userId;
  const now = new Date().toISOString();

  await db.execute({
    sql: `INSERT OR IGNORE INTO users (id, username, display_name, balance, created_at)
          VALUES (?, ?, ?, ?, ?)`,
    args: [userId, safeUsername, safeName, DEFAULT_BALANCE, now]
  });

  const created = await db.execute({
    sql: 'SELECT * FROM users WHERE id = ?',
    args: [userId]
  });
  return created.rows[0];
}

async function getTopUsers(limit = 10) {
  const res = await db.execute({
    sql: 'SELECT id, username, display_name, balance FROM users ORDER BY balance DESC LIMIT ?',
    args: [limit]
  });
  return res.rows;
}

async function adjustBalance(userId, delta, { type, sender, receiver, reason, botOrderRef = null }) {
  const user = await ensureUser(userId);
  const current = Number(user.balance || 0);
  if (delta < 0 && current + delta < 0) {
    return { ok: false, balance: current };
  }
  const next = current + delta;
  await db.execute({
    sql: 'UPDATE users SET balance = ? WHERE id = ?',
    args: [next, userId]
  });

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
    bill: {
      receiptId,
      type,
      from: sender,
      to: receiver,
      amount: Math.abs(delta),
      balanceAfter: next,
      reason,
      botOrderRef,
      timestamp
    }
  };
}

async function getRecentBills(userId, limit = 5) {
  const res = await db.execute({
    sql: 'SELECT * FROM bills WHERE user_id = ? ORDER BY rowid DESC LIMIT ?',
    args: [userId, limit]
  });
  return res.rows;
}

async function saveMessage({ chatId, senderId, senderName, role = 'user', botMeta = null, title = null, content, bill = null }) {
  const now = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  await db.execute({
    sql: `INSERT INTO messages (chat_id, sender_id, sender_name, role, bot_meta, title, content, bill_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      chatId,
      senderId,
      senderName,
      role,
      botMeta ? JSON.stringify(botMeta) : null,
      title,
      content,
      bill ? JSON.stringify(bill) : null,
      now
    ]
  });
}

async function getMessages(chatId = 'main', limit = 100) {
  const res = await db.execute({
    sql: 'SELECT * FROM messages WHERE chat_id = ? ORDER BY id DESC LIMIT ?',
    args: [chatId, limit]
  });
  return res.rows.reverse().map((row) => ({
    id: row.id,
    chatId: row.chat_id,
    senderId: row.sender_id,
    senderName: row.sender_name,
    role: row.role,
    bot: row.bot_meta ? JSON.parse(row.bot_meta) : null,
    title: row.title,
    content: row.content,
    bill: row.bill_json ? JSON.parse(row.bill_json) : null,
    createdAt: row.created_at
  }));
}

async function clearChatMessages(chatId = 'main') {
  await db.execute({
    sql: 'DELETE FROM messages WHERE chat_id = ?',
    args: [chatId]
  });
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

async function updateDisplayName(userId, displayName) {
  await db.execute({
    sql: 'UPDATE users SET display_name = ? WHERE id = ?',
    args: [displayName, userId]
  });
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
  ensureUser,
  getTopUsers,
  adjustBalance,
  getRecentBills,
  saveMessage,
  getMessages,
  clearChatMessages,
  saveTicket,
  getUserTickets,
  updateDisplayName,
  savePoll
};
