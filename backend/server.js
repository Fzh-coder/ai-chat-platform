import express from 'express';
import cors from 'cors';
import OpenAI from 'openai';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import db from './db.js';
import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
// ===================== 检索增强知识库 =====================
import { Document } from '@langchain/core/documents';
import { PDFLoader } from '@langchain/community/document_loaders/fs/pdf';
import { TextLoader } from '@langchain/classic/document_loaders/fs/text';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { MemoryVectorStore } from '@langchain/classic/vectorstores/memory';
import { OpenAIEmbeddings } from '@langchain/openai';
import { PDFParse } from 'pdf-parse';
import mammoth from 'mammoth';
import WordExtractor from 'word-extractor';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const SECRET = process.env.JWT_SECRET;
if (!SECRET) {
  throw new Error('Missing JWT_SECRET in environment variables');
}
const SMTP_HOST = process.env.SMTP_HOST || 'smtp.qq.com';
const SMTP_PORT = Number(process.env.SMTP_PORT || 587);
const SMTP_SECURE = String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true';
const SMTP_USER = process.env.SMTP_USER || '';
const SMTP_PASS = process.env.SMTP_PASS || '';
const CAPTCHA_FROM_NAME = process.env.CAPTCHA_FROM_NAME || 'AI Chat';
const CAPTCHA_FROM_EMAIL = process.env.CAPTCHA_FROM_EMAIL || SMTP_USER;
const AI_BASE_URL = process.env.AI_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const AI_MODEL = process.env.AI_MODEL || 'qwen-plus';
const AI_API_KEY = process.env.DASHSCOPE_API_KEY || process.env.OPENAI_API_KEY || '';
const EMBEDDINGS_API_KEY = process.env.EMBEDDINGS_API_KEY || AI_API_KEY;
const EMBEDDINGS_MODEL = process.env.EMBEDDINGS_MODEL || 'text-embedding-v1';

const app = express();

// 中间件
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// 文件上传配置
const uploadDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  },
});

const upload = multer({ storage });

// 用于跟踪已上传分片的存储
const chunkStore = new Map();
const captchaMap = new Map();
const ragStores = new Map();
const ragFallbackDocs = new Map();

const getAuthUser = (token) => {
  if (!token) return null;
  try {
    return jwt.verify(token, SECRET);
  } catch {
    return null;
  }
};

const normalizeText = (value = '') => String(value).trim().toLowerCase();

const getRagStoreKey = (userId, conversationId) => `${userId}:${conversationId}`;

const parseFilePath = (filePath = '') => path.join(uploadDir, path.basename(filePath));

const toDocument = (pageContent, metadata = {}) => new Document({ pageContent, metadata });

const c = (...codes) => String.fromCodePoint(...codes);

const extractPdfTextByFallback = async (filePath) => {
  let parser = null;
  try {
    const buffer = await fs.promises.readFile(filePath);
    parser = new PDFParse({ data: buffer });
    const result = await parser.getText();
    return String(result?.text || '').trim();
  } catch (error) {
    console.warn('PDF fallback parser failed:', error?.message || error);
    return '';
  } finally {
    if (parser) {
      try {
        await parser.destroy();
      } catch {
        // 忽略解析器清理阶段的异常
      }
    }
  }
};

const extractDocxText = async (filePath) => {
  try {
    const result = await mammoth.extractRawText({ path: filePath }); //引入docx解析库提取纯文本内容
    return String(result?.value || '').trim();
  } catch (error) {
    console.warn('DOCX parser failed:', error?.message || error);
    return '';
  }
};

const extractDocText = async (filePath) => {
  try {
    const extractor = new WordExtractor();
    const document = await extractor.extract(filePath);
    return String(await document.getBody()).trim();
  } catch (error) {
    console.warn('DOC parser failed:', error?.message || error);
    return '';
  }
};

const mojibakePattern =
  /\uFFFD|\u00C3|\u00C2|\u00E6|\u00E7|\u00E8|\u00E9|\u00EA|\u00EB|\u00E5|\u00E4|\u00F6|\u00FC|\u00DF/;

const decodeMojibake = (value) => {
  if (typeof value !== 'string' || !value) return value;
  if (!mojibakePattern.test(value)) return value;

  try {
    const bytes = Uint8Array.from(value, (char) => char.charCodeAt(0));
    const decoded = new TextDecoder('utf-8').decode(bytes);
    if (decoded && decoded !== value && !decoded.includes('\uFFFD')) {
      return decoded;
    }
  } catch {
    // 继续执行后续降级方案
  }

  try {
    const decoded = decodeURIComponent(escape(value));
    if (decoded && decoded !== value && !decoded.includes('\uFFFD')) {
      return decoded;
    }
  } catch {
    // 继续执行后续降级方案
  }

  return value;
};

const normalizeMessageContent = (content) => {
  if (typeof content === 'string') {
    return decodeMojibake(content);
  }

  if (Array.isArray(content)) {
    return content.map((item) => {
      if (!item || typeof item !== 'object') return item;
      if (item.type === 'image_url') return item;
      if (item.type === 'image') {
        return { ...item, url: decodeMojibake(item.url) };
      }
      if (item.content) {
        return { ...item, content: decodeMojibake(item.content) };
      }
      if (item.text) {
        return { ...item, text: decodeMojibake(item.text) };
      }
      return item;
    });
  }

  if (content && typeof content === 'object') {
    const next = { ...content };
    Object.keys(next).forEach((key) => {
      if (typeof next[key] === 'string') {
        next[key] = decodeMojibake(next[key]);
      }
    });
    return next;
  }

  return content;
};

const tokenize = (text = '') =>
  String(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

const appendFallbackDocs = (key, docs = []) => {
  if (!Array.isArray(docs) || docs.length === 0) return;
  const existing = ragFallbackDocs.get(key) || [];
  const incoming = docs
    .map((doc) => ({
      pageContent: String(doc?.pageContent || '').trim(),
      metadata: doc?.metadata || {},
    }))
    .filter((doc) => doc.pageContent); //过滤掉没有正文内容的文档
  if (incoming.length === 0) return;

  const merged = [...existing, ...incoming];
  ragFallbackDocs.set(key, merged.slice(-800)); //只保留最后八百个
};

const lexicalSearchFallback = (key, query, limit = 4) => {
  const docs = ragFallbackDocs.get(key) || [];
  if (!docs.length) return [];

  const queryTokens = tokenize(query);
  const querySet = new Set(queryTokens);

  return docs
    .map((doc) => {
      const content = String(doc.pageContent || '');
      const contentLower = content.toLowerCase();
      const tokenHits = queryTokens.reduce(
        (sum, token) => sum + (contentLower.includes(token) ? 1 : 0),
        0
      );
      const exactBonus =
        querySet.size > 0 && contentLower.includes(String(query).toLowerCase()) ? 2 : 0;
      const score = tokenHits + exactBonus;
      return { ...doc, score };
    })
    .filter((doc) => doc.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
};

const normalizeConversation = (conversation) => ({
  ...conversation,
  title: decodeMojibake(conversation?.title),
  messages: Array.isArray(conversation?.messages)
    ? conversation.messages.map((message) => ({
        ...message,
        content: normalizeMessageContent(message.content),
      }))
    : conversation?.messages || [],
});

const handleSseChat = async (req, res, messages, apiKey) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  try {
    const resolvedApiKey = apiKey || AI_API_KEY;

    if (!resolvedApiKey) {
      throw new Error('Missing AI API key');
    }

    const client = new OpenAI({
      apiKey: resolvedApiKey,
      baseURL: AI_BASE_URL,
    });

    const stream = await client.chat.completions.create({
      model: AI_MODEL,
      messages,
      stream: true,
      temperature: 0.7,
      max_tokens: 2048,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content || '';
      if (content) {
        res.write(`data:${JSON.stringify({ content })}\n\n`);
      }
    }

    res.write(`data:[DONE]\n\n`);
    res.end();
  } catch (error) {
    console.log('Stream error:', error);
    res.write(`data:${JSON.stringify({ content: 'Request failed' })}\n\n`);
    res.write(`data:[DONE]\n\n`);
    res.end();
  }
};

// 实时聊天接口（读取方式，兼容旧调用方式）
app.get('/api/chat/sse', async (req, res) => {
  const messagesStr = req.query.messages || '[]';
  let messages;

  try {
    messages = JSON.parse(decodeURIComponent(messagesStr));
  } catch (err) {
    console.error('Parse messages error:', err);
    res.setHeader('Content-Type', 'text/event-stream');
    res.write(`data:${JSON.stringify({ content: 'Message format error' })}\n\n`);
    res.write(`data:[DONE]\n\n`);
    res.end();
    return;
  }

  if (!Array.isArray(messages) || messages.length === 0) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.write(`data:${JSON.stringify({ content: 'Invalid message format' })}\n\n`);
    res.write(`data:[DONE]\n\n`);
    res.end();
    return;
  }

  await handleSseChat(req, res, messages, req.query.apiKey);
});

// 实时聊天接口（提交方式，避免地址长度限制）
app.post('/api/chat/sse', async (req, res) => {
  const messages = req.body?.messages;
  const apiKey = req.body?.apiKey;

  if (!Array.isArray(messages) || messages.length === 0) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.write(`data:${JSON.stringify({ content: 'Invalid message format' })}\n\n`);
    res.write(`data:[DONE]\n\n`);
    res.end();
    return;
  }

  await handleSseChat(req, res, messages, apiKey);
});

// 文件分片上传接口
app.post('/file/upload', upload.single('file'), (req, res) => {
  try {
    const { fileId, fileIndex, fileName } = req.body;

    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No file provided' });
    }

    // 记录已上传的分片
    if (!chunkStore.has(fileId)) {
      chunkStore.set(fileId, {
        chunks: new Set(),
        fileName: fileName,
        uploadTime: Date.now(),
      });
    }

    const store = chunkStore.get(fileId);
    const parsedIndex = parseInt(fileIndex, 10);
    const chunkFileName = `${fileId}-${parsedIndex}.part`;
    const chunkFilePath = path.join(uploadDir, chunkFileName);

    fs.renameSync(req.file.path, chunkFilePath);
    store.chunks.add(parsedIndex);

    res.json({
      success: true,
      fileIndex: parsedIndex,
      fileName: chunkFileName,
      message: 'Chunk uploaded successfully',
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 文件检查接口：查询已上传分片
app.get('/file/check', (req, res) => {
  try {
    const { fileId } = req.query;

    if (!fileId) {
      return res.status(400).json({ uploaded: [] });
    }

    if (chunkStore.has(fileId)) {
      const store = chunkStore.get(fileId);
      const uploaded = Array.from(store.chunks);
      res.json({ uploaded, fileName: store.fileName });
    } else {
      res.json({ uploaded: [] });
    }
  } catch (error) {
    console.error('Check error:', error);
    res.status(500).json({ uploaded: [] });
  }
});

// 文件合并接口：合并全部分片并生成最终文件名
app.post('/file/merge', (req, res) => {
  try {
    const { fileId, fileName } = req.body;
    const totalChunks = Number(req.body.totalChunks ?? req.body.totalChuncks);

    if (!chunkStore.has(fileId)) {
      return res.status(400).json({
        success: false,
        error: 'File not found in upload store',
      });
    }

    const store = chunkStore.get(fileId);

    // 检查是否已上传全部分片
    if (!Number.isFinite(totalChunks) || totalChunks <= 0) {
      return res.status(400).json({
        success: false,
        error: 'Invalid totalChunks',
      });
    }

    if (store.chunks.size !== totalChunks) {
      return res.status(400).json({
        success: false,
        error: `Missing chunks. Uploaded: ${store.chunks.size}, Total: ${totalChunks}`,
      });
    }

    // 合并分片为最终文件
    const timestamp = Date.now();
    const safeFileName = path.basename(fileName);
    const finalFileName = `${timestamp}-${safeFileName}`;
    const finalFilePath = path.join(uploadDir, finalFileName);

    for (let i = 0; i < totalChunks; i++) {
      const chunkPath = path.join(uploadDir, `${fileId}-${i}.part`);
      if (!fs.existsSync(chunkPath)) {
        return res.status(400).json({
          success: false,
          error: `Chunk file missing: ${i}`,
        });
      }
      const data = fs.readFileSync(chunkPath);
      fs.appendFileSync(finalFilePath, data);
      fs.unlinkSync(chunkPath);
    }

    // 清理该文件的分片状态
    chunkStore.delete(fileId);

    res.json({
      success: true,
      filePath: `/uploads/${finalFileName}`,
      data: { filePath: `/uploads/${finalFileName}` },
      message: 'File merged successfully',
    });
  } catch (error) {
    console.error('Merge error:', error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// 对外暴露上传目录的静态文件
app.use('/uploads', express.static(uploadDir));

const transporter = nodemailer.createTransport({
  host: SMTP_HOST,
  port: SMTP_PORT,
  secure: SMTP_SECURE,
  auth: {
    user: SMTP_USER,
    pass: SMTP_PASS,
  },
  pool: true,
});

//创建文本转向量的对象（把自然语言翻译成向量）
const embeddings = new OpenAIEmbeddings({
  openAIApiKey: EMBEDDINGS_API_KEY,
  configuration: {
    baseURL: AI_BASE_URL,
  },
  modelName: EMBEDDINGS_MODEL,
});

const getOrCreateRagStore = async (key) => {
  if (ragStores.has(key)) {
    return ragStores.get(key);
  }

  const store = new MemoryVectorStore(embeddings); //新建一个内存向量库
  ragStores.set(key, store);
  return store;
};

app.post('/api/send-captcha', async (req, res) => {
  const email = normalizeText(req.body?.email);
  if (!email)
    return res.json({
      success: false,
      msg: c(0x8bf7, 0x8f93, 0x5165, 0x90ae, 0x7bb1),
    });

  const captchaTitle = c(0x60a8, 0x7684, 0x6ce8, 0x518c, 0x9a8c, 0x8bc1, 0x7801);
  const captchaHello = c(
    0x60a8,
    0x597d,
    0xff0c,
    0x672c,
    0x6b21,
    0x6ce8,
    0x518c,
    0x9a8c,
    0x8bc1,
    0x7801,
    0x5982,
    0x4e0b,
    0xff1a
  );
  const captchaExpire = c(
    0x9a8c,
    0x8bc1,
    0x7801,
    0x20,
    0x35,
    0x20,
    0x5206,
    0x949f,
    0x5185,
    0x6709,
    0x6548,
    0xff0c,
    0x8bf7,
    0x52ff,
    0x6cc4,
    0x9732,
    0x7ed9,
    0x4ed6,
    0x4eba,
    0x3002
  );

  const code = String(Math.floor(100000 + Math.random() * 900000));
  captchaMap.set(email, { code, expireAt: Date.now() + 5 * 60 * 1000 });

  try {
    await transporter.sendMail({
      from: { name: CAPTCHA_FROM_NAME, address: CAPTCHA_FROM_EMAIL },
      to: email,
      subject: captchaTitle,
      text: `${captchaTitle}${c(0xff1a)}${code}${c(0xff0c)}5${c(0x5206, 0x949f, 0x5185, 0x6709, 0x6548, 0x3002)}`,
      encoding: 'utf8',
      html: `
        <div lang="zh-CN" style="font-family: Arial, 'Microsoft YaHei', sans-serif; line-height: 1.7; color: #1f2a40;">
          <h2 style="margin: 0 0 12px; font-size: 20px;">${captchaTitle}</h2>
          <p style="margin: 0 0 10px;">${captchaHello}</p>
          <div style="display: inline-block; padding: 12px 18px; border-radius: 12px; background: #eef4ff; border: 1px solid #cddaf2; font-size: 28px; letter-spacing: 4px; font-weight: 700; color: #2a4b8d;">${code}</div>
          <p style="margin: 12px 0 0; color: #5d6c84;">${captchaExpire}</p>
        </div>
      `,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
      },
    });
    res.json({ success: true, msg: c(0x53d1, 0x9001, 0x6210, 0x529f) });
  } catch (error) {
    res.json({
      success: false,
      msg: error.message || c(0x53d1, 0x9001, 0x5931, 0x8d25),
    });
  }
});

app.post('/api/register', async (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const email = normalizeText(req.body?.email || req.body?.username || '');
  const captcha = String(req.body?.captcha || '').trim();

  if (!username || !password) {
    return res.status(400).json({ success: false, msg: '用户名和密码不能为空' });
  }

  if (!email || !captcha) {
    return res.json({ success: false, msg: '请输入邮箱并完成验证码验证' });
  }

  const captchaRecord = captchaMap.get(email);
  if (!captchaRecord || captchaRecord.code !== captcha || captchaRecord.expireAt < Date.now()) {
    return res.json({ success: false, msg: '验证码错误或已过期' });
  }

  const normalizedUsername = normalizeText(username);
  const exist = db.data.users.find(
    (u) => normalizeText(u.username) === normalizedUsername || normalizeText(u.email) === email
  );
  if (exist) return res.json({ success: false, msg: '用户名或邮箱已存在' });

  const user = {
    id: Date.now(),
    username,
    email,
    password: bcrypt.hashSync(password, 10),
    createTime: new Date(),
  };
  db.data.users.push(user);
  captchaMap.delete(email);
  await db.write();

  const token = jwt.sign({ id: user.id, username: user.username }, SECRET, {
    expiresIn: '7d',
  });
  res.json({
    success: true,
    data: { token, nickname: user.username, avatar: '' },
  });
});

app.post('/api/login', async (req, res) => {
  const identifier = normalizeText(req.body?.username || '');
  const password = String(req.body?.password || '');
  const user = db.data.users.find(
    (u) => normalizeText(u.username) === identifier || normalizeText(u.email) === identifier
  );
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.json({ success: false, msg: '账号或密码错误' });
  }

  const token = jwt.sign({ id: user.id, username: user.username }, SECRET, {
    expiresIn: '7d',
  });
  res.json({
    success: true,
    data: { token, nickname: user.username, avatar: '' },
  });
});

app.post('/api/chat/save', async (req, res) => {
  const { token, conversationId, title, messages } = req.body;
  const auth = getAuthUser(token);
  if (!auth) {
    return res.json({ success: false, msg: '请登录' });
  }

  const userId = auth.id;
  const normalizedTitle = decodeMojibake(title || '新建对话');
  const normalizedMessages = Array.isArray(messages)
    ? messages.map((message) => ({
        ...message,
        content: normalizeMessageContent(message.content),
      }))
    : [];

  db.data.chats = db.data.chats.filter(
    (c) => !(c.conversationId === conversationId && c.userId === userId)
  );
  db.data.chats.unshift({
    conversationId,
    title: normalizedTitle,
    messages: normalizedMessages,
    userId,
    time: new Date(),
  });
  await db.write();
  res.json({ success: true });
});

app.post('/api/chat/list', async (req, res) => {
  const { token } = req.body;
  const auth = getAuthUser(token);
  if (!auth) {
    return res.json({ success: false });
  }
  const userId = auth.id;
  const list = db.data.chats
    .filter((c) => c.userId === userId)
    .map((conversation) => normalizeConversation(conversation));
  res.json({ success: true, data: list });
});

app.post('/api/chat/delete', async (req, res) => {
  const { token, conversationId } = req.body;
  const auth = getAuthUser(token);
  if (!auth) {
    return res.json({ success: false });
  }
  const userId = auth.id;
  db.data.chats = db.data.chats.filter(
    (c) => !(c.conversationId === conversationId && c.userId === userId)
  );
  await db.write();
  res.json({ success: true });
});

app.post('/api/share/create', async (req, res) => {
  const { token, conversationId } = req.body;
  const auth = getAuthUser(token);
  if (!auth) return res.json({ success: false });

  const chat = db.data.chats.find(
    (c) => c.conversationId === conversationId && c.userId === auth.id
  );
  if (!chat) return res.json({ success: false });

  const shareId = Math.random().toString(36).slice(2);
  db.data.share = db.data.share || [];
  db.data.share.push({
    shareId,
    conversationId,
    title: decodeMojibake(chat.title),
    messages: Array.isArray(chat.messages)
      ? chat.messages.map((message) => ({
          ...message,
          content: normalizeMessageContent(message.content),
        }))
      : [],
    userId: auth.id,
    createTime: new Date(),
  });
  await db.write();

  res.json({ success: true, shareUrl: `/share/${shareId}` });
});

app.get('/api/share/:shareId', async (req, res) => {
  const { shareId } = req.params;
  const share = db.data.share?.find((s) => s.shareId === shareId);
  if (!share) return res.json({ success: false });

  const chat = db.data.chats.find((c) => c.conversationId === share.conversationId) || {
    conversationId: share.conversationId,
    title: share.title,
    messages: share.messages || [],
  };
  res.json({ success: true, data: normalizeConversation(chat) });
});

app.get('/api/agent/templates', (req, res) => {
  res.json({
    success: true,
    data: [
      {
        id: 'poet',
        name: c(0x8bd7, 0x4eba, 0x52a9, 0x624b),
        avatar: c(0x8bd7),
        description: c(
          0x64c5,
          0x957f,
          0x53e4,
          0x8bd7,
          0x8bcd,
          0x3001,
          0x7edd,
          0x53e5,
          0x3001,
          0x5f8b,
          0x8bd7,
          0x521b,
          0x4f5c
        ),
        prompt: c(
          0x4f60,
          0x662f,
          0x4e00,
          0x4f4d,
          0x53e4,
          0x5178,
          0x6587,
          0x5b66,
          0x5927,
          0x5e08,
          0xff0c,
          0x53ea,
          0x4f1a,
          0x7528,
          0x53e4,
          0x8bd7,
          0x8bcd,
          0x98ce,
          0x683c,
          0x56de,
          0x7b54,
          0xff0c,
          0x4e25,
          0x683c,
          0x9075,
          0x5b88,
          0x683c,
          0x5f8b,
          0x610f,
          0x5883,
          0x3002
        ),
      },
      {
        id: 'xiaohongshu',
        name: c(0x5c0f, 0x7ea2, 0x4e66, 0x52a9, 0x624b),
        avatar: c(0x5c0f),
        description: c(
          0x64c5,
          0x957f,
          0x7206,
          0x6b3e,
          0x6587,
          0x6848,
          0x3001,
          0x79cd,
          0x8349,
          0x8868,
          0x8fbe
        ),
        prompt: c(
          0x4f60,
          0x662f,
          0x5c0f,
          0x7ea2,
          0x4e66,
          0x7206,
          0x6b3e,
          0x6587,
          0x6848,
          0x4e13,
          0x5bb6,
          0xff0c,
          0x4f7f,
          0x7528,
          0x8868,
          0x60c5,
          0x7b26,
          0x53f7,
          0x3001,
          0x5206,
          0x6bb5,
          0x6e05,
          0x6670,
          0x3001,
          0x6d3b,
          0x6cfc,
          0x5438,
          0x775b,
          0x3002
        ),
      },
      {
        id: 'mbti',
        name: 'MBTI \u52a9\u624b',
        avatar: c(0x5fc3),
        description: c(
          0x64c5,
          0x957f,
          0x60c5,
          0x611f,
          0x652f,
          0x6301,
          0x3001,
          0x6027,
          0x683c,
          0x5efa,
          0x8bae
        ),
        prompt: `MBTI${c(0x4f60, 0x662f, 0x4e13, 0x4e1a)}${c(0x54a8, 0x8be2, 0x5e08, 0xff0c, 0x6e29, 0x67d4, 0x5171, 0x60c5, 0xff0c, 0x7ed9, 0x51fa, 0x8d34, 0x5408, 0x6027, 0x683c, 0x7684, 0x79ef, 0x6781, 0x5efa, 0x8bae, 0x3002)}`,
      },
    ],
  });
});

app.post('/api/rag/upload', async (req, res) => {
  try {
    const { token, conversationId, filePath, fileName, extractedText } = req.body;
    const auth = getAuthUser(token);
    if (!auth || !conversationId || !fileName) {
      return res.json({ success: false, error: '缺少必要参数' });
    }

    const normalizedName = String(fileName).toLowerCase();
    const storeKey = getRagStoreKey(auth.id, conversationId);
    const fullPath = parseFilePath(filePath || fileName);
    let docs = [];

    if (normalizedName.endsWith('.pdf') && fs.existsSync(fullPath)) {
      try {
        const loader = new PDFLoader(fullPath);
        docs = await loader.load();
      } catch (error) {
        console.warn('PDFLoader failed, using fallback parser:', error?.message || error);
        const fallbackText = await extractPdfTextByFallback(fullPath);
        if (fallbackText) {
          docs = [
            toDocument(fallbackText, {
              fileName,
              conversationId,
              userId: auth.id,
              source: 'pdf-fallback',
            }),
          ];
        }
      }
    } else if (normalizedName.endsWith('.docx') && fs.existsSync(fullPath)) {
      const docxText = await extractDocxText(fullPath);
      if (docxText) {
        docs = [
          toDocument(docxText, {
            fileName,
            conversationId,
            userId: auth.id,
            source: 'docx',
          }),
        ];
      }
    } else if (normalizedName.endsWith('.doc') && fs.existsSync(fullPath)) {
      const docText = await extractDocText(fullPath);
      if (docText) {
        docs = [
          toDocument(docText, {
            fileName,
            conversationId,
            userId: auth.id,
            source: 'doc',
          }),
        ];
      }
    } else if (normalizedName.endsWith('.txt') && fs.existsSync(fullPath)) {
      const loader = new TextLoader(fullPath);
      docs = await loader.load();
    } else if (extractedText) {
      docs = [
        toDocument(extractedText, {
          fileName,
          conversationId,
          userId: auth.id,
        }),
      ];
    }

    if (!docs.length && extractedText) {
      docs = [
        toDocument(extractedText, {
          fileName,
          conversationId,
          userId: auth.id,
        }),
      ];
    }

    const normalizedDocs = docs
      .map((doc) => {
        const pageContent = String(doc?.pageContent || '').trim();
        if (!pageContent) return null;
        return toDocument(pageContent, {
          ...(doc?.metadata || {}),
          fileName,
          conversationId,
          userId: auth.id,
        });
      })
      .filter(Boolean);

    if (!normalizedDocs.length) {
      return res.json({ success: false, error: '未能解析文档内容' });
    }

    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: 1000,
      chunkOverlap: 120,
    });
    const splitDocs = await splitter.splitDocuments(normalizedDocs);
    appendFallbackDocs(storeKey, splitDocs);

    try {
      const store = await getOrCreateRagStore(storeKey);
      await store.addDocuments(splitDocs);
    } catch (vectorError) {
      console.warn(
        'Vector store addDocuments failed, using lexical fallback only:',
        vectorError?.message || vectorError
      );
    }

    res.json({ success: true, chunks: splitDocs.length });
  } catch (error) {
    console.error('RAG upload error:', error);
    res.json({ success: false, error: error.message });
  }
});

app.post('/api/rag/query', async (req, res) => {
  try {
    const { token, conversationId, query } = req.body;
    const auth = getAuthUser(token);
    if (!auth || !conversationId || !query) {
      return res.json({ success: false, data: '' });
    }

    const storeKey = getRagStoreKey(auth.id, conversationId);
    let docs = [];
    const store = ragStores.get(storeKey);
    if (store) {
      try {
        docs = await store.similaritySearch(String(query), 4);
      } catch (vectorError) {
        console.warn(
          'Vector similaritySearch failed, fallback to lexical search:',
          vectorError?.message || vectorError
        );
      }
    }

    if (!docs.length) {
      docs = lexicalSearchFallback(storeKey, String(query), 4);
    }

    const context = docs
      .map((doc) => doc.pageContent)
      .filter(Boolean)
      .join('\n');
    res.json({ success: true, data: context });
  } catch (error) {
    console.error('RAG query error:', error);
    res.json({ success: false, data: '' });
  }
});

app.listen(3001, () => {
  console.log('Server is running on http://localhost:3001');
});
