import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createApp } from '../server.js';

let upstream, app, base, admin, last, calls = 0;
const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));

before(async () => {
  upstream = createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    calls++;
    last = { headers: req.headers, url: req.url, body: JSON.parse(raw) };
    const { content } = last.body.messages.at(-1);
    const text = typeof content === 'string' ? content : content.at(-1).text;
    if (text === 'sập') return res.writeHead(500).end('hỏng');
    if (text === 'bận') return res.writeHead(429).end('quota');
    if (text === 'chậm') await new Promise((r) => setTimeout(r, 250));
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const parts = text === 'văn' ? ['[[OFF', 'TOPIC]]', ' thừa'] : ['', '[', '1, 2] xin ', 'chào'];
    const frame = (o) => `event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`;
    res.write(frame({ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'm', content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } }));
    res.write(frame({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } }));
    res.write(frame({ type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'nghĩ thầm' } }));
    res.write(frame({ type: 'content_block_stop', index: 0 }));
    res.write(frame({ type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } }));
    for (const t of parts) {
      const buf = Buffer.from(frame({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: t } }));
      res.write(buf.subarray(0, 100)); // cắt giữa chừng, kể cả giữa ký tự UTF-8
      await new Promise((r) => setTimeout(r, 2));
      res.write(buf.subarray(100));
    }
    res.write(frame({ type: 'content_block_stop', index: 1 }));
    res.write(frame({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 9 } }));
    res.end(frame({ type: 'message_stop' }));
  });
  app = await createApp({ dbFile: ':memory:', apiKey: 'bi-mat', model: 'm', baseUrl: await listen(upstream), quota: 3, adminPassword: 'thay-giao' });
  base = await listen(app);
  admin = await login('admin', 'thay-giao');
});
after(() => { app.closeAllConnections(); app.close(); upstream.closeAllConnections(); upstream.close(); });

const call = (path, cookie, data) => fetch(`${base}/api/${path}`, {
  method: data ? 'POST' : 'GET', headers: { cookie: cookie ?? '', ...(data && { 'content-type': 'application/json' }) }, body: data && JSON.stringify(data),
});
async function login(username, password) {
  const res = await call('login', '', { username, password });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  return res.headers.get('set-cookie').split(';')[0];
}
let n = 0;
async function student() {
  const username = `hs${++n}00`;
  const res = await call('students', admin, { students: [{ username, name: 'Học Sinh' }] });
  assert.equal(res.status, 201);
  const { password } = (await res.json()).created[0];
  return { username, password, cookie: await login(username, password) };
}
const events = async (res) => (await res.text()).trim().split('\n').map((l) => JSON.parse(l));
const used = async (c) => (await (await call('me', c)).json()).user.used;

test('chat stream, lưu lịch sử, không lộ key, có phần suy nghĩ', async () => {
  const s = await student();
  const ev = await events(await call('send', s.cookie, { text: 'hi' }));
  assert.equal(ev.map((e) => e.text ?? '').join(''), '[1, 2] xin chào');
  assert.equal(ev.at(-1).user.used, 1);
  assert.ok(!JSON.stringify(ev).includes('bi-mat'));
  assert.equal(ev.map((e) => e.think ?? '').join(''), 'nghĩ thầm');
  assert.equal(last.headers.authorization, 'Bearer bi-mat');
  assert.equal(last.headers['x-api-key'], undefined);
  assert.equal(last.url, '/v1/messages');
  assert.ok(!last.url.includes('bi-mat'));
  await events(await call('send', s.cookie, { text: 'tiếp', chatId: ev[0].chat.id }));
  assert.deepEqual(last.body.messages.map((c) => c.role), ['user', 'assistant', 'user']);
  assert.ok(!JSON.stringify(last.body.messages).includes('nghĩ thầm'));
  const { messages } = await (await call(`chats/${ev[0].chat.id}`, s.cookie)).json();
  assert.equal(messages.length, 4);
  assert.equal(messages[1].thinking, 'nghĩ thầm');
  assert.ok(messages[1].ms >= 0);
});

test('hết lượt thì chặn, giáo viên cấp lại được', async () => {
  const s = await student();
  for (let i = 0; i < 3; i++) await events(await call('send', s.cookie, { text: 'hi' }));
  const before = calls;
  assert.equal((await call('send', s.cookie, { text: 'hi' })).status, 403);
  assert.equal(calls, before);
  const { students } = await (await call('students', admin)).json();
  await call(`students/${students.find((x) => x.username === s.username).id}`, admin, { action: 'refill' });
  assert.equal((await call('send', s.cookie, { text: 'hi' })).status, 200);
});

test('gửi song song chỉ tính một lượt', async () => {
  const s = await student();
  const rs = await Promise.all([1, 2, 3, 4, 5].map(() => call('send', s.cookie, { text: 'chậm' })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409, 409, 409, 409]);
  await Promise.all(rs.map((r) => r.text()));
  assert.equal(await used(s.cookie), 1);
});

test('hỏi lạc đề: trả lời cố định, tính lượt, không đưa vào ngữ cảnh', async () => {
  const s = await student();
  const ev = await events(await call('send', s.cookie, { text: 'văn' }));
  const no = ev.find((e) => e.offtopic);
  assert.ok(no.text.startsWith('Mình chỉ giúp'));
  assert.ok(!JSON.stringify(ev).includes('OFF'));
  assert.equal(ev.at(-1).user.used, 1);
  assert.equal((await (await call(`chats/${ev[0].chat.id}`, s.cookie)).json()).messages[1].thinking, null);
  await events(await call('send', s.cookie, { text: 'hi', chatId: ev[0].chat.id }));
  assert.equal(last.body.messages.length, 1);
});

test('AI lỗi thì hoàn lượt và không để lại chat rỗng', async () => {
  const s = await student();
  for (const text of ['sập', 'bận']) assert.ok((await events(await call('send', s.cookie, { text }))).some((e) => e.error && e.refunded));
  const me = await (await call('me', s.cookie)).json();
  assert.equal(me.user.used, 0);
  assert.equal(me.chats.length, 0);
});

test('phân quyền và cách ly dữ liệu', async () => {
  const [a, b] = [await student(), await student()];
  const { chat } = (await events(await call('send', a.cookie, { text: 'hi' })))[0];
  assert.equal((await call(`chats/${chat.id}`, b.cookie)).status, 404);
  assert.equal((await call('send', b.cookie, { text: 'hi', chatId: chat.id })).status, 404);
  assert.equal((await call('students', a.cookie)).status, 403);
  assert.equal((await call('students', a.cookie, { students: [{ username: 'lau' }] })).status, 403);
  assert.equal((await call('students/2', a.cookie, { action: 'refill' })).status, 403);
  assert.equal((await call('me')).status, 401);
  assert.equal((await fetch(`${base}/api/send`, { method: 'POST', headers: { cookie: a.cookie, 'content-type': 'text/plain' }, body: '{"text":"hi"}' })).status, 415);
});

test('đổi mật khẩu và khoá tài khoản cắt phiên đang mở', async () => {
  const s = await student();
  const { students } = await (await call('students', admin)).json();
  const { id } = students.find((x) => x.username === s.username);
  const { password } = await (await call(`students/${id}`, admin, { action: 'password' })).json();
  assert.equal((await call('me', s.cookie)).status, 401);
  const c = await login(s.username, password);
  await call(`students/${id}`, admin, { action: 'toggle' });
  assert.equal((await call('me', c)).status, 401);
});

test('sai mật khẩu nhiều lần thì tạm chặn', async () => {
  const s = await student();
  const codes = await Promise.all(Array.from({ length: 10 }, () => call('login', '', { username: s.username, password: 'sai' }).then((r) => r.status)));
  assert.equal(codes.filter((c) => c === 429).length, 2);
});

test('file tĩnh không lộ mã nguồn hay .env', async () => {
  for (const p of ['/..%2f.env', '/..%2fserver.js', '/..%5cserver.js', '/%2e%2e/package.json', '/%zz']) assert.ok([400, 404].includes((await fetch(base + p)).status), p);
  assert.match((await fetch(`${base}/preview.html`)).headers.get('content-security-policy'), /^sandbox allow-scripts/);
  assert.equal((await fetch(base)).status, 200);
});

test('slide chỉ mở cho giáo viên', async () => {
  const { cookie } = await student();
  for (const path of ['/slide', '/slide/', '/slide/deck.js', '/slide/img/gpt.svg', '/slide/index.html']) {
    for (const who of ['', cookie]) {
      const res = await fetch(base + path, { headers: { cookie: who }, redirect: 'manual' });
      assert.equal(res.status, 302, path);
      assert.equal(res.headers.get('location'), '/');
    }
  }
  const res = await fetch(`${base}/slide/..%2fserver.js`, { headers: { cookie: admin }, redirect: 'manual' });
  assert.equal(res.status, 404);
});

test('tạo sẵn tài khoản lớp từ biến môi trường, hiện tên model', async () => {
  const seeded = await createApp({ dbFile: ':memory:', model: 'claude-sonnet-5-5', quota: 7, adminPassword: 'x', seedStudents: 2, seedPassword: 'lop-minh' });
  const url = await listen(seeded);
  try {
    const signIn = (username) => fetch(`${url}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: 'lop-minh' }) });
    assert.equal((await signIn('test3')).status, 401);
    const res = await signIn('test2');
    assert.equal(res.status, 200);
    const me = await (await fetch(`${url}/api/me`, { headers: { cookie: res.headers.get('set-cookie').split(';')[0] } })).json();
    assert.equal(me.user.quota, 7);
    assert.equal(me.model, 'Claude Sonnet 5.5');
  } finally { seeded.closeAllConnections(); seeded.close(); }
});

test('nâng cấp được cơ sở dữ liệu của bản cũ', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { openDb } = await import('../db.js');
  const dir = mkdtempSync(`${(await import('node:os')).tmpdir()}/mx-`);
  const old = new DatabaseSync(`${dir}/a.db`);
  old.exec("CREATE TABLE messages (id INTEGER PRIMARY KEY, chat_id INTEGER, role TEXT, text TEXT, offtopic INTEGER); INSERT INTO messages VALUES (1, 1, 'user', 'cũ', 0)");
  old.close();
  openDb(`${dir}/a.db`).close();
  const db = openDb(`${dir}/a.db`);
  assert.deepEqual({ ...db.prepare('SELECT text, thinking, ms FROM messages').get() }, { text: 'cũ', thinking: null, ms: null });
  db.close();
  rmSync(dir, { recursive: true });
});

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const b64 = (s) => Buffer.from(s).toString('base64');

test('gửi ảnh và dữ liệu: AI nhận đủ, tên sạch, người khác không xem được', async () => {
  const [a, b] = [await student(), await student()];
  const ev = await events(await call('send', a.cookie, { text: 'hi', files: [{ name: 'Ảnh đẹp.png', data: PNG }, { name: '../điểm.csv', data: b64('tên,điểm\nAn,9') }] }));
  assert.deepEqual(ev[0].files.map((f) => [f.name, f.image, f.lines]), [['Anh-dep.png', true, null], ['diem.csv', false, 2]]);
  const { content } = last.body.messages.at(-1);
  assert.deepEqual(content[1].source, { type: 'base64', media_type: 'image/png', data: PNG });
  assert.match(content[2].text, /An,9/);
  const url = `files/${ev[0].files[0].id}`;
  assert.equal((await call(url, a.cookie)).headers.get('content-type'), 'image/png');
  assert.equal((await call(url, b.cookie)).status, 404);
  assert.equal((await call(url)).status, 401);
  const again = await events(await call('send', a.cookie, { text: '', chatId: ev[0].chat.id, files: [{ name: 'Ảnh đẹp.png', data: PNG }] }));
  assert.equal(again[0].files[0].name, 'Anh-dep-2.png');
  assert.equal(last.body.messages[0].content[1].source.data, PNG);
  const { messages } = await (await call(`chats/${ev[0].chat.id}`, a.cookie)).json();
  assert.deepEqual(messages.map((m) => m.files.length), [2, 0, 1, 0]);
});

test('tệp hỏng, quá dài, quá nhiều bị từ chối và không mất lượt', async () => {
  const s = await student();
  const f = (data) => ({ name: 'a.txt', data });
  for (const files of [[f(Buffer.from([1, 0, 255, 254]).toString('base64'))], [f(b64('x'.repeat(40001)))], Array(5).fill(f(b64('a'))), 'x', [{}]]) {
    assert.equal((await call('send', s.cookie, { text: 'hi', files })).status, 400);
  }
  assert.equal(await used(s.cookie), 0);
  await events(await call('send', s.cookie, { text: 'sập', files: [f(b64('a'))] }));
  assert.equal((await (await call('me', s.cookie)).json()).chats.length, 0);
});

test('chỉ gửi lại bản mới nhất của mỗi file code', async () => {
  const { askAI } = await import('../ai.js');
  let sent;
  const client = { messages: { stream: (p) => { sent = p.messages; return (async function* () { yield { type: 'content_block_delta', delta: { type: 'text_delta', text: 'ok' } }; })(); } } };
  const file = (v) => `Đây:\n\`\`\`html web.html\n${v}\n\`\`\`\nxong`;
  const history = [{ id: 1, role: 'user', text: 'a' }, { id: 2, role: 'model', text: file('BẢN1') }, { id: 3, role: 'user', text: 'b' }, { id: 4, role: 'model', text: file('BẢN2') }, { id: 5, role: 'user', text: 'c' }];
  for await (const _ of askAI(client, history, { model: 'm' }));
  assert.ok(!sent[1].content.includes('BẢN1') && sent[1].content.includes('xong'));
  assert.ok(sent[3].content.includes('BẢN2'));
});
