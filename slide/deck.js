const $ = (id) => document.getElementById(id);
const slides = [...document.querySelectorAll('#stage > section')];
const last = slides.map((s) => Math.max(0, ...[...s.querySelectorAll('[data-step]')].map((e) => +e.dataset.step)));
const title = (i) => slides[i]?.querySelector('h1, h2').innerHTML.replace(/<br>/g, ' ') ?? '';
const desk = location.hash === '#ghi-chu';
const link = new BroadcastChannel('slide');
const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

let scene = null;
let at = 0;
let step = 0;

function drawScene(quick) {
  const { shape, at: side, scale, bg, spin } = slides[at].dataset;
  scene?.set(shape, { at: side, scale: +(scale ?? 1), bg: bg ?? 'black', spin, step }, quick);
}

function show(i, s = 0, quiet) {
  const from = at;
  const moved = i !== at || !slides[i].classList.contains('on');
  at = Math.min(Math.max(i, 0), slides.length - 1);
  step = Math.min(Math.max(s, 0), last[at]);
  if (desk) drawDesk();
  else {
    slides.forEach((el, n) => {
      el.classList.toggle('on', n === at);
      el.classList.toggle('past', n < at);
    });
    for (const el of slides[at].querySelectorAll('[data-step]')) el.classList.toggle('in', +el.dataset.step <= step);
    if (moved && from !== at) for (const c of slides[from].querySelectorAll('.flip')) c.setAttribute('aria-pressed', 'false');
    document.body.classList.toggle('red', slides[at].dataset.bg === 'red');
    $('where').textContent = `${at + 1}/${slides.length}`;
    history.replaceState(null, '', `#${at + 1}`);
    if (moved) drawScene();
    else if ('build' in slides[at].dataset) drawScene(true);
  }
  if (!quiet) link.postMessage({ at, step });
}
const next = () => (step < last[at] ? show(at, step + 1) : at < slides.length - 1 && show(at + 1));
const prev = () => (step > 0 ? show(at, step - 1) : at > 0 && show(at - 1, last[at - 1]));

link.onmessage = ({ data }) => {
  if (data.ask) { if (!desk) link.postMessage({ at, step }); } else show(data.at, data.step, true);
};

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  // Phím cách và Enter trên nút là bấm nút đó, không phải sang slide.
  if (e.target.closest?.('button') && (e.key === ' ' || e.key === 'Enter')) return;
  const run = {
    ArrowRight: next, ArrowDown: next, PageDown: next, ' ': next, Enter: next,
    ArrowLeft: prev, ArrowUp: prev, PageUp: prev, Backspace: prev,
    Home: () => show(0), End: () => show(slides.length - 1), f: full, F: full, p: notes, P: notes,
  }[e.key];
  if (run) { e.preventDefault(); run(); }
});

function full() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
}
function notes() {
  if (!desk) window.open('/slide#ghi-chu', 'ghi-chu', 'width=620,height=720');
}

let started = Date.now();
function drawDesk() {
  $('desk-where').textContent = `Slide ${at + 1}/${slides.length}${last[at] ? `, ý ${step}/${last[at]}` : ''}`;
  $('desk-title').textContent = title(at);
  $('desk-note').textContent = slides[at].querySelector('aside').textContent;
  $('desk-next').textContent = at + 1 < slides.length ? `Tiếp theo: ${title(at + 1)}` : 'Slide cuối';
}

if (desk) {
  document.title = 'Ghi chú cho giáo viên';
  $('desk').hidden = false;
  for (const id of ['stage', 'scene', 'nav']) $(id).hidden = true;
  $('desk-prev').onclick = prev;
  $('desk-go').onclick = next;
  $('desk-clock').onclick = () => { started = Date.now(); };
  setInterval(() => { $('desk-clock').textContent = mmss(Math.floor((Date.now() - started) / 1000)); }, 500);
  drawDesk();
  link.postMessage({ ask: true });
} else {
  const fit = () => document.documentElement.style.setProperty('--k', Math.min(innerWidth / 1600, innerHeight / 900));
  addEventListener('resize', fit);
  fit();
  $('prev').onclick = prev;
  $('next').onclick = next;
  $('full').onclick = full;
  $('notes').onclick = notes;
  // Bấm chuột xong thì bỏ focus, để phím cách lại chuyển slide như thường.
  $('nav').addEventListener('click', (e) => { if (e.detail) e.target.blur(); });
  for (const c of document.querySelectorAll('.flip')) {
    c.setAttribute('aria-pressed', 'false');
    c.onclick = (e) => {
      c.setAttribute('aria-pressed', String(c.getAttribute('aria-pressed') !== 'true'));
      if (e.detail) c.blur();
    };
  }

  let touch = null;
  addEventListener('touchstart', (e) => { touch = [e.touches[0].clientX, e.touches[0].clientY]; }, { passive: true });
  addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - (touch?.[0] ?? 0);
    const dy = e.changedTouches[0].clientY - (touch?.[1] ?? 0);
    if (touch && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) (dx < 0 ? next : prev)();
    touch = null;
  });

  let end = 0;
  let left = 20 * 60;
  const tick = () => {
    if (end) left = Math.max(0, Math.round((end - Date.now()) / 1000));
    if (!left) end = 0;
    $('timer').textContent = left ? mmss(left) : 'Hết giờ';
    $('timer-go').textContent = end ? 'Tạm dừng' : 'Bắt đầu';
    $('timer-go').disabled = !left;
  };
  $('timer-go').onclick = (e) => { end = end ? 0 : Date.now() + left * 1000; tick(); if (e.detail) e.target.blur(); };
  $('timer-reset').onclick = (e) => { end = 0; left = 20 * 60; tick(); if (e.detail) e.target.blur(); };
  setInterval(tick, 250);

  try {
    scene = (await import('/slide/scene.js')).createScene($('scene'));
  } catch (e) {
    console.warn('Máy này không vẽ được 3D, slide vẫn chạy phần chữ.', e);
    $('scene').hidden = true;
  }
  // Slide cần hình 3D bay nên không theo cờ giảm chuyển động của Windows; ai chóng mặt thì bấm nút tắt.
  let calm = localStorage.getItem('slide-calm') === '1';
  const applyCalm = () => {
    document.body.classList.toggle('calm', calm);
    scene?.setCalm(calm);
    $('motion').textContent = calm ? 'Bật chuyển động' : 'Tắt chuyển động';
  };
  $('motion').onclick = () => { calm = !calm; localStorage.setItem('slide-calm', calm ? '1' : '0'); applyCalm(); };
  applyCalm();
  show((parseInt(location.hash.slice(1), 10) || 1) - 1);
}
