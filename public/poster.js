// Dấu </> 3D ở trang đăng nhập. Kéo để xoay; máy không có WebGL thì app.js hiện bản vẽ phẳng.
import * as T from '/three.js';

const R = 0.33;
const chevron = (k, x, z) => [[k * x, 1.75, z], [k * (x + 1.45), 0, z], [k * x, -1.75, z]];
const PIECES = [
  { pts: chevron(-1, 1.95, -0.35), color: '#0b0b0c', from: [-9, 1, 3] },
  { pts: chevron(-1, 0.95, 0.45), color: '#d6cfcf', from: [-7, -4, 6] },
  { pts: [[0.62, 1.9, 0], [-0.62, -1.9, 0]], color: '#0b0b0c', from: [0, 7, 5] },
  { pts: chevron(1, 0.95, 0.45), color: '#d6cfcf', from: [7, 4, 6] },
  { pts: chevron(1, 1.95, -0.35), color: '#0b0b0c', from: [9, -1, 3] },
];
const LAND = 1.1; // giây để một nét bay vào chỗ
const LAST = LAND + (PIECES.length - 1) * 0.12;

function piece({ pts, color }) {
  const g = new T.Group();
  const material = new T.MeshPhysicalMaterial({ color, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.15 });
  const add = (geometry, at) => {
    const m = new T.InstancedMesh(geometry, material, 1);
    m.setMatrixAt(0, at);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    g.add(m);
  };
  const v = pts.map((p) => new T.Vector3(...p));
  const one = new T.Vector3(1, 1, 1);
  v.forEach((p, i) => {
    add(new T.SphereGeometry(R, 40, 28), new T.Matrix4().compose(p, new T.Quaternion(), one));
    if (!i) return;
    const dir = p.clone().sub(v[i - 1]);
    const len = dir.length();
    const turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize());
    add(new T.CylinderGeometry(R, R, len, 40, 1, true), new T.Matrix4().compose(p.clone().add(v[i - 1]).multiplyScalar(0.5), turn, one));
  });
  return g;
}

export function startPoster(canvas, slot) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(28, 1, 0.1, 80);
  camera.position.z = 20;
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new T.RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  const sun = new T.DirectionalLight('#ffffff', 1.9);
  sun.position.set(-4, 7, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.002;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 30 });
  const rim = new T.DirectionalLight('#ff6a6f', 2.2);
  rim.position.set(6, -3, -4);
  scene.add(sun, rim);

  const mark = new T.Group();
  const parts = PIECES.map(piece);
  mark.add(...parts);
  scene.add(mark);

  // Canvas phủ cả mảng đỏ để nét bay không bị cắt; dấu </> nằm đúng ô slot.
  function fit() {
    const box = canvas.parentElement.getBoundingClientRect();
    const s = slot.getBoundingClientRect();
    if (!box.width || !s.width) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(box.width, box.height, false);
    camera.aspect = box.width / box.height;
    camera.updateProjectionMatrix();
    const unit = (2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360)) / box.height;
    mark.position.set((s.left + s.width / 2 - box.left - box.width / 2) * unit, (box.top + box.height / 2 - s.top - s.height / 2) * unit, 0);
    mark.scale.setScalar(Math.min(s.width / 8.2, s.height / 5) * unit);
  }
  const watch = new ResizeObserver(fit);
  watch.observe(canvas.parentElement);
  watch.observe(slot);
  fit();

  const off = new AbortController();
  const on = (target, type, fn) => target.addEventListener(type, fn, { signal: off.signal });
  const pointer = [0, 0], lean = [0, 0], drag = [0, 0];
  let held = null;
  on(window, 'pointermove', (e) => {
    pointer[0] = (e.clientX / innerWidth) * 2 - 1;
    pointer[1] = (e.clientY / innerHeight) * 2 - 1;
    if (!held) return;
    drag[0] += (e.clientX - held[0]) * 0.008;
    drag[1] += (e.clientY - held[1]) * 0.008;
    held = [e.clientX, e.clientY];
  });
  on(canvas, 'pointerdown', (e) => { held = [e.clientX, e.clientY]; });
  for (const t of ['pointerup', 'pointercancel', 'blur']) on(window, t, () => { held = null; });

  let last = 0, time = 0, frames = 0, spent = 0;
  renderer.setAnimationLoop((ms) => {
    const gap = last ? (ms - last) / 1000 : 0;
    const dt = Math.min(gap, 0.1);
    last = ms;
    time += dt;
    parts.forEach((p, i) => {
      const t = Math.min(Math.max((time - i * 0.12) / LAND, 0), 1);
      const left = (1 - t) ** 3;
      p.position.set(...PIECES[i].from).multiplyScalar(left);
      p.rotation.set(left * 2.4, left * (i % 2 ? 3 : -3), left * 1.2);
    });
    const k = 1 - Math.exp(-dt * 4);
    for (const i of [0, 1]) {
      lean[i] += (pointer[i] - lean[i]) * k;
      if (!held) drag[i] *= Math.exp(-dt * 1.6); // thả tay thì từ từ quay về
    }
    mark.rotation.set(0.16 + Math.sin(time * 0.6) * 0.08 + lean[1] * 0.15 + drag[1], -0.42 + Math.sin(time * 0.45) * 0.24 + lean[0] * 0.25 + drag[0], 0);
    renderer.render(scene, camera);
    // Máy yếu dưới 12 hình/giây: dừng ở tư thế đẹp để gõ đăng nhập không bị giật.
    if (time > LAST) { frames++; spent += gap; }
    if (frames === 20 && spent / frames > 0.085) renderer.setAnimationLoop(null);
  });

  return () => {
    renderer.setAnimationLoop(null);
    watch.disconnect();
    off.abort();
  };
}
