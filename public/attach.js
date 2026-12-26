// Chọn, dán, kéo thả ảnh và file dữ liệu vào ô chat.
import { el } from './md.js';
import { docxText, xlsxText } from './office.js';

const MAX_FILES = 4;
const MAX_SIDE = 1568;
const TEXT = /\.(txt|csv|tsv|json|md|html?|css|m?js|ts|jsx|tsx|py|java|c|cpp|h|cs|php|sql|xml|ya?ml|lua|rb|go|rs|kt|swift|ini|log|svg)$/i;

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result.slice(r.result.indexOf(',') + 1));
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

async function readImage(file) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error(`Không mở được ảnh "${file.name}". Thử lưu sang PNG hoặc JPG nhé.`); });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  let blob = file;
  if (scale < 1 || file.size > 1e6 || !/^image\/(png|jpeg|webp)$/.test(file.type)) {
    const canvas = el('canvas', { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) });
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', 0.88));
  }
  bitmap.close();
  const base = file.name.replace(/\.\w+$/, '');
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[blob.type];
  return { name: `${!base || base === 'image' ? 'anh' : base}.${ext}`, image: true, data: await toBase64(blob), url: URL.createObjectURL(blob) };
}

async function readFile(file) {
  if (/^image\//.test(file.type) && file.type !== 'image/svg+xml') return readImage(file);
  if (file.size > 10e6) throw new Error(`"${file.name}" quá nặng (tối đa 10 MB).`);
  let text;
  if (/\.xlsx$/i.test(file.name) || /\.docx$/i.test(file.name)) {
    const read = /\.xlsx$/i.test(file.name) ? xlsxText : docxText;
    text = await read(await file.arrayBuffer()).catch(() => { throw new Error(`Không đọc được "${file.name}". File có thể bị hỏng hoặc đặt mật khẩu.`); });
  } else if (/\.pdf$/i.test(file.name)) throw new Error('AI chưa đọc được PDF. Em chụp màn hình trang cần đọc rồi dán ảnh vào nhé.');
  else if (TEXT.test(file.name) || file.type.startsWith('text/')) text = (await file.text()).replace(/^\uFEFF/, '');
  else throw new Error(`Chưa hỗ trợ "${file.name}". Dùng ảnh, Excel (.xlsx), Word (.docx), CSV, JSON hoặc file code nhé.`);
  if (!text.trim()) throw new Error(`"${file.name}" không có nội dung chữ.`);
  return { name: file.name, image: false, text, data: await toBase64(new Blob([text])), lines: text.trimEnd().split('\n').length };
}

export const fileChip = (f, onRemove) => {
  const chip = el('span', { className: `chip${f.image ? ' pic' : ''}`, title: f.name });
  if (f.image) chip.append(el('img', { src: f.url, alt: f.name }));
  else chip.append(el('b', { textContent: f.name }), `${f.lines} dòng`);
  if (onRemove) chip.append(el('button', { type: 'button', textContent: '×', ariaLabel: `Bỏ ${f.name}`, onclick: onRemove }));
  return chip;
};

export function createTray({ tray, note, onChange }) {
  let items = [];
  let reading = 0;
  const draw = () => {
    tray.replaceChildren(...items.map((f) => fileChip(f, () => { items = items.filter((x) => x !== f); draw(); })));
    if (reading) tray.append(el('span', { className: 'chip', textContent: 'Đang đọc tệp…' }));
    tray.hidden = !items.length && !reading;
    onChange();
  };
  return {
    get items() { return items; },
    get reading() { return reading > 0; },
    async add(files) {
      note.textContent = '';
      reading++;
      draw();
      for (const file of files) {
        try {
          if (items.length >= MAX_FILES) throw new Error(`Mỗi tin gửi tối đa ${MAX_FILES} tệp.`);
          items = [...items, await readFile(file)];
        } catch (err) {
          note.textContent = err.message;
        }
      }
      reading--;
      draw();
    },
    set(next) { items = next; note.textContent = ''; draw(); },
  };
}
