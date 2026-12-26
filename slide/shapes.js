// Mỗi hình là một danh sách nét đầu tròn: { a, b, r, c } (điểm đầu, điểm cuối, bán kính, màu).
// Màu: A = nhấn, B = sáng, C = chìm. Khung hình khoảng -3..3 theo x và y.
export const COUNT = 240;
const { PI, cos, sin } = Math;

function pen() {
  const s = [];
  const line = (a, b, r, c) => s.push({ a: [a[0], a[1], a[2] ?? 0], b: [b[0], b[1], b[2] ?? 0], r, c });
  const dot = (p, r, c) => line(p, [p[0] + 0.001, p[1], p[2] ?? 0], r, c);
  const path = (pts, r, c, close) => {
    for (let i = 1; i < pts.length; i++) line(pts[i - 1], pts[i], r, c);
    if (close) line(pts.at(-1), pts[0], r, c);
  };
  const arc = (x, y, rx, ry, from, to, half, r, c, z = 0, n = half * 2) =>
    path(Array.from({ length: n + 1 }, (_, i) => {
      const t = ((from + ((to - from) * i) / n) * PI) / 180;
      return [x + rx * cos(t), y + ry * sin(t), z];
    }), r, c);
  const frame = (w, h, k, r, c, z = 0) => {
    path([[-w + k, h, z], [w - k, h, z]], r, c);
    arc(w - k, h - k, k, k, 90, 0, 3, r, c, z);
    path([[w, h - k, z], [w, -h + k, z]], r, c);
    arc(w - k, -h + k, k, k, 0, -90, 3, r, c, z);
    path([[w - k, -h, z], [-w + k, -h, z]], r, c);
    arc(-w + k, -h + k, k, k, -90, -180, 3, r, c, z);
    path([[-w, -h + k, z], [-w, h - k, z]], r, c);
    arc(-w + k, h - k, k, k, 180, 90, 3, r, c, z);
  };
  return { s, line, dot, path, arc, frame };
}

const SHAPES = {
  code({ path, line }) {
    for (const k of [-1, 1]) {
      path([[k * 1.75, 1.7, 0.35], [k * 3.2, 0, 0.35], [k * 1.75, -1.7, 0.35]], 0.31, 'A');
      path([[k * 1.05, 1.7, -0.45], [k * 2.5, 0, -0.45], [k * 1.05, -1.7, -0.45]], 0.31, 'B');
    }
    line([0.5, 1.9], [-0.5, -1.9], 0.31, 'B');
  },
  phone({ frame, line, path }) {
    frame(1.5, 2.9, 0.45, 0.17, 'B');
    frame(1.5, 2.9, 0.45, 0.17, 'C', -0.35);
    line([-0.35, 2.5], [0.35, 2.5], 0.09, 'B');
    path([[-0.45, 1.35, 0.25], [0.65, 0.65, 0.25], [-0.45, -0.05, 0.25]], 0.2, 'A', true);
    line([-0.9, -1], [0.9, -1], 0.12, 'C');
    line([-0.9, -1.5], [0.4, -1.5], 0.12, 'C');
    line([-0.45, -2.35], [0.45, -2.35], 0.08, 'B');
  },
  question({ arc, line, dot }) {
    arc(0, 1.15, 1.45, 1.45, 185, -55, 12, 0.4, 'A');
    line([0.83, -0.04], [0, -0.75], 0.4, 'A');
    line([0, -0.75], [0, -1.15], 0.4, 'A');
    dot([0, -2.5], 0.52, 'B');
  },
  neural({ line, dot }) {
    const layers = [3, 4, 4, 2].map((n, i) => Array.from({ length: n }, (_, j) => [
      -2.85 + i * 1.9, (j - (n - 1) / 2) * 1.45, i === 1 ? 0.7 : i === 2 ? -0.7 : 0,
    ]));
    for (let i = 1; i < 4; i++) for (const p of layers[i - 1]) for (const q of layers[i]) line(p, q, 0.032, 'C');
    layers.forEach((l, i) => l.forEach((p) => dot(p, 0.34, i === 0 ? 'B' : 'A')));
  },
  cat({ arc, path, dot, line }) {
    arc(0, -0.35, 2.35, 2.05, 128, 412, 18, 0.2, 'B');
    for (const k of [-1, 1]) {
      path([[k * 1.45, 1.27], [k * 1.95, 2.75, 0.15], [k * 0.55, 1.65]], 0.2, 'B');
      dot([k * 0.85, 0.1, 0.45], 0.3, 'A');
      arc(k * 0.36, -0.95, 0.36, 0.34, 180, 360, 4, 0.1, 'B', 0.45);
      for (const y of [-0.35, -0.75, -1.15]) line([k * 1.35, -0.75 + (y + 0.75) * 0.4, 0.4], [k * 3, y * 1.35 + 0.2, 0.7], 0.05, 'C');
    }
    dot([0, -0.62, 0.55], 0.2, 'A');
    arc(0, -0.35, 2.35, 2.05, 52, 128, 6, 0.2, 'B');
  },
  bars({ line }) {
    [46, 31, 15, 8].forEach((p, i) => {
      const x = -2.3 + i * 1.55;
      line([x, -2.1], [x, -2.1 + (p / 46) * 4.6], 0.46, i ? 'B' : 'A');
    });
    line([-3.1, -2.85], [3.1, -2.85], 0.09, 'C');
  },
  warning({ path, line, dot }) {
    path([[0, 2.5], [2.85, -2.2], [-2.85, -2.2]], 0.36, 'A', true);
    line([0, 0.95, 0.25], [0, -0.5, 0.25], 0.3, 'B');
    dot([0, -1.4, 0.25], 0.33, 'B');
  },
  bubble({ frame, path, dot }) {
    frame(2.9, 1.8, 0.85, 0.24, 'B', 0);
    path([[-1.5, -1.8], [-1.9, -2.85], [-0.4, -1.8]], 0.24, 'B');
    [-1.35, 0, 1.35].forEach((x) => dot([x, 0.05, 0.3], 0.38, 'A'));
  },
  terminal({ frame, path, line, dot }) {
    frame(3, 2.2, 0.4, 0.19, 'B');
    line([-2.9, 1.3], [2.9, 1.3], 0.07, 'C');
    [-2.45, -1.95, -1.45].forEach((x) => dot([x, 1.74, 0.1], 0.13, 'C'));
    path([[-2, 0.55, 0.3], [-0.95, -0.35, 0.3], [-2, -1.25, 0.3]], 0.25, 'A');
    line([-0.1, -1.25, 0.3], [1.6, -1.25, 0.3], 0.25, 'B');
  },
  eye({ arc, dot, line }) {
    arc(0, -1.9, 3.6, 3.9, 147, 33, 14, 0.24, 'B');
    arc(0, 1.9, 3.6, 3.9, -147, -33, 14, 0.24, 'B');
    arc(0, 0, 1.2, 1.2, 0, 360, 16, 0.24, 'A', 0.35);
    dot([0, 0, 0.6], 0.5, 'B');
    for (const a of [60, 90, 120]) {
      const t = (a * PI) / 180;
      line([3.2 * cos(t), 0.1 + 2.6 * sin(t)], [3.7 * cos(t), 0.1 + 3.1 * sin(t)], 0.12, 'C');
    }
  },
  unlocked({ frame, arc, line, dot }) {
    const body = pen();
    body.frame(2.1, 1.5, 0.45, 0.28, 'A');
    for (const s of body.s) line([s.a[0], s.a[1] - 1.15], [s.b[0], s.b[1] - 1.15], s.r, s.c);
    for (const s of body.s) line([s.a[0], s.a[1] - 1.15, -0.7], [s.b[0], s.b[1] - 1.15, -0.7], s.r * 0.8, 'C');
    line([-1.25, 0.35], [-1.25, 1.75], 0.25, 'B');
    arc(0, 1.75, 1.25, 1.2, 180, 0, 10, 0.25, 'B');
    line([1.25, 1.75], [1.25, 1.35], 0.25, 'B');
    dot([0, -0.85, 0.2], 0.33, 'B');
    line([0, -0.9, 0.2], [0, -1.75, 0.2], 0.17, 'B');
  },
  glasses({ arc, path }) {
    for (const k of [-1, 1]) {
      arc(k * 1.65, 0, 1.25, 1.1, 0, 360, 16, 0.22, 'B', 0.6);
      path([[k * 2.9, 0.4, 0.6], [k * 3.15, 0.45, 0], [k * 3.1, 0.4, -2.6], [k * 3, -0.35, -3.3]], 0.16, 'A');
    }
    arc(0, -0.05, 0.42, 0.4, 170, 10, 4, 0.18, 'A', 0.6);
  },
  browser({ frame, line, dot }) {
    frame(3.1, 2.3, 0.35, 0.19, 'B');
    line([-3, 1.4], [3, 1.4], 0.07, 'C');
    [-2.55, -2.05, -1.55].forEach((x) => dot([x, 1.84, 0.1], 0.13, 'A'));
    line([-2.3, 0.65, 0.25], [0.6, 0.65, 0.25], 0.25, 'B');
    line([-2.4, -0.15, 0.1], [-0.2, -0.15, 0.1], 0.09, 'C');
    line([-2.4, -0.6, 0.1], [-0.6, -0.6, 0.1], 0.09, 'C');
    line([-2.2, -1.45, 0.35], [-1, -1.45, 0.35], 0.3, 'A');
    for (let i = 0; i < 5; i++) line([1.35, -0.1 - i * 0.36, 0.2], [2.3, -0.1 - i * 0.36, 0.2], 0.17, 'A');
  },
  wheel({ arc, line, dot }) {
    arc(0, 0, 2.6, 2.6, 0, 360, 30, 0.33, 'B');
    arc(0, 0, 0.6, 0.6, 0, 360, 10, 0.3, 'A', 0.25);
    line([-0.75, 0.05, 0.2], [-2.3, 0.35, 0.05], 0.27, 'A');
    line([0.75, 0.05, 0.2], [2.3, 0.35, 0.05], 0.27, 'A');
    line([0, -0.75, 0.2], [0, -2.3, 0.05], 0.27, 'A');
    dot([0, 0, 0.2], 0.46, 'B');
  },
  bug({ arc, path, line, dot }) {
    for (let i = 0; i < 6; i++) {
      const y = 0.95 - i * 0.58;
      const w = 1.35 * Math.sqrt(Math.max(0, 1 - ((y + 0.5) / 2.1) ** 2));
      line([-w, y], [w, y], 0.31, 'A');
    }
    line([0, 1.1, 0.35], [0, -2.05, 0.35], 0.07, 'B');
    arc(0, 1.65, 0.7, 0.6, 0, 180, 6, 0.3, 'B');
    line([-0.6, 1.65], [0.6, 1.65], 0.3, 'B');
    for (const k of [-1, 1]) {
      path([[k * 0.4, 2.3], [k * 0.75, 2.85, 0.2], [k * 1.25, 3, 0.3]], 0.08, 'B');
      path([[k * 1.45, 0.5], [k * 2.4, 1, 0.45], [k * 2.9, 0.5, -0.2]], 0.12, 'B');
      path([[k * 1.65, -0.5], [k * 2.6, -0.5, 0.45], [k * 3.1, -1, -0.2]], 0.12, 'B');
      path([[k * 1.45, -1.4], [k * 2.3, -1.9, 0.45], [k * 2.6, -2.6, -0.2]], 0.12, 'B');
      dot([k * 0.3, 1.85, 0.32], 0.1, 'A');
    }
  },
  stairs({ line }, step) {
    for (let i = 0; i < 6; i++) {
      const x = -2.7 + i * 0.86;
      const y = -2.4 + i * 0.72;
      const c = i + 1 < step ? 'A' : i + 1 === step ? 'B' : 'C';
      const lift = i + 1 === step ? 0.18 : 0;
      for (const dx of [0, 0.3, 0.6]) line([x + dx, y + lift, -1], [x + dx, y + lift, 1], 0.2, c);
    }
    line([2, 1.4, 0], [2, 3.2, 0], 0.08, 'B');
    for (let i = 0; i < 4; i++) line([1.8, 3.1 - i * 0.2], [0.7 + Math.abs(1.5 - i) * 0.2, 3.1 - i * 0.2], 0.12, step >= 6 ? 'A' : 'C');
  },
  target({ arc, dot, line, path }) {
    arc(0, 0, 2.6, 2.6, 0, 360, 26, 0.24, 'A', -0.3);
    arc(0, 0, 1.65, 1.65, 0, 360, 20, 0.24, 'B', -0.15);
    arc(0, 0, 0.75, 0.75, 0, 360, 12, 0.24, 'A');
    dot([0, 0, 0.1], 0.3, 'B');
    line([0, 0, 0.2], [2.5, 2.2, 2.4], 0.09, 'B');
    path([[2.05, 2.25, 2.1], [2.5, 2.2, 2.4], [2.6, 1.75, 2.1]], 0.09, 'B');
  },
  loop({ arc, path }) {
    for (let i = 0; i < 3; i++) {
      const from = 100 - i * 120;
      const to = from - 88;
      const c = ['A', 'B', 'C'][i];
      arc(0, 0, 2.4, 2.4, from, to, 10, 0.32, c);
      const t = ((to - 6) * PI) / 180;
      const tip = [2.4 * cos(t), 2.4 * sin(t)];
      const wing = (d) => [tip[0] + 0.95 * cos(t + PI / 2 + d), tip[1] + 0.95 * sin(t + PI / 2 + d)];
      path([wing(-0.65), tip, wing(0.65)], 0.32, c);
    }
  },
  shield({ path, arc }) {
    for (const [z, c] of [[0, 'B'], [-0.7, 'C']]) {
      path([[0, 2.75, z], [1.2, 2.15, z], [2.3, 1.95, z], [2.25, 0.1, z], [1.65, -1.35, z], [0, -2.75, z], [-1.65, -1.35, z], [-2.25, 0.1, z], [-2.3, 1.95, z], [-1.2, 2.15, z]], c === 'B' ? 0.25 : 0.18, c, true);
    }
    path([[-1, 0.1, 0.3], [-0.25, -0.75, 0.3], [1.15, 1.05, 0.3]], 0.33, 'A');
  },
  robot({ frame, line, dot, path, arc }) {
    const head = pen();
    head.frame(1.75, 1.2, 0.5, 0.22, 'B');
    for (const s of head.s) for (const z of [0.45, -0.45]) line([s.a[0], s.a[1] + 1.05, z], [s.b[0], s.b[1] + 1.05, z], s.r, z > 0 ? 'B' : 'C');
    for (const k of [-1, 1]) {
      dot([k * 0.75, 1.25, 0.55], 0.33, 'A');
      line([k * 2.2, 0.8], [k * 2.2, 1.35], 0.2, 'A');
      path([[k * 1.7, -1], [k * 2.6, -1.7, 0.3], [k * 2.3, -2.7, 0.8]], 0.18, 'B');
    }
    arc(0, 0.75, 0.55, 0.3, 200, 340, 4, 0.1, 'B', 0.55);
    line([0, 2.35], [0, 3], 0.09, 'B');
    dot([0, 3.15], 0.22, 'A');
    for (let i = 0; i < 4; i++) line([-1.15, -0.95 - i * 0.55], [1.15, -0.95 - i * 0.55], 0.29, i === 1 ? 'A' : 'B');
  },
  rocket({ path, arc, line }) {
    path([[0, 3, 0], [0.85, 1.9, 0], [1.1, 0.5, 0], [0.85, -1.2, 0], [-0.85, -1.2, 0], [-1.1, 0.5, 0], [-0.85, 1.9, 0]], 0.24, 'B', true);
    for (const [y, w] of [[1.95, 0.8], [0.1, 1.05], [-1.2, 0.85]]) {
      path(Array.from({ length: 17 }, (_, i) => [w * cos((i * PI) / 8), y, w * sin((i * PI) / 8)]), 0.11, 'C');
    }
    arc(0, 1.05, 0.4, 0.4, 0, 360, 8, 0.15, 'A', 0.85);
    for (const k of [-1, 1]) path([[k * 1.1, 0], [k * 2, -1.1], [k * 1.9, -1.9], [k * 0.95, -1.15]], 0.22, 'A');
    line([-0.5, -1.75], [-0.5, -2.5], 0.2, 'A');
    line([0, -1.75], [0, -3.2], 0.24, 'B');
    line([0.5, -1.75], [0.5, -2.5], 0.2, 'A');
  },
  clock({ arc, line, dot }) {
    arc(0, 0, 2.6, 2.6, 0, 360, 30, 0.28, 'B');
    for (let i = 0; i < 12; i++) {
      const t = (i * PI) / 6;
      line([2.05 * cos(t), 2.05 * sin(t)], [1.8 * cos(t), 1.8 * sin(t)], 0.09, i % 3 ? 'C' : 'B');
    }
    line([0, 0, 0.3], [0, 1.45, 0.3], 0.18, 'A');
    line([0, 0, 0.3], [1.05, -0.6, 0.3], 0.18, 'A');
    dot([0, 0, 0.35], 0.28, 'B');
  },
  // Đường hầm nét bay quanh rìa màn hình, dùng khi nội dung chiếm giữa slide.
  tunnel({ line }) {
    for (let i = 0; i < 130; i++) {
      const t = i * 2.39996;
      const z = -6 + ((i * 7) % 130) / 130 * 9;
      const k = 1 + 0.12 * sin(i * 5.1);
      line([11 * k * cos(t), 6.5 * k * sin(t), z], [11 * k * cos(t), 6.5 * k * sin(t), z + 0.7 + (i % 4) * 0.35], 0.07 + (i % 3) * 0.035, 'ACCB'[i % 4]);
    }
  },
};

export function shape(name, step = 0) {
  const p = pen();
  SHAPES[name](p, step);
  const s = p.s;
  const len = ({ a, b }) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  // Chia đôi nét dài nhất tới khi đủ số nét, đầu tròn nên không lộ chỗ nối.
  while (s.length < COUNT) {
    let k = 0;
    for (let i = 1; i < s.length; i++) if (len(s[i]) > len(s[k])) k = i;
    const { a, b, r, c } = s[k];
    const mid = a.map((v, i) => (v + b[i]) / 2);
    s.splice(k, 1, { a, b: mid, r, c }, { a: mid, b, r, c });
  }
  if (s.length > COUNT) throw new Error(`${name}: ${s.length} nét, tối đa ${COUNT}`);
  return s;
}

export const names = Object.keys(SHAPES);
