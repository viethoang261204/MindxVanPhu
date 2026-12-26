// Markdown -> DOM. Chỉ dùng createElement và textContent nên nội dung AI không thể chèn HTML vào trang.
export const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};

const TOKEN = /(\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|\/\/[^\n]*|(?<=^|\s)#(?![\da-fA-F]{3,8}\b)[^\n{]*$)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\b(function|return|const|let|var|if|elif|else|for|while|do|switch|case|break|continue|class|new|this|self|import|from|export|default|async|await|try|catch|except|finally|throw|raise|def|in|of|and|or|not|is|None|True|False|true|false|null|undefined|lambda|with|as|pass|int|float|double|char|void|public|private|static)\b|\b(\d+(?:\.\d+)?)\b|(<\/?[a-zA-Z][\w-]*)/gm;
const KIND = ['c', 's', 'k', 'n', 'k'];

function highlight(code) {
  const out = document.createDocumentFragment();
  let at = 0;
  for (const m of code.matchAll(TOKEN)) {
    out.append(code.slice(at, m.index), el('span', { className: `t-${KIND[m.slice(1).findIndex((g) => g !== undefined)]}`, textContent: m[0] }));
    at = m.index + m[0].length;
  }
  out.append(code.slice(at));
  return out;
}

function inline(text) {
  const out = document.createDocumentFragment();
  let at = 0;
  for (const m of text.matchAll(/`([^`\n]+)`|\*\*(.+?)\*\*|\*([^*\s][^*\n]*?)\*|\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)/g)) {
    out.append(text.slice(at, m.index));
    if (m[1]) out.append(el('code', { textContent: m[1] }));
    else if (m[2]) out.append(el('strong', {}, inline(m[2])));
    else if (m[3]) out.append(el('em', {}, inline(m[3])));
    else out.append(el('a', { href: m[5], target: '_blank', rel: 'noopener noreferrer', textContent: m[4] }));
    at = m.index + m[0].length;
  }
  out.append(text.slice(at));
  return out;
}

const FENCE = /^\s*(`{3,}|~{3,})\s*([\w+#-]*)[ \t]*([\w./-]+\.\w+)?/;

// Đọc một khối code bắt đầu ở dòng i. closed = false nghĩa là AI còn đang viết dở.
function readFence(lines, i) {
  const m = FENCE.exec(lines[i]);
  if (!m) return null;
  const start = i;
  while (++i < lines.length) {
    const line = lines[i].trim();
    if (line.startsWith(m[1]) && !line.slice(m[1].length).trim()) break;
  }
  return { lang: m[2], name: m[3] ?? '', code: lines.slice(start + 1, i).join('\n'), closed: i < lines.length, end: i };
}

export function codeFiles(src) {
  const lines = src.split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const block = readFence(lines, i);
    if (!block) continue;
    out.push({ ...block, lines: block.code.trimEnd().split('\n').length });
    i = block.end;
  }
  return out;
}

function codeBlock({ lang, name, code, closed }, onRun) {
  const bar = el('div', { className: 'code-bar' }, el('span', { textContent: name || lang || 'code' }));
  if (closed) {
    const copy = el('button', { type: 'button', className: 'quiet', textContent: 'Chép code' });
    copy.onclick = async () => {
      await copyText(code);
      copy.textContent = 'Đã chép';
      setTimeout(() => (copy.textContent = 'Chép code'), 1500);
    };
    bar.append(copy);
    if (/^html?$/i.test(lang) || /^\s*<!doctype html/i.test(code)) {
      bar.append(el('button', { type: 'button', className: 'primary', textContent: 'Chạy thử', onclick: () => onRun(code) }));
      bar.append(el('button', { type: 'button', className: 'quiet', textContent: 'Mở tab mới', onclick: () => onRun(code, true) }));
    }
  } else bar.append(el('span', { className: 'writing', textContent: 'đang viết…' }));
  return el('div', { className: closed ? 'code' : 'code live' }, bar, el('pre', { tabIndex: 0 }, el('code', {}, highlight(code))));
}

export async function copyText(text) {
  // navigator.clipboard chỉ có trên HTTPS hoặc localhost; máy trong lớp thường vào bằng địa chỉ IP.
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  const t = el('textarea', { value: text });
  document.body.append(t);
  t.select();
  document.execCommand('copy');
  t.remove();
}

export function render(src, onRun) {
  const out = document.createDocumentFragment();
  const lines = src.split('\n');
  let para = [];
  let list = null;
  const flush = () => {
    if (para.length) out.append(el('p', {}, inline(para.join('\n'))));
    para = [];
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    const block = readFence(lines, i);
    if (block) {
      flush();
      out.append(codeBlock(block, onRun));
      i = block.end;
    } else if ((m = /^#{1,6}\s+(.*)/.exec(line))) {
      flush();
      out.append(el('h3', {}, inline(m[1])));
    } else if ((m = /^\s*(?:[-*+]|(\d+)[.)])\s+(.*)/.exec(line))) {
      const tag = m[1] ? 'OL' : 'UL';
      if (list?.tagName !== tag) {
        flush();
        list = el(tag);
        if (m[1]) list.start = Number(m[1]);
        out.append(list);
      }
      list.append(el('li', {}, inline(m[2])));
    } else if (!line.trim()) {
      if (para.length) flush();
    } else {
      if (list) flush();
      para.push(line);
    }
  }
  flush();
  return out;
}
