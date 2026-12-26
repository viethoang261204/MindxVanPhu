// Nhật ký từng bước của một câu trả lời: đọc, suy nghĩ, viết file, xong.
import { el, render, codeFiles } from './md.js';

const seconds = (ms) => `${Math.max(1, Math.round(ms / 1000))} giây`;

export function createActivity({ question, attached, before, files }) {
  const node = el('ul', { className: 'activity' });
  const step = (className, ...kids) => {
    const li = el('li', { className }, ...kids);
    node.append(li);
    return li;
  };

  const pasted = question.split('\n').length;
  step('', `Đọc tin nhắn của em${pasted > 5 ? ` (${pasted} dòng)` : ''}${before ? ` và ${before} tin trước đó` : ''}`);

  for (const f of attached) step('', f.image ? 'Xem ảnh ' : 'Đọc file ', el('b', { textContent: f.name }), f.image ? '' : `, ${f.lines} dòng`);

  const started = Date.now();
  const label = el('span', { textContent: 'Đang suy nghĩ' });
  const thought = el('div', { className: 'thought' });
  const details = el('details', { open: true }, el('summary', {}, label), thought);
  const thinkStep = step('run', label);
  let thinkText = '';
  let thinkDone = false;
  const timer = setInterval(() => {
    if (!thinkDone) label.textContent = `Đang suy nghĩ, ${seconds(Date.now() - started)}`;
  }, 1000);

  function endThinking(time) {
    if (thinkDone) return;
    thinkDone = true;
    clearInterval(timer);
    label.textContent = time ? `Suy nghĩ ${time}` : 'Suy nghĩ';
    thinkStep.className = '';
    details.open = false;
  }

  const known = new Set(files); // file đã có từ các câu trước thì là "sửa"
  const writeSteps = [];

  return {
    node,
    think(text) {
      if (!text) return;
      if (!thinkText) {
        details.querySelector('summary').append(label);
        thinkStep.replaceChildren(details);
      }
      thinkText += text;
      thought.replaceChildren(render(thinkText, () => {}));
      thought.scrollTop = thought.scrollHeight;
    },
    write(reply) {
      endThinking(seconds(Date.now() - started));
      codeFiles(reply).forEach((f, i) => {
        const li = (writeSteps[i] ??= step(''));
        li.className = f.closed ? '' : 'run';
        const old = known.has(f.name);
        const verb = f.closed ? (old ? 'Đã sửa ' : 'Đã tạo ') : (old ? 'Đang sửa ' : 'Đang viết ');
        li.replaceChildren(...(f.name ? [verb, el('b', { textContent: f.name })] : [f.closed ? 'Đã viết đoạn code ' : 'Đang viết đoạn code ', f.lang]), `, ${f.lines} dòng`);
        if (f.name) files.add(f.name);
      });
    },
    // ms có giá trị khi xem lại tin cũ: khi đó không biết riêng thời gian suy nghĩ.
    done(ms, failed) {
      if (ms != null && thinkDone) label.textContent = 'Suy nghĩ';
      endThinking();
      if (ms != null && !thinkText) thinkStep.remove();
      for (const li of writeSteps) li.className = '';
      step(failed ? 'fail' : '', failed ? 'Bị dừng giữa chừng' : `Xong sau ${seconds(ms ?? Date.now() - started)}`);
    },
    remove() {
      clearInterval(timer);
      node.remove();
    },
  };
}
