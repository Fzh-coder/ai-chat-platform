import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { JSONFilePreset } from 'lowdb/node';

const defaultData = {
  users: [],
  chats: [],
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.join(__dirname, 'db.json');
const legacyDbPath = path.join(__dirname, '..', 'db.json');

const normalizeKey = (value = '') => String(value).trim().toLowerCase();

const getUserKey = (user = {}) => {
  if (user.id) return `id:${user.id}`;
  return `user:${normalizeKey(user.username)}:${normalizeKey(user.email)}`;
};

const getChatKey = (chat = {}) => (chat.conversationId ? `chat:${chat.conversationId}` : null);

const getShareKey = (share = {}) => (share.shareId ? `share:${share.shareId}` : null);

const readLegacyDb = () => {
  if (!fs.existsSync(legacyDbPath)) return null;

  try {
    const raw = fs.readFileSync(legacyDbPath, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const mergeUniqueRecords = (currentRecords = [], legacyRecords = [], getKey) => {
  const merged = [...currentRecords];
  const seen = new Set(currentRecords.map((item) => getKey(item)).filter(Boolean));

  legacyRecords.forEach((item) => {
    const key = getKey(item);
    if (!key || seen.has(key)) return;
    merged.push(item);
    seen.add(key);
  });

  return merged;
};

const db = await JSONFilePreset(dbPath, defaultData);
await db.read();

const legacyDb = readLegacyDb();
if (legacyDb) {
  const nextUsers = mergeUniqueRecords(db.data.users || [], legacyDb.users || [], getUserKey);
  const nextChats = mergeUniqueRecords(db.data.chats || [], legacyDb.chats || [], getChatKey);
  const nextShares = mergeUniqueRecords(db.data.share || [], legacyDb.share || [], getShareKey);

  const dataChanged =
    nextUsers.length !== (db.data.users || []).length ||
    nextChats.length !== (db.data.chats || []).length ||
    nextShares.length !== (db.data.share || []).length;

  if (dataChanged) {
    db.data.users = nextUsers;
    db.data.chats = nextChats;
    db.data.share = nextShares;
    await db.write();
  }
}

export default db;
