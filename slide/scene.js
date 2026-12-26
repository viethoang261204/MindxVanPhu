import * as T from '/slide/three.js';
import { shape, COUNT } from '/slide/shapes.js';

const FLY = 1.15; // giây để bay từ hình này sang hình khác
const PLACE = { right: [4.3, 0, 0], left: [-4.3, 0, 0], center: [0, 0, 0] };
const COLORS = {
  black: { A: '#e31f26', B: '#d9d3d3', C: '#5b5053' },
  red: { A: '#0b0b0c', B: '#e6e0e0', C: '#8d0e14' },
};
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export function createScene(canvas) {
  let calm = false;
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(35, 1, 0.1, 60);
  camera.position.z = 14;
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new T.RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;
  const sun = new T.DirectionalLight('#ffffff', 1.9);
  sun.position.set(-4, 7, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.002;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 6, bottom: -6, near: 1, far: 30 });
  const rim = new T.DirectionalLight('#ff4a50', 1.6);
  rim.position.set(6, -3, -5);
  scene.add(sun, rim);

  const group = new T.Group();
  scene.add(group);
  const material = new T.MeshPhysicalMaterial({ roughness: 0.32, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.18 });
  const make = (geometry) => {
    const m = new T.InstancedMesh(geometry, material, COUNT);
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    for (let i = 0; i < COUNT; i++) m.setColorAt(i, new T.Color('#fff'));
    group.add(m);
    return m;
  };
  const tube = make(new T.CylinderGeometry(1, 1, 1, 18, 1, true));
  const ends = [make(new T.SphereGeometry(1, 18, 12)), make(new T.SphereGeometry(1, 18, 12))];

  const up = new T.Vector3(0, 1, 0);
  const pose = () => ({ p: new T.Vector3(), q: new T.Quaternion(), len: 0, r: 0, c: new T.Color() });
  const strokes = Array.from({ length: COUNT }, (_, i) => {
    const s = { from: pose(), to: pose(), now: pose(), burst: new T.Vector3(), delay: ((i * 37) % COUNT) / COUNT * 0.35 };
    s.now.p.set(Math.sin(i * 12.9) * 9, Math.cos(i * 7.7) * 6, Math.sin(i * 3.3) * 6 - 2);
    s.now.r = 0.05;
    s.now.len = 0.4;
    return s;
  });

  let clock = FLY * 2;
  let mode = { spin: 'sway', scale: 1 };
  const target = new T.Vector3();
  let size = 1;
  let drag = [0, 0];
  const turned = [0, 0];
  const pointer = [0, 0];
  const lean = [0, 0];

  function set(name, { at = 'right', scale = 1, bg = 'black', spin = 'sway', step = 0 } = {}, quick) {
    const colors = COLORS[bg];
    const dir = new T.Vector3();
    shape(name, step).forEach(({ a, b, r, c }, i) => {
      const s = strokes[i];
      const { from, to, now } = s;
      s.done = false;
      from.p.copy(now.p); from.q.copy(now.q); from.c.copy(now.c);
      from.len = now.len; from.r = now.r;
      to.p.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      to.len = dir.length();
      if (to.len > 0.01) to.q.setFromUnitVectors(up, dir.normalize());
      to.r = r;
      to.c.set(colors[c]);
      // Cùng một hình thì chỉ đổi màu, không nổ tung.
      s.burst.set(Math.sin(i * 91.7) * 3.4, Math.cos(i * 47.3) * 2.6, Math.sin(i * 23.1) * 4 + 1.2).multiplyScalar(quick ? 0 : 1);
    });
    clock = calm ? FLY * 2 : 0;
    mode = { spin, scale: at === 'center' ? scale : scale * 0.9 };
    target.set(...PLACE[at]);
    drag = [0, 0];
  }

  const m = new T.Matrix4();
  const scale = new T.Vector3();
  const pos = new T.Vector3();
  const axis = new T.Vector3();
  function pack() {
    strokes.forEach(({ now }, i) => {
      m.compose(now.p, now.q, scale.set(now.r, Math.max(now.len, 0.0001), now.r));
      tube.setMatrixAt(i, m);
      tube.setColorAt(i, now.c);
      axis.copy(up).applyQuaternion(now.q).multiplyScalar(now.len / 2);
      ends.forEach((e, k) => {
        pos.copy(now.p).addScaledVector(axis, k ? -1 : 1);
        m.compose(pos, now.q, scale.setScalar(now.r));
        e.setMatrixAt(i, m);
        e.setColorAt(i, now.c);
      });
    });
    for (const x of [tube, ...ends]) x.instanceMatrix.needsUpdate = x.instanceColor.needsUpdate = true;
  }

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Khung 16:9 của chữ và của hình 3D luôn trùng nhau, dù màn chiếu tỉ lệ nào.
    const half = Math.tan((35 * Math.PI) / 360) * Math.max(1, 16 / 9 / camera.aspect);
    camera.fov = (Math.atan(half) * 360) / Math.PI;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();

  let held = null;
  addEventListener('pointermove', (e) => {
    pointer[0] = (e.clientX / innerWidth) * 2 - 1;
    pointer[1] = (e.clientY / innerHeight) * 2 - 1;
    if (!held) return;
    drag[0] += (e.clientX - held[0]) * 0.008;
    drag[1] += (e.clientY - held[1]) * 0.008;
    held = [e.clientX, e.clientY];
  });
  canvas.addEventListener('pointerdown', (e) => { held = [e.clientX, e.clientY]; });
  for (const t of ['pointerup', 'pointercancel', 'blur']) addEventListener(t, () => { held = null; });

  const idle = {
    sway: (t) => [Math.sin(t * 0.55) * 0.42, Math.sin(t * 0.4) * 0.1, 0],
    turn: (t) => [t * 0.55, 0.12, 0],
    steer: (t) => [-0.35, 0.1, Math.sin(t * 0.8) * 0.7],
    roll: (t) => [Math.sin(t * 0.5) * 0.3, 0.1, -t * 0.5],
    stairs: (t) => [-0.62 + Math.sin(t * 0.4) * 0.12, 0.42, 0],
    fly: (t) => [Math.sin(t * 0.7) * 0.5, 0.1, -0.5 + Math.sin(t * 1.3) * 0.05],
    drift: (t) => [0, 0, t * 0.05],
  };

  let last = performance.now();
  let time = 0;
  renderer.setAnimationLoop((ms) => {
    const dt = Math.min((ms - last) / 1000, 0.2);
    last = ms;
    if (!calm) time += dt;
    const moving = clock < FLY + 0.4 || !strokes[0].done;
    clock += dt;
    for (const s of strokes) {
      if (!moving && s.done) continue;
      const t = ease(Math.min(Math.max((clock - s.delay) / FLY, 0), 1));
      s.now.p.lerpVectors(s.from.p, s.to.p, t).addScaledVector(s.burst, Math.sin(t * Math.PI));
      s.now.q.slerpQuaternions(s.from.q, s.to.q, t);
      s.now.c.lerpColors(s.from.c, s.to.c, t);
      s.now.len = s.from.len + (s.to.len - s.from.len) * t;
      s.now.r = s.from.r + (s.to.r - s.from.r) * t;
      s.done = clock >= FLY + 0.4;
    }
    pack();

    const k = calm ? 1 : 1 - Math.exp(-dt * 4);
    group.position.lerp(target, k);
    size += (mode.scale - size) * k;
    group.scale.setScalar(size);
    turned[0] += (drag[0] - turned[0]) * Math.min(1, k * 2);
    turned[1] += (drag[1] - turned[1]) * Math.min(1, k * 2);
    lean[0] += (pointer[0] - lean[0]) * k;
    lean[1] += (pointer[1] - lean[1]) * k;
    const [y, x, z] = idle[mode.spin](time);
    group.rotation.set(x + lean[1] * 0.12 + turned[1], y + lean[0] * 0.22 + turned[0], z);
    renderer.render(scene, camera);
  });

  return { set, setCalm: (v) => { calm = v; } };
}
