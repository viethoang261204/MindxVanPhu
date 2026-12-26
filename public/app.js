import { createTray, fileChip } from './attach.js';
import { createActivity } from './activity.js';
import { el, render, copyText } from './md.js';

const $ = (id) => document.getElementById(id);
const state = { user: null, chats: [], chatId: null, sending: false, view: 0, files: new Set(), images: new Map(), sent: 0 };

const STARTERS = [
  ['Làm game rắn săn mồi', 'Làm cho em game rắn săn mồi bằng HTML, có điểm số và càng chơi càng nhanh.'],
  ['Trang giới thiệu bản thân', 'Làm trang web giới thiệu bản thân cho em, nền tối, có hiệu ứng khi cuộn.'],
  ['Sửa code đang lỗi', 'Code của em bị lỗi, sửa giúp em và giải thích vì sao lỗi:\n\n'],
  ['Game đố vui', 'Làm game đố vui 10 câu về tin học, có đếm giờ và bảng điểm cuối.'],
];

async function api(path, data) {
  let res;
  try {
    res = await fetch(`/api/${path}`, data && {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data),
    });
  } catch {
    throw new Error('Không có mạng. Kiểm tra Wi-Fi rồi thử lại.');
  }
  if (res.ok) return res;
  const { error } = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== 'login') showLogin();
  throw new Error(error || 'Máy chủ gặp lỗi. Thử lại sau nhé.');
}
const getJson = async (path, data) => (await api(path, data)).json();

/* ---------- đăng nhập ---------- */

function showLogin() {
  state.view++;
  Object.assign(state, { user: null, chats: [], chatId: null });
  closePreview();
  $('messages').replaceChildren();
  $('issued').hidden = true;
  $('issued-list').textContent = '';
  $('app').hidden = true;
  $('login').hidden = false;
  drawPoster();
}

let stopPoster = null;
async function drawPoster() {
  if (stopPoster) return;
  stopPoster = () => {};
  try {
    const { startPoster } = await import('/poster.js');
    const stop = startPoster($('poster-3d'), $('mark'));
    if ($('login').hidden) stop(); else stopPoster = stop;
  } catch {
    document.querySelector('.strokes').removeAttribute('hidden');
  }
}

function showApp({ user, chats, model }) {
  state.chats = chats;
  $('model').textContent = model;
  setUser(user);
  $('me-name').textContent = user.name;
  $('open-admin').hidden = user.role !== 'admin';
  $('login').hidden = true;
  stopPoster?.();
  stopPoster = null;
  $('app').hidden = false;
  toggleAdmin(false);
  newChat();
}

$('login-form').onsubmit = async (e) => {
  e.preventDefault();
  const form = e.target;
  const button = form.querySelector('button');
  $('login-error').textContent = '';
  button.disabled = true;
  try {
    await api('login', { username: form.username.value, password: form.password.value });
    showApp(await getJson('me'));
    form.reset();
  } catch (err) {
    $('login-error').textContent = err.message;
  } finally {
    button.disabled = false;
  }
};

$('logout').onclick = async () => {
  await api('logout', {}).catch(() => {});
  showLogin();
};

/* ---------- lượt nhắn ---------- */

function setUser(user) {
  state.user = user;
  const left = Math.max(user.quota - user.used, 0);
  const student = user.role === 'student';
  $('meter').hidden = !student;
  $('meter-text').textContent = `Còn ${left}/${user.quota} lượt`;
  $('meter-bars').replaceChildren(...(user.quota <= 40 ? Array.from({ length: user.quota }, (_, i) => el('i', { className: i < left ? 'on' : '' })) : []));
  const out = student && left === 0;
  $('input').disabled = out;
  $('input').placeholder = out ? 'Hết lượt. Nhờ giáo viên cấp thêm' : 'Kể ý tưởng, dán ảnh';
  $('attach').disabled = out;
  syncSend();
}

const syncSend = () => { $('send').disabled = state.sending || $('input').disabled || tray.reading || !($('input').value.trim() || tray.items.length); };

/* ---------- đoạn chat ---------- */

function drawChats() {
  $('chats').replaceChildren(...state.chats.map((c) => {
    const b = el('button', { textContent: c.title, title: c.title, onclick: () => openChat(c) });
    if (c.id === state.chatId) b.setAttribute('aria-current', 'true');
    return b;
  }));
}

function setChat(chat) {
  state.chatId = chat?.id ?? null;
  $('chat-title').textContent = chat?.title ?? 'Chat mới';
  $('empty').hidden = !!chat;
  $('side').classList.remove('open');
  drawChats();
}

function newChat() {
  state.view++;
  resetLog();
  tray.set([]);
  closePreview();
  $('messages').replaceChildren();
  setChat(null);
  $('input').focus();
}

async function openChat(chat) {
  const view = ++state.view;
  resetLog();
  toggleAdmin(false);
  closePreview();
  $('messages').replaceChildren();
  setChat(chat);
  try {
    const { messages } = await getJson(`chats/${chat.id}`);
    if (view !== state.view) return;
    let asked = null;
    for (const m of messages) {
      const files = m.files.map(serverFile);
      const row = addMessage(m.role, m.text, m.offtopic, files);
      if (m.role === 'user') asked = { text: m.text, files };
      else if (m.ms != null) {
        const activity = startActivity(row, asked.text, asked.files);
        activity.think(m.thinking ?? '');
        activity.write(m.text);
        activity.done(m.ms);
      }
      if (m.role === 'model' && !m.offtopic) state.sent += 2;
    }
    $('log').scrollTop = $('log').scrollHeight;
  } catch (err) {
    if (view === state.view) addNote(err.message);
  }
}

// Ảnh trong đoạn chat được nhớ theo tên để khung chạy thử gắn vào trang của học sinh.
function serverFile(f) {
  const url = `/api/files/${f.id}`;
  if (f.image) state.images.set(f.name, url);
  return { ...f, url };
}

function addMessage(role, text, offtopic, files = []) {
  const body = el('div', { className: 'body' });
  if (role === 'user') body.textContent = text;
  else body.append(render(text, openPreview));
  const row = el('article', { className: `msg ${role}${offtopic ? ' offtopic' : ''}` });
  if (role === 'model') row.append(el('img', { src: '/img/icon.png', alt: 'AI', width: 34, height: 34 }));
  const main = el('div', { className: 'main' });
  if (files.length) main.append(el('div', { className: 'sent-files' }, ...files.map((f) => fileChip(f))));
  if (text || role === 'model') main.append(body);
  row.append(main);
  $('messages').append(row);
  return row;
}
function resetLog() {
  state.files = new Set();
  state.images = new Map();
  state.sent = 0;
}
function startActivity(row, question, attached) {
  const activity = createActivity({ question, attached, before: Math.min(state.sent, 20), files: state.files });
  row.querySelector('.main').prepend(activity.node);
  return activity;
}
const addNote = (text) => $('messages').append(el('p', { className: 'error note', textContent: text }));

$('new-chat').onclick = () => { toggleAdmin(false); newChat(); };
$('menu').onclick = () => $('side').classList.add('open');
$('scrim').onclick = () => $('side').classList.remove('open');
$('starters').append(...STARTERS.map(([label, text]) => el('button', {
  type: 'button', textContent: label,
  onclick: () => { $('input').value = text; grow(); $('input').focus(); },
})));

function grow() {
  const t = $('input');
  t.style.height = 'auto';
  t.style.height = `${Math.min(t.scrollHeight + 2, 220)}px`;
  syncSend();
}
$('input').oninput = grow;

const tray = createTray({ tray: $('tray'), note: $('attach-note'), onChange: () => syncSend() });
$('attach').onclick = () => $('file').click();
$('file').onchange = () => { tray.add([...$('file').files]); $('file').value = ''; };
$('chat').addEventListener('paste', (e) => {
  // Excel chép cả chữ lẫn ảnh chụp ô: khi có chữ thì để trình duyệt dán chữ như thường.
  const files = [...e.clipboardData.files];
  if (!files.length || e.clipboardData.getData('text/plain').trim() || $('input').disabled) return;
  e.preventDefault();
  tray.add(files);
});
for (const type of ['dragover', 'drop']) {
  $('chat').addEventListener(type, (e) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    if (type === 'drop' && !$('input').disabled) tray.add([...e.dataTransfer.files]);
  });
}

$('input').onkeydown = (e) => {
  // isComposing: đang gõ dở dấu tiếng Việt thì Enter chưa phải là gửi.
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !matchMedia('(pointer: coarse)').matches) {
    e.preventDefault();
    if (!$('send').disabled) $('composer').requestSubmit();
  }
};

$('composer').onsubmit = async (e) => {
  e.preventDefault();
  const text = $('input').value.trim();
  const files = tray.items;
  if ((!text && !files.length) || state.sending || tray.reading) return;
  const view = state.view;
  const here = () => view === state.view;
  const log = $('log');
  state.sending = true;
  $('input').value = '';
  tray.set([]);
  grow();
  $('empty').hidden = true;
  const mine = addMessage('user', text, false, files);
  const row = addMessage('model', '');
  const body = row.querySelector('.body');
  const activity = startActivity(row, text, files);
  log.scrollTop = log.scrollHeight;

  let reply = '';
  let frame = 0;
  const draw = () => {
    frame = 0;
    const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    body.replaceChildren(render(reply, openPreview));
    if (!row.classList.contains('offtopic')) activity.write(reply);
    const live = body.querySelector('.code.live pre');
    if (live) live.scrollTop = live.scrollHeight;
    if (stick) log.scrollTop = log.scrollHeight;
  };
  const follow = (change) => {
    const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    change();
    if (stick) log.scrollTop = log.scrollHeight;
  };
  const restore = (message) => {
    if (!here()) return;
    mine.remove();
    row.remove();
    addNote(message);
    if (!$('input').value && !tray.items.length) { $('input').value = text; tray.set(files); grow(); }
  };

  let ended = false;
  let failed = false;
  try {
    const res = await api('send', { text, chatId: state.chatId, files: files.map(({ name, data }) => ({ name, data })) });
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    let created = null;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        const ev = JSON.parse(line);
        if (ev.chat) {
          created = state.chats.some((c) => c.id === ev.chat.id) ? null : ev.chat;
          state.chats = [ev.chat, ...state.chats.filter((c) => c.id !== ev.chat.id)];
          if (here()) { ev.files.forEach(serverFile); setChat(ev.chat); } else drawChats();
        }
        if (ev.think) follow(() => activity.think(ev.think));
        if (ev.text) {
          reply += ev.text;
          if (ev.offtopic) { row.classList.add('offtopic'); activity.remove(); }
          frame ||= requestAnimationFrame(draw);
        }
        if (ev.error && ev.refunded) {
          if (created) {
            state.chats = state.chats.filter((c) => c !== created);
            if (here()) { setChat(null); $('empty').hidden = true; } else drawChats();
          }
          restore(`${ev.error} Lượt này không bị trừ.`);
        } else if (ev.error) {
          failed = true;
          if (here()) addNote(ev.error);
        }
        if (ev.user) { ended = true; if (state.user) setUser(ev.user); }
      }
    }
    if (!ended) throw new Error('Mất kết nối giữa chừng. Tải lại trang để xem câu trả lời.');
  } catch (err) {
    if (reply) { if (here()) addNote(err.message); } else restore(err.message);
  } finally {
    if (frame) { cancelAnimationFrame(frame); draw(); }
    follow(() => activity.done(null, failed || !ended));
    if (here() && reply && !row.classList.contains('offtopic')) state.sent += 2;
    state.sending = false;
    syncSend();
  }
};

/* ---------- chạy thử ---------- */

let previewCode = '';
const runs = new WeakMap(); // cửa sổ chạy thử -> code và ảnh của nó

// Thay tên ảnh học sinh đã gửi bằng chính ảnh đó, vì trang chạy thử không được phép gọi về máy chủ.
async function withImages({ code, images }) {
  for (const [name, url] of images) {
    const used = new RegExp(`(?<!\\b(?:alt|title)=)(["'(])(?:\\./)?${name.replace(/[.]/g, '\\.')}(?=["')])`, 'g');
    if (!used.test(code)) continue;
    const blob = await fetch(url).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
    if (!blob) continue;
    const data = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
    code = code.replace(used, (_, quote) => quote + data);
  }
  return code;
}
addEventListener('message', async (e) => {
  const run = e.data === 'preview-ready' && e.source && runs.get(e.source);
  if (run) e.source.postMessage(await withImages(run), '*');
});

function openPreview(code, newTab) {
  const run = { code, images: new Map(state.images) };
  if (newTab) {
    const tab = window.open('/preview.html');
    if (tab) runs.set(tab, run);
    else addNote('Trình duyệt đang chặn mở tab mới. Cho phép cửa sổ bật lên cho trang này rồi bấm lại nhé.');
    return;
  }
  previewCode = code;
  const frame = el('iframe', { src: '/preview.html', title: 'Kết quả chạy thử' });
  frame.setAttribute('sandbox', 'allow-scripts allow-modals allow-pointer-lock allow-forms');
  frame.addEventListener('load', () => frame.focus(), { once: true });
  $('preview').hidden = false;
  $('preview-frame').replaceChildren(frame);
  runs.set(frame.contentWindow, run);
}
function closePreview() {
  $('preview').hidden = true;
  $('preview-frame').replaceChildren();
}
$('preview-reload').onclick = () => openPreview(previewCode);
$('preview-tab').onclick = () => openPreview(previewCode, true);
$('preview-close').onclick = closePreview;

/* ---------- giáo viên ---------- */

function toggleAdmin(on) {
  $('admin').hidden = !on;
  $('chat').hidden = on;
  if (on) { closePreview(); $('side').classList.remove('open'); }
}

function showIssued(rows) {
  $('issued').hidden = false;
  $('issued-list').textContent = rows.map((r) => `${r.name}\t${r.username}\t${r.password}`).join('\n');
}

async function drawStudents() {
  const { students } = await getJson('students');
  $('students').replaceChildren(...students.map((s) => {
    const act = (label, action) => el('button', {
      className: 'quiet', textContent: label,
      onclick: () => adminDo(async () => {
        const { password } = await getJson(`students/${s.id}`, { action });
        if (password) showIssued([{ ...s, password }]);
        await drawStudents();
      }),
    });
    return el('tr', { className: s.disabled ? 'off' : '' },
      el('td', {}, el('strong', { textContent: s.name }), el('small', { textContent: s.username + (s.disabled ? ', đang khoá' : '') })),
      el('td', { textContent: `${s.used}/${s.quota}` }),
      el('td', { textContent: s.offtopic }),
      el('td', { className: 'acts' }, act('Cấp lại lượt', 'refill'), act('Đổi mật khẩu', 'password'), act(s.disabled ? 'Mở khoá' : 'Khoá', 'toggle')));
  }));
  if (!students.length) $('students').append(el('tr', {}, el('td', { colSpan: 4, textContent: 'Chưa có học sinh nào. Thêm danh sách lớp ở trên.' })));
}

async function adminDo(fn) {
  $('admin-error').textContent = '';
  try { await fn(); } catch (err) { $('admin-error').textContent = err.message; }
}

$('open-admin').onclick = () => { toggleAdmin(true); adminDo(drawStudents); };
$('close-admin').onclick = () => toggleAdmin(false);
$('add-form').onsubmit = (e) => {
  e.preventDefault();
  const students = $('add-list').value.split('\n').filter((l) => l.trim()).map((l) => {
    const [username, ...name] = l.split(/[,\t]/);
    return { username, name: name.join(' ') };
  });
  adminDo(async () => {
    const { created } = await getJson('students', { students });
    $('add-list').value = '';
    showIssued(created);
    await drawStudents();
  });
};
$('issued-copy').onclick = () => copyText($('issued-list').textContent);

/* ---------- khởi động ---------- */

const me = await fetch('/api/me').catch(() => null);
if (me?.ok) showApp(await me.json());
else showLogin();
