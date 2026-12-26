// Đọc chữ trong file .xlsx và .docx ngay trên trình duyệt (cả hai đều là file zip chứa XML).
async function unzip(buffer) {
  const view = new DataView(buffer);
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('zip');
  const files = new Map();
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const [method, size, nameLen, extra, comment, start] = [
      view.getUint16(at + 10, true), view.getUint32(at + 20, true), view.getUint16(at + 28, true),
      view.getUint16(at + 30, true), view.getUint16(at + 32, true), view.getUint32(at + 42, true)];
    const name = new TextDecoder().decode(new Uint8Array(buffer, at + 46, nameLen));
    const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
    files.set(name, { method, bytes: new Uint8Array(buffer, from, size) });
    at += 46 + nameLen + extra + comment;
  }
  return async (name) => {
    const f = files.get(name);
    if (!f) return null;
    const stream = new Blob([f.bytes]).stream();
    const text = await new Response(f.method ? stream.pipeThrough(new DecompressionStream('deflate-raw')) : stream).text();
    return new DOMParser().parseFromString(text, 'application/xml');
  };
}
const all = (node, tag) => [...(node?.getElementsByTagNameNS('*', tag) ?? [])];

export async function docxText(buffer) {
  const xml = await (await unzip(buffer))('word/document.xml');
  return all(xml, 'p').map((p) => all(p, 't').map((t) => t.textContent).join('')).join('\n').trim();
}

export async function xlsxText(buffer) {
  const read = await unzip(buffer);
  const [book, rels, strings, styles] = await Promise.all(
    ['xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/sharedStrings.xml', 'xl/styles.xml'].map(read));
  const shared = all(strings, 'si').map((si) => all(si, 't').map((t) => t.textContent).join(''));
  const custom = new Map(all(styles, 'numFmt').map((f) => [f.getAttribute('numFmtId'), f.getAttribute('formatCode')]));
  const isDate = all(all(styles, 'cellXfs')[0], 'xf').map((xf) => {
    const id = xf.getAttribute('numFmtId');
    return (id >= 14 && id <= 17) || id === '22' || /[dy]/i.test((custom.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]/g, ''));
  });
  const target = new Map(all(rels, 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
  const value = (c) => {
    const v = all(c, 'v')[0]?.textContent ?? '';
    const type = c.getAttribute('t');
    if (type === 's') return shared[v] ?? '';
    if (type === 'inlineStr') return all(c, 't').map((t) => t.textContent).join('');
    if (v && (!type || type === 'n') && isDate[c.getAttribute('s')]) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
    return v;
  };
  const out = [];
  for (const sheet of all(book, 'sheet')) {
    const id = [...sheet.attributes].find((a) => a.localName === 'id' && a.name !== 'sheetId')?.value;
    const xml = await read(`xl/${(target.get(id) ?? '').replace(/^\/?(xl\/)?/, '')}`);
    const rows = all(xml, 'row').map((row) => {
      const cells = [];
      for (const c of all(row, 'c')) {
        const col = [...(c.getAttribute('r') ?? '').replace(/\d/g, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        const text = value(c);
        cells[col < 0 ? cells.length : col] = /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
      }
      return Array.from(cells, (x) => x ?? '').join(',');
    }).filter((r) => r.replaceAll(',', ''));
    if (rows.length) out.push(`# Trang tính: ${sheet.getAttribute('name')}\n${rows.join('\n')}`);
  }
  return out.join('\n\n');
}
