import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, hashPassword, verifyPassword, sha256 } from './db.js';
import { askAI, createClient, OFFTOPIC_REPLY } from './ai.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PUBLIC = join(ROOT, 'public');
const SLIDE = join(ROOT, 'slide');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};
const APP_CSP = "default-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";
// Code của học sinh chạy ở origin rỗng: không đọc được cookie hay gọi API bằng tài khoản đang đăng nhập.
const PREVIEW_CSP =
  "sandbox allow-scripts allow-modals allow-pointer-lock allow-forms; form-action 'none'; default-src https: data: blob: 'unsafe-inline' 'unsafe-eval'; frame-ancestors 'self'";

const SESSION_MS = 7 * 24 * 3600e3;
const MAX_TEXT = 12000;
const HISTORY = 20;
const MAX_FILES = 4;
const MAX_IMAGE = 3e6;
const MAX_FILE_CHARS = 40000;
const LOGIN_FAILS = 8;
const LOGIN_WINDOW = 10 * 60e3;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
// claude-sonnet-5-5 -> Claude Sonnet 5.5
const modelName = (id) => id.replace(/(\d)-(?=\d)/g, '$1.').replace(/-/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase());
const bad = (message) => new HttpError(400, message);

// Nhận dạng ảnh theo nội dung thật, không tin tên hay kiểu do trình duyệt gửi lên.
function imageType(b) {
  if (b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png';
  if (b.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

function readFiles(list, taken) {
  if (list == null) return [];
  if (!Array.isArray(list) || list.length > MAX_FILES) throw bad(`Mỗi tin gửi tối đa ${MAX_FILES} tệp`);
  let chars = 0;
  return list.map((f) => {
    if (typeof f?.name !== 'string' || typeof f.data !== 'string') throw bad('Tệp không hợp lệ');
    // Tên không dấu, không khoảng trắng để dùng thẳng được trong code.
    const clean = f.name.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\w.-]+/g, '-').replace(/^[-.]+/, '').slice(-60) || 'tep.txt';
    const [, base, ext] = /^(.*?)(\.\w+)?$/.exec(clean);
    let name = clean;
    for (let n = 2; taken.has(name); n++) name = `${base}-${n}${ext ?? ''}`;
    taken.add(name);
    const data = Buffer.from(f.data, 'base64');
    const type = imageType(data);
    if (type) {
      if (data.length > MAX_IMAGE) throw bad(`Ảnh "${name}" quá nặng`);
      return { name, type, lines: null, data };
    }
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(data); } catch { /* lỗi bên dưới */ }
    if (!text?.trim() || text.includes('\0')) throw bad(`Không đọc được "${name}"`);
    chars += text.length;
    if (chars > MAX_FILE_CHARS) throw bad(`Dữ liệu dài quá ${MAX_FILE_CHARS.toLocaleString('vi')} ký tự. Em bớt dòng hoặc bớt cột rồi gửi lại nhé.`);
    return { name, type: 'text/plain', lines: text.trimEnd().split('\n').length, data };
  });
}

export async function createApp(cfg) {
  const db = openDb(cfg.dbFile);
  const ai = cfg.apiKey ? createClient(cfg) : null;
  const sql = (q) => db.prepare(q);
  const q = {
    userByName: sql('SELECT * FROM users WHERE username = ?'),
    userById: sql('SELECT * FROM users WHERE id = ?'),
    addUser: sql('INSERT INTO users (username, name, password, role, quota) VALUES (?, ?, ?, ?, ?)'),
    students: sql("SELECT id, username, name, quota, used, offtopic, disabled FROM users WHERE role = 'student' ORDER BY name, username"),
    take: sql('UPDATE users SET used = used + 1 WHERE id = ? AND used < quota AND disabled = 0'),
    refund: sql('UPDATE users SET used = MAX(used - 1, 0) WHERE id = ?'),
    flag: sql('UPDATE users SET offtopic = offtopic + 1 WHERE id = ?'),
    addSession: sql('INSERT INTO sessions VALUES (?, ?, ?)'),
    session: sql('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ? AND u.disabled = 0'),
    dropSession: sql('DELETE FROM sessions WHERE token = ?'),
    dropUserSessions: sql('DELETE FROM sessions WHERE user_id = ?'),
    dropExpired: sql('DELETE FROM sessions WHERE expires < ?'),
    chats: sql('SELECT id, title FROM chats WHERE user_id = ? ORDER BY updated DESC, id DESC'),
    chat: sql('SELECT * FROM chats WHERE id = ? AND user_id = ?'),
    addChat: sql('INSERT INTO chats (user_id, title, updated) VALUES (?, ?, ?)'),
    touchChat: sql('UPDATE chats SET updated = ? WHERE id = ?'),
    dropChat: sql('DELETE FROM chats WHERE id = ?'),
    messages: sql('SELECT id, role, text, offtopic, thinking, ms FROM messages WHERE chat_id = ? ORDER BY id'),
    context: sql('SELECT id, role, text FROM (SELECT id, role, text FROM messages WHERE chat_id = ? AND offtopic = 0 ORDER BY id DESC LIMIT ?) ORDER BY id'),
    flagMessage: sql('UPDATE messages SET offtopic = 1 WHERE id = ?'),
    dropMessage: sql('DELETE FROM messages WHERE id = ?'),
    addFile: sql('INSERT INTO files (message_id, name, type, lines, data) VALUES (?, ?, ?, ?, ?)'),
    chatFiles: sql('SELECT f.id, f.message_id, f.name, f.type, f.lines FROM files f JOIN messages m ON m.id = f.message_id WHERE m.chat_id = ? ORDER BY f.id'),
    messageFiles: sql('SELECT name, type, data FROM files WHERE message_id = ? ORDER BY id'),
    file: sql('SELECT f.type, f.data FROM files f JOIN messages m ON m.id = f.message_id JOIN chats c ON c.id = m.chat_id WHERE f.id = ? AND c.user_id = ?'),
    addMessage: sql('INSERT INTO messages (chat_id, role, text, offtopic, thinking, ms) VALUES (?, ?, ?, ?, ?, ?)'),
  };
  q.dropExpired.run(Date.now());

  if (!sql("SELECT 1 FROM users WHERE role = 'admin'").get()) {
    const password = cfg.adminPassword || randomBytes(9).toString('base64url');
    q.addUser.run('admin', 'Giáo viên', await hashPassword(password), 'admin', 1000000);
    if (!cfg.adminPassword) console.log(`\n  Tài khoản giáo viên vừa tạo:  admin / ${password}\n  Lưu lại ngay, mật khẩu này không hiện lần nữa.\n`);
  }
  // Máy chủ miễn phí xoá ổ đĩa mỗi lần khởi động lại, nên tài khoản lớp được tạo lại từ biến môi trường.
  if (cfg.seedStudents && cfg.seedPassword && !q.students.get()) {
    for (let i = 1; i <= Math.min(cfg.seedStudents, 100); i++) {
      if (!q.userByName.get(`test${i}`)) q.addUser.run(`test${i}`, `Học sinh ${i}`, await hashPassword(cfg.seedPassword), 'student', cfg.quota);
    }
  }
  const dummyHash = await hashPassword(randomBytes(9).toString('hex'));

  const fails = new Map(); // "ip|username" -> { n, until }
  const busy = new Set(); // user đang chờ AI trả lời

  const publicUser = (u) => ({ name: u.name, username: u.username, role: u.role, quota: u.quota, used: u.used });

  function json(res, status, data, headers = {}) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
    res.end(JSON.stringify(data));
  }

  const publicFile = (f) => ({ id: f.id, name: f.name, image: f.type.startsWith('image/'), lines: f.lines });

  async function body(req, max = 256 * 1024) {
    // Chỉ nhận JSON: form ở trang khác không thể gửi kiểu này nếu chưa qua CORS.
    if (!req.headers['content-type']?.startsWith('application/json')) throw new HttpError(415, 'Cần dữ liệu JSON');
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > max) throw new HttpError(413, 'Nội dung quá dài');
      chunks.push(c);
    }
    try {
      const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (data && typeof data === 'object') return data;
    } catch { /* rơi xuống lỗi bên dưới */ }
    throw bad('Dữ liệu không hợp lệ');
  }

  const cookieToken = (req) => /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
  const cookie = (value, maxAge) =>
    `sid=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${cfg.secureCookie ? '; Secure' : ''}`;

  function auth(req, role) {
    const token = cookieToken(req);
    const user = token && q.session.get(sha256(token), Date.now());
    if (!user) throw new HttpError(401, 'Em cần đăng nhập lại');
    if (role && user.role !== role) throw new HttpError(403, 'Chỉ giáo viên dùng được trang này');
    return user;
  }

  const str = (v) => (typeof v === 'string' ? v.trim() : '');

  async function login(req, res) {
    const data = await body(req);
    const username = str(data.username).toLowerCase().slice(0, 64);
    const password = typeof data.password === 'string' ? data.password.slice(0, 200) : '';
    const key = `${req.socket.remoteAddress}|${username}`;
    const now = Date.now();
    if (fails.size > 5000) for (const [k, f] of fails) if (f.until < now) fails.delete(k);
    let f = fails.get(key);
    if (!f || f.until < now) fails.set(key, (f = { n: 0, until: now + LOGIN_WINDOW }));
    // Đếm trước khi băm để nhiều yêu cầu song song không lách được giới hạn.
    if (++f.n > LOGIN_FAILS) throw new HttpError(429, 'Sai quá nhiều lần. Thử lại sau 10 phút hoặc nhờ giáo viên đặt lại mật khẩu.');
    const user = q.userByName.get(username);
    const ok = await verifyPassword(password, user?.password ?? dummyHash);
    if (!user || !ok) throw new HttpError(401, 'Sai tên đăng nhập hoặc mật khẩu');
    if (user.disabled) throw new HttpError(403, 'Tài khoản đang bị khoá. Em hỏi giáo viên nhé.');
    fails.delete(key);
    const token = randomBytes(32).toString('base64url');
    q.addSession.run(sha256(token), user.id, now + SESSION_MS);
    json(res, 200, { user: publicUser(user) }, { 'set-cookie': cookie(token, SESSION_MS / 1000) });
  }

  async function send(req, res) {
    const user = auth(req);
    const data = await body(req, 18e6);
    const text = str(data.text);
    if (!text && !data.files?.length) throw bad('Em chưa nhập gì');
    if (text.length > MAX_TEXT) throw bad(`Tin nhắn dài quá ${MAX_TEXT.toLocaleString('vi')} ký tự. Em chỉ dán phần code cần hỏi nhé.`);
    let chat = null;
    if (data.chatId != null) {
      chat = Number.isInteger(data.chatId) && q.chat.get(data.chatId, user.id);
      if (!chat) throw new HttpError(404, 'Không tìm thấy đoạn chat này');
    }
    const taken = new Set(chat ? q.chatFiles.all(chat.id).map((f) => f.name) : []);
    const files = readFiles(data.files, taken);
    if (!ai) throw new HttpError(503, 'AI chưa được kết nối. Giáo viên cần thêm AI_API_KEY vào file .env.');
    if (busy.has(user.id)) throw new HttpError(409, 'AI đang trả lời tin trước. Đợi một chút nhé.');
    if (!q.take.run(user.id).changes) throw new HttpError(403, 'Em đã dùng hết lượt nhắn. Nhờ giáo viên cấp thêm nhé.');

    busy.add(user.id);
    const isNew = !chat;
    const started = Date.now();
    let reply = '';
    let thinking = '';
    let offtopic = false;
    try {
      if (isNew) {
        const title = (text || files.map((f) => f.name).join(', ')).replace(/\s+/g, ' ').slice(0, 60);
        chat = { id: Number(q.addChat.run(user.id, title, Date.now()).lastInsertRowid), title };
      }
      const history = q.context.all(chat.id, HISTORY);
      if (history[0]?.role === 'model') history.shift();
      for (const m of history) if (m.role === 'user') m.files = q.messageFiles.all(m.id);
      const mine = Number(q.addMessage.run(chat.id, 'user', text, 0, null, null).lastInsertRowid);
      const saved = files.map((f) => publicFile({ ...f, id: Number(q.addFile.run(mine, f.name, f.type, f.lines, f.data).lastInsertRowid) }));
      history.push({ id: mine, role: 'user', text, files });

      res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
      const emit = (o) => { if (!res.destroyed) res.write(JSON.stringify(o) + '\n'); };
      emit({ chat: { id: chat.id, title: chat.title }, files: saved });

      let failed = false;
      try {
        // Học sinh đóng tab thì vẫn nhận nốt và lưu, để mở lại còn thấy câu trả lời.
        for await (const part of askAI(ai, history, { model: cfg.model, signal: AbortSignal.timeout(300e3) })) {
          if (part.think) {
            thinking += part.think;
            emit({ think: part.think });
            continue;
          }
          if (part.offtopic) {
            offtopic = true;
            reply = OFFTOPIC_REPLY;
          } else reply += part.text;
          emit({ text: part.offtopic ? reply : part.text, offtopic });
        }
      } catch (e) {
        failed = true;
        console.error('Lỗi AI:', e.status ?? '', e.message);
        emit({
          error: e.status === 429
            ? 'Nhiều bạn đang dùng cùng lúc. Đợi khoảng một phút rồi gửi lại nhé.'
            : 'Kết nối tới AI bị gián đoạn. Em gửi lại nhé.',
          refunded: !reply,
        });
      }

      if (failed && !reply) {
        q.refund.run(user.id);
        q.dropMessage.run(mine);
        if (isNew) q.dropChat.run(chat.id);
      } else {
        q.addMessage.run(chat.id, 'model', reply, offtopic ? 1 : 0, offtopic ? null : thinking, offtopic ? null : Date.now() - started);
        q.touchChat.run(Date.now(), chat.id);
        if (offtopic) {
          q.flagMessage.run(mine);
          q.flag.run(user.id);
        }
      }
      emit({ user: publicUser(q.userById.get(user.id)) });
      res.end();
    } finally {
      busy.delete(user.id);
    }
  }

  // Không dùng ký tự dễ nhầm (0/o, 1/l/i) vì học sinh chép tay.
  const easyPassword = () => Array.from(randomBytes(8), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

  async function addStudents(req, res) {
    auth(req, 'admin');
    const { students } = await body(req);
    if (!Array.isArray(students) || !students.length || students.length > 100) throw bad('Nhập từ 1 đến 100 học sinh');
    const rows = students.map((s) => ({ username: str(s?.username).toLowerCase(), name: str(s?.name).slice(0, 80) }));
    const seen = new Set();
    for (const r of rows) {
      if (!/^[a-z0-9._-]{3,32}$/.test(r.username)) throw bad(`Tên đăng nhập "${r.username}" không hợp lệ: 3 đến 32 ký tự, chỉ chữ không dấu, số và . _ -`);
      if (seen.has(r.username) || q.userByName.get(r.username)) throw bad(`Tên đăng nhập "${r.username}" bị trùng`);
      seen.add(r.username);
      r.password = easyPassword();
    }
    const hashes = await Promise.all(rows.map((r) => hashPassword(r.password)));
    db.exec('BEGIN');
    try {
      rows.forEach((r, i) => q.addUser.run(r.username, r.name || r.username, hashes[i], 'student', cfg.quota));
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      if (/UNIQUE/.test(e.message)) throw bad('Có tên đăng nhập bị trùng');
      throw e;
    }
    json(res, 201, { created: rows });
  }

  async function editStudent(req, res, id) {
    auth(req, 'admin');
    const { action } = await body(req);
    const user = q.userById.get(id);
    if (user?.role !== 'student') throw new HttpError(404, 'Không tìm thấy học sinh');
    let password;
    if (action === 'refill') sql('UPDATE users SET used = 0 WHERE id = ?').run(id);
    else if (action === 'toggle') sql('UPDATE users SET disabled = 1 - disabled WHERE id = ?').run(id);
    else if (action === 'password') {
      password = easyPassword();
      sql('UPDATE users SET password = ? WHERE id = ?').run(await hashPassword(password), id);
      q.dropUserSessions.run(id);
    } else throw bad('Thao tác không hợp lệ');
    json(res, 200, { password });
  }

  async function file(res, pathname, dir = PUBLIC) {
    const target = join(dir, pathname === '/' ? 'index.html' : pathname);
    const type = TYPES[extname(target)];
    if (!type || !target.startsWith(dir + sep)) throw new HttpError(404, 'Không tìm thấy');
    const data = await readFile(target).catch(() => { throw new HttpError(404, 'Không tìm thấy'); });
    res.writeHead(200, {
      'content-type': type,
      'cache-control': pathname.startsWith('/fonts/') && type === 'font/woff2' ? 'public, max-age=31536000, immutable'
        : pathname === '/three.js' ? 'public, max-age=604800' : 'no-cache',
      'content-security-policy': pathname === '/preview.html' ? PREVIEW_CSP : APP_CSP,
    });
    res.end(data);
  }

  async function route(req, res) {
    const { pathname } = new URL(req.url, 'http://x');
    const path = decodeURIComponent(pathname);
    const key = `${req.method} ${path}`;
    let m;
    if (key === 'POST /api/login') return login(req, res);
    if (key === 'POST /api/logout') {
      const token = cookieToken(req);
      if (token) q.dropSession.run(sha256(token));
      return json(res, 200, {}, { 'set-cookie': cookie('', 0) });
    }
    if (key === 'GET /api/me') {
      const user = auth(req);
      return json(res, 200, { user: publicUser(user), chats: q.chats.all(user.id), model: modelName(cfg.model) });
    }
    if (req.method === 'GET' && (m = /^\/api\/chats\/(\d+)$/.exec(path))) {
      const chat = q.chat.get(Number(m[1]), auth(req).id);
      if (!chat) throw new HttpError(404, 'Không tìm thấy đoạn chat này');
      const files = q.chatFiles.all(chat.id);
      return json(res, 200, {
        messages: q.messages.all(chat.id).map(({ id, ...m }) => ({ ...m, files: files.filter((f) => f.message_id === id).map(publicFile) })),
      });
    }
    if (req.method === 'GET' && (m = /^\/api\/files\/(\d+)$/.exec(path))) {
      const f = q.file.get(Number(m[1]), auth(req).id);
      if (!f) throw new HttpError(404, 'Không tìm thấy tệp này');
      res.writeHead(200, { 'content-type': f.type === 'text/plain' ? 'text/plain; charset=utf-8' : f.type, 'cache-control': 'private, max-age=86400', 'content-security-policy': "default-src 'none'; sandbox" });
      return void res.end(f.data);
    }
    if (key === 'POST /api/send') return send(req, res);
    if (key === 'GET /api/students') {
      auth(req, 'admin');
      return json(res, 200, { students: q.students.all() });
    }
    if (key === 'POST /api/students') return addStudents(req, res);
    if (req.method === 'POST' && (m = /^\/api\/students\/(\d+)$/.exec(path))) return editStudent(req, res, Number(m[1]));
    // Slide dạy học chỉ mở cho giáo viên; người khác bị đưa về trang chủ như thể không có gì.
    if (req.method === 'GET' && /^\/slide(\/|$)/.test(path)) {
      let user;
      try { user = auth(req); } catch { /* chưa đăng nhập */ }
      if (user?.role === 'admin') return file(res, path.slice(6) || '/', SLIDE);
      res.writeHead(302, { location: '/', 'cache-control': 'no-store' });
      return void res.end();
    }
    if (req.method === 'GET' && !path.startsWith('/api/')) return file(res, path);
    throw new HttpError(404, 'Không tìm thấy');
  }

  const server = createServer((req, res) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'no-referrer');
    route(req, res).catch((e) => {
      const status = e.status ?? (e instanceof URIError ? 400 : 500);
      if (status === 500) console.error(e);
      if (res.headersSent) return res.end();
      json(res, status, { error: status === 500 ? 'Máy chủ gặp lỗi. Thử lại sau nhé.' : e.message });
    });
  });
  server.on('close', () => db.close());
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = process.env;
  const port = Number(env.PORT) || 3000;
  const server = await createApp({
    dbFile: env.DB_FILE || 'data/mindx.db',
    apiKey: (env.AI_API_KEY || '').trim(),
    model: env.AI_MODEL || 'claude-sonnet-5-5',
    baseUrl: env.AI_BASE_URL || 'https://ttmapi.site',
    quota: Number(env.MESSAGE_LIMIT) || 30,
    adminPassword: env.ADMIN_PASSWORD || '',
    seedStudents: Number(env.SEED_STUDENTS) || 0,
    seedPassword: env.SEED_PASSWORD || '',
    secureCookie: env.HTTPS === '1',
  });
  server.listen(port, env.HOST || '0.0.0.0', () => {
    console.log(`MindX Văn Phú đang chạy: http://localhost:${port}`);
    if (!env.AI_API_KEY) console.log('Chưa có AI_API_KEY trong .env, AI sẽ chưa trả lời được.');
  });
}
