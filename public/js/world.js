// 월드 생성: 지형 청크(지연 생성), 장애물/숲 인스턴싱, 점프대 표식, 부스트 패드, 출발/도착 게이트, 먼 산, 하늘, 날씨
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Sky } from './sky.js';
import { Weather } from './fx.js';
import { mulberry32, vnoise, hash2, clamp, lerp, smoothstep } from '/shared/rng.js';

const CH = 80;       // 청크 길이(m)
const ROW = 1.25;    // 청크 내 행 간격

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
const mx = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => {
  _q.setFromEuler(_e.set(rx, ry, rz)); _v.set(x, y, z); _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_v, _q, _s);
};

// 지오메트리에 정점 색을 굽고(non-indexed) 병합 가능한 형태로 변환
function bake(geo, color, m, snowTop) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (m) g.applyMatrix4(m);
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  const base = new THREE.Color(color), white = new THREE.Color('#ffffff');
  const nor = g.attributes.normal;
  const tmp = new THREE.Color();
  for (let i = 0; i < n; i++) {
    tmp.copy(base);
    if (snowTop) tmp.lerp(white, smoothstep(0.35, 0.65, nor.getY(i)) * snowTop);
    c[i * 3] = tmp.r; c[i * 3 + 1] = tmp.g; c[i * 3 + 2] = tmp.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
const tint = (hex, k) => { const c = new THREE.Color(hex); return k >= 0 ? c.lerp(new THREE.Color('#fff'), k) : c.lerp(new THREE.Color('#000'), -k); };

function jitter(geo, amt, seed) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const h = hash2(Math.round(x * 50), Math.round(y * 50) + Math.round(z * 50) * 7, seed);
    const k = 1 + (h - 0.5) * amt;
    p.setXYZ(i, x * k, y * (1 + (h - 0.5) * amt * 0.5), z * k);
  }
  return geo;
}

// ---- 장애물/숲 모델 (정점 색 포함 병합 지오메트리) ----
function makeModels(theme) {
  const M = {};
  const wood = '#5d3d26', snow = '#ffffff';
  const leaf = theme.tree;
  const cone = (r, h, seg = 7) => new THREE.ConeGeometry(r, h, seg);

  const layers = (list, trunkH, trunkR) => {
    const parts = [bake(new THREE.CylinderGeometry(trunkR * 0.75, trunkR, trunkH, 6), wood, mx(0, trunkH / 2, 0))];
    list.forEach(([r, h, y], i) => {
      parts.push(bake(cone(r, h), tint(leaf, -0.08 + i * 0.05), mx(0, y, 0, 0, i * 0.7, 0)));
      parts.push(bake(cone(r * 0.8, h * 0.62), snow, mx(0, y + h * 0.2, 0, 0, i * 0.7, 0)));
    });
    return mergeGeometries(parts);
  };
  M.pine = layers([[1.7, 2.5, 2.5], [1.4, 2.3, 3.8], [1.0, 2.1, 5.0]], 1.6, 0.26);
  M.spruce = layers([[1.5, 2.2, 2.4], [1.25, 2.1, 3.6], [1.0, 2.0, 4.8], [0.75, 1.8, 5.9], [0.5, 1.6, 7.0]], 1.4, 0.24);

  {
    const parts = [bake(new THREE.CylinderGeometry(0.22, 0.35, 3.4, 6), '#4a2f26', mx(0, 1.7, 0))];
    parts.push(bake(new THREE.CylinderGeometry(0.1, 0.18, 2.0, 5), '#4a2f26', mx(0.5, 3.5, 0.1, 0, 0, -0.6)));
    const pinks = [leaf, tint(leaf, 0.2), tint(leaf, -0.1), tint(leaf, 0.35)];
    [[0, 4.4, 0, 1.7], [-1.2, 3.7, 0.4, 1.2], [1.2, 3.9, -0.4, 1.3], [0.2, 5.5, 0.2, 1.1], [1.6, 4.9, 0.6, 0.9]].forEach(([x, y, z, r], i) => {
      parts.push(bake(jitter(new THREE.IcosahedronGeometry(r, 1), 0.18, i + 3), pinks[i % 4], mx(x, y, z), 0.12));
    });
    M.sakura = mergeGeometries(parts);
  }

  const rock = (r, sx, sy, sz, seed, color) => {
    const g = jitter(new THREE.DodecahedronGeometry(r, 0), 0.35, seed);
    g.applyMatrix4(mx(0, r * sy * 0.55, 0, 0, seed, 0, sx, sy, sz));
    return bake(g, color, null, 1.0);
  };
  M.rock = mergeGeometries([rock(1.3, 1, 0.75, 1.1, 1, theme.rock), rock(0.7, 1, 0.8, 1, 5, tint(theme.rock, -0.1)).applyMatrix4(mx(1.2, 0, 0.5))]);
  M.bigrock = mergeGeometries([rock(2.4, 1, 0.9, 1, 2, theme.rock), rock(1.4, 1, 0.8, 1.1, 4, tint(theme.rock, 0.08)).applyMatrix4(mx(2.1, 0, -0.8))]);

  M.log = mergeGeometries([
    bake(new THREE.CylinderGeometry(0.45, 0.45, 3.2, 8), '#6a452b', mx(0, 0.45, 0, 0, 0, Math.PI / 2)),
    bake(new THREE.CylinderGeometry(0.46, 0.46, 0.05, 8), '#d9b385', mx(1.6, 0.45, 0, 0, 0, Math.PI / 2)),
    bake(new THREE.CylinderGeometry(0.46, 0.46, 0.05, 8), '#d9b385', mx(-1.6, 0.45, 0, 0, 0, Math.PI / 2)),
    bake(new THREE.BoxGeometry(2.8, 0.14, 0.55), snow, mx(0, 0.9, 0)),
  ]);

  M.snowman = mergeGeometries([
    bake(new THREE.SphereGeometry(0.72, 8, 6), snow, mx(0, 0.7, 0)),
    bake(new THREE.SphereGeometry(0.52, 8, 6), snow, mx(0, 1.55, 0)),
    bake(new THREE.SphereGeometry(0.37, 8, 6), snow, mx(0, 2.15, 0)),
    bake(new THREE.CylinderGeometry(0.28, 0.3, 0.38, 8), '#22252e', mx(0, 2.55, 0)),
    bake(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 8), '#22252e', mx(0, 2.38, 0)),
    bake(cone(0.07, 0.5, 5), '#ff7a1a', mx(0, 2.15, 0.45, Math.PI / 2)),
    bake(new THREE.SphereGeometry(0.05, 5, 4), '#111', mx(-0.13, 2.25, 0.33)),
    bake(new THREE.SphereGeometry(0.05, 5, 4), '#111', mx(0.13, 2.25, 0.33)),
    bake(new THREE.TorusGeometry(0.34, 0.08, 5, 10), '#e63946', mx(0, 1.88, 0, Math.PI / 2)),
  ]);

  M.lantern = mergeGeometries([
    bake(new THREE.BoxGeometry(0.95, 0.3, 0.95), '#8d909c', mx(0, 0.15, 0), 0, 0, 0, 1, 1, 1),
    bake(new THREE.CylinderGeometry(0.2, 0.26, 1.3, 6), '#9a9daa', mx(0, 0.95, 0)),
    bake(new THREE.BoxGeometry(0.7, 0.2, 0.7), '#8d909c', mx(0, 1.7, 0)),
    bake(new THREE.BoxGeometry(0.5, 0.55, 0.5), '#ffd98a', mx(0, 2.05, 0)),
    bake(cone(0.62, 0.5, 4), '#7c7f8c', mx(0, 2.55, 0, 0, Math.PI / 4, 0), 0.0),
    bake(cone(0.5, 0.3, 4), snow, mx(0, 2.7, 0, 0, Math.PI / 4, 0)),
  ]);

  {
    const parts = [];
    [[0, 0, 0, 1.0, 0, 0], [0.9, 0, 0.3, 0.7, 0.35, 0.2], [-0.8, 0, -0.3, 0.75, -0.3, -0.25], [0.2, 0, -0.9, 0.55, 0.1, -0.35]].forEach(([x, y, z, s, rz, rx], i) => {
      parts.push(bake(new THREE.OctahedronGeometry(0.62, 0), i % 2 ? '#c9f6ff' : '#8fe9ff', mx(x, 0.9 * s, z, rx, i, rz, s, s * 2.6, s)));
    });
    M.crystal = mergeGeometries(parts);
  }

  {
    const parts = [];
    const cols = [theme.rock, tint(theme.rock, 0.18), tint(theme.rock, -0.12), tint(theme.rock, 0.08)];
    for (let i = 0; i < 9; i++) {
      const r = 2.15 - i * 0.03 + (i % 2) * 0.12;
      parts.push(bake(new THREE.CylinderGeometry(r - 0.05, r, 1.15, 9), cols[i % 4], mx(0, 0.57 + i * 1.15, 0, 0, i * 0.4, 0)));
    }
    parts.push(bake(new THREE.CylinderGeometry(2.45, 2.25, 0.5, 9), tint(theme.rock, -0.2), mx(0, 10.6, 0)));
    parts.push(bake(new THREE.CylinderGeometry(2.25, 2.3, 0.22, 9), snow, mx(0, 10.95, 0)));
    M.pillar = mergeGeometries(parts);
  }
  return M;
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export class World {
  constructor(scene, map, course, opts = {}) {
    this.scene = scene; this.map = map; this.course = course; this.theme = map.theme;
    this.quality = opts.quality ?? 1;
    this.root = new THREE.Group(); scene.add(this.root);
    this.chunks = new Map();
    this.time = 0;
    const th = this.theme;

    // ---- 하늘/안개/조명 ----
    this.sky = new Sky();
    this.sky.apply(th.sky);
    scene.add(this.sky.mesh);
    scene.fog = new THREE.Fog(th.fog.color, th.fog.near, th.fog.far);
    const sd = this.sky.sunDir;
    this.lightDir = new THREE.Vector3(sd.x, Math.max(sd.y, 0.5), sd.z).normalize();
    this.hemi = new THREE.HemisphereLight(th.light.hemiSky, th.light.hemiGround, th.light.hemiI);
    this.sun = new THREE.DirectionalLight(th.light.sun, th.light.sunI);
    this.sun.target = new THREE.Object3D();
    if (this.quality >= 1) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(this.quality >= 2 ? 2048 : 1024, this.quality >= 2 ? 2048 : 1024);
      const sc = this.sun.shadow.camera;
      sc.left = -42; sc.right = 42; sc.top = 42; sc.bottom = -42; sc.near = 1; sc.far = 260;
      this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.05;
    }
    this.root.add(this.hemi, this.sun, this.sun.target);

    // ---- 지형 재질 ----
    this.terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
    this.snowC = { base: new THREE.Color(th.snow.base), shade: new THREE.Color(th.snow.shade), edge: new THREE.Color(th.snow.edge), rock: new THREE.Color(th.rock) };
    this.accent = new THREE.Color(th.accent);

    this.buildMountains();
    this.buildDecor();
    this.buildMarkers();
    this.buildPads();
    this.buildGates();
    this.weather = new Weather(scene, th.particles, this.quality);
    this.prebuild(0);
  }

  // ------------------------------------------------------------ 지형
  makeOffsets() {
    const hw = this.course.hw, inner = hw + 6;
    const pos = [];
    for (let u = 0; u <= inner + 0.001; u += 1.6) pos.push(u);
    let u = pos[pos.length - 1], s = 1.6;
    while (u < hw + 150) { s *= 1.33; u += s; pos.push(u); }
    const all = [];
    for (let i = pos.length - 1; i > 0; i--) all.push(-pos[i]);
    for (const v of pos) all.push(v);
    return all;
  }

  chunkRange(p) {
    const far = this.theme.fog.far + 40;
    return [Math.floor((p - 130) / CH), Math.floor((p + far) / CH)];
  }

  prebuild(p) {
    const [a, b] = this.chunkRange(p);
    for (let k = a; k <= b; k++) this.ensureChunk(k);
  }

  ensureChunk(k) {
    if (this.chunks.has(k)) return;
    if (k * CH > this.course.length + 260 || (k + 1) * CH < -260) return;
    const mesh = this.buildChunk(k);
    this.chunks.set(k, mesh);
    this.root.add(mesh);
  }

  buildChunk(k) {
    const course = this.course, hw = course.hw;
    if (!this.offsets) { this.offsets = this.makeOffsets(); }
    const U = this.offsets, W = U.length;
    const p0 = k * CH, R = Math.round(CH / ROW) + 1;
    const pos = new Float32Array(R * W * 3), nor = new Float32Array(R * W * 3), col = new Float32Array(R * W * 3);
    const sd = this.lightDir;
    const { base, shade, edge, rock } = this.snowC;
    const ice = new THREE.Color('#d2ecff'), accent = this.accent;
    const c = new THREE.Color();
    const e = 0.6;
    const seed = course.seed;
    let vi = 0;
    for (let r = 0; r < R; r++) {
      const p = p0 + r * ROW;
      const cx = course.centerX(p);
      for (let ci = 0; ci < W; ci++) {
        const u = U[ci], x = cx + u;
        const y = course.height(x, p);
        const hx = (course.height(x + e, p) - course.height(x - e, p)) / (2 * e);
        const hp = (course.height(x, p + e) - course.height(x, p - e)) / (2 * e);
        // 월드 z = -p → dy/dz = -hp, 법선 = (-hx, 1, hp)
        let nx = -hx, ny = 1, nz = hp;
        const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
        pos[vi] = x; pos[vi + 1] = y; pos[vi + 2] = -p;
        nor[vi] = nx; nor[vi + 1] = ny; nor[vi + 2] = nz;

        const sun = Math.max(0, nx * sd.x + ny * sd.y + nz * sd.z);
        c.copy(shade).lerp(base, clamp(0.28 + sun * 0.85, 0, 1));
        const off = smoothstep(hw - 3, hw + 6, Math.abs(u));
        c.lerp(edge, off * 0.55);
        const nz1 = vnoise(x * 0.35, p * 0.35, seed + 3);
        c.multiplyScalar((0.95 + nz1 * 0.1) * 1.28);   // 눈이 칙칙해 보이지 않게 밝기 보정
        const rockK = smoothstep(0.80, 0.50, ny);
        if (rockK > 0) c.lerp(rock, rockK * 0.85);
        // 점프대 표식
        if (Math.abs(u) < hw + 2) {
          course.forRamps(p, 0, (rp) => {
            const t = (p - rp.p) / rp.len, dx = Math.abs(x - rp.x);
            if (t >= -0.02 && t <= 1.02 && dx <= rp.w + 0.4) {
              c.lerp(ice, 0.8);
              if (t > 0.86 || dx > rp.w - 0.9) c.lerp(accent, 0.75);
            }
          });
        }
        col[vi] = c.r; col[vi + 1] = c.g; col[vi + 2] = c.b;
        vi += 3;
      }
    }
    const idx = new Uint32Array((R - 1) * (W - 1) * 6);
    let ii = 0;
    for (let r = 0; r < R - 1; r++) {
      for (let ci = 0; ci < W - 1; ci++) {
        const a = r * W + ci, b = a + 1, d = a + W, f = d + 1;
        idx[ii++] = a; idx[ii++] = b; idx[ii++] = d;
        idx[ii++] = b; idx[ii++] = f; idx[ii++] = d;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, this.terrainMat);
    m.receiveShadow = this.quality >= 1;
    return m;
  }

  setShadows(on) { this.sun.castShadow = on && this.quality >= 1; }

  // ------------------------------------------------------------ 먼 산
  buildMountains() {
    const th = this.theme;
    const mk = (R, baseRel, amp, off, colTop, colSnow, seed, fogBlend) => {
      const N = 220;
      const pos = [], col = [], idx = [];
      const fog = new THREE.Color(th.fog.color), top = new THREE.Color(colTop), sn = new THREE.Color(colSnow);
      const c = new THREE.Color();
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        const nA = Math.cos(a) * 1.7, nB = Math.sin(a) * 1.7;
        let n = vnoise(nA * 3 + 10, nB * 3, seed) * 0.62 + vnoise(nA * 9, nB * 9 + 4, seed + 1) * 0.28 + vnoise(nA * 26, nB * 26, seed + 2) * 0.1;
        n = Math.pow(n, 1.6);
        const hTop = off + amp * n;
        const x = Math.sin(a) * R, z = -Math.cos(a) * R;
        const levels = [baseRel, off - 40, hTop * 0.7 + off * 0.3, hTop];
        levels.forEach((y, li) => {
          pos.push(x, y, z);
          if (li === 0) c.copy(fog);
          else if (li === 1) c.copy(fog).lerp(top, 0.35 * (1 - fogBlend) + 0.1);
          else if (li === 2) c.copy(top).lerp(fog, fogBlend);
          else { c.copy(top).lerp(fog, fogBlend); c.lerp(sn, smoothstep(off + amp * 0.35, off + amp * 0.8, y) * 0.95 * (1 - fogBlend * 0.6)); }
          col.push(c.r, c.g, c.b);
        });
      }
      for (let i = 0; i < N; i++) {
        for (let l = 0; l < 3; l++) {
          const a = i * 4 + l, b = a + 4, d = a + 1, f = b + 1;
          idx.push(a, b, d, b, f, d);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, depthWrite: true }));
      m.frustumCulled = false; m.renderOrder = -500;
      return m;
    };
    this.mount = new THREE.Group();
    this.mount.add(mk(1500, -700, 360, 10, th.mountains[1], th.snowcap, this.course.seed + 31, 0.5));
    this.mount.add(mk(1000, -700, 240, -60, th.mountains[0], th.snowcap, this.course.seed + 77, 0.22));
    this.scene.add(this.mount);
  }

  // ------------------------------------------------------------ 장애물/숲
  buildDecor() {
    const course = this.course, th = this.theme, map = this.map, hw = course.hw;
    const models = makeModels(th);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true });
    const crystalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.1, emissive: new THREE.Color(th.accent), emissiveIntensity: 0.55, flatShading: true });
    const inst = {}; // type -> [{x,y,z,rot,s,sy}]
    const add = (type, x, y, z, rot, s, sy = s) => { (inst[type] ||= []).push({ x, y, z, rot, s, sy }); };

    for (const o of course.obstacles) {
      add(o.type, o.x, course.height(o.x, o.p) - 0.08, -o.p, o.rot, o.s);
    }
    // 숲/바위 장식
    const rng = mulberry32(course.seed * 3 + 5);
    const dens = [0.5, 0.75, 1][this.quality];
    const f = map.forest;
    for (let p = -60; p < course.length + 220; p += 5.2 / dens) {
      for (const side of [-1, 1]) {
        const n = 1 + (rng() < 0.55 ? 1 : 0);
        for (let i = 0; i < n; i++) {
          const u = hw + 7 + Math.pow(rng(), 1.7) * 85;
          const pp = p + (rng() - 0.5) * 5;
          const x = course.centerX(pp) + side * u;
          const y = course.baseHeight(x, pp) - 0.15;
          const s = 0.8 + rng() * 0.95;
          if (f === 'pillar') {
            if (rng() < 0.55) add('pillar', x, y - 1, -pp, rng() * 6, 0.9 + rng() * 0.8, 0.8 + rng() * 2.2);
            else add(rng() < 0.5 ? 'bigrock' : 'rock', x, y, -pp, rng() * 6, s * 1.3);
          } else if (rng() < 0.08) add('rock', x, y, -pp, rng() * 6, s * 1.2);
          else add(f, x, y, -pp, rng() * 6.28, s, s * (0.9 + rng() * 0.5));
        }
      }
    }
    this.instMeshes = [];
    for (const [type, list] of Object.entries(inst)) {
      const im = new THREE.InstancedMesh(models[type], type === 'crystal' ? crystalMat : mat, list.length);
      const q = new THREE.Quaternion(), pv = new THREE.Vector3(), sv = new THREE.Vector3(), ax = new THREE.Vector3(0, 1, 0);
      list.forEach((o, i) => {
        q.setFromAxisAngle(ax, o.rot); pv.set(o.x, o.y, o.z); sv.set(o.s, o.sy, o.s);
        im.setMatrixAt(i, _m.compose(pv, q, sv));
      });
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = this.quality >= 1; im.receiveShadow = this.quality >= 1;
      im.frustumCulled = false;
      this.root.add(im);
      this.instMeshes.push(im);
    }
  }

  // ------------------------------------------------------------ 코스 표식
  buildMarkers() {
    const course = this.course, hw = course.hw, th = this.theme;
    // 가장자리 폴대
    const poleGeo = mergeGeometries([
      bake(new THREE.CylinderGeometry(0.07, 0.09, 2.4, 5), '#ffffff', mx(0, 1.2, 0)),
      bake(new THREE.ConeGeometry(0.28, 0.6, 5), th.accent, mx(0, 2.4, 0)),
    ]);
    const list = [];
    for (let p = 14; p < course.length; p += 26) for (const side of [-1, 1]) {
      const x = course.centerX(p) + side * (hw + 0.8);
      list.push([x, course.baseHeight(x, p) - 0.05, -p]);
    }
    const im = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), list.length);
    list.forEach((l, i) => im.setMatrixAt(i, mx(l[0], l[1], l[2])));
    im.castShadow = this.quality >= 1; im.frustumCulled = false;
    this.root.add(im);

    // 점프대 깃대
    const postGeo = mergeGeometries([
      bake(new THREE.CylinderGeometry(0.08, 0.1, 3.2, 6), '#ffffff', mx(0, 1.6, 0)),
      bake(new THREE.BoxGeometry(0.9, 0.55, 0.05), th.accent, mx(0.45, 2.9, 0)),
    ]);
    const posts = [];
    for (const rp of course.ramps) for (const side of [-1, 1]) {
      const x = rp.x + side * (rp.w + 0.9), p = rp.p + rp.len * 0.5;
      posts.push([x, course.baseHeight(x, p), -p, side]);
    }
    const im2 = new THREE.InstancedMesh(postGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), posts.length);
    posts.forEach((l, i) => im2.setMatrixAt(i, mx(l[0], l[1], l[2], 0, l[3] < 0 ? Math.PI : 0, 0)));
    im2.frustumCulled = false; im2.castShadow = this.quality >= 1;
    this.root.add(im2);

    // 거리 표지판
    for (let d = 250; d < course.length; d += 250) {
      const x = course.centerX(d) + (hw + 2.2);
      const tex = canvasTex(256, 128, (g, w, h) => {
        g.fillStyle = 'rgba(14,20,40,.82)'; g.roundRect(4, 4, w - 8, h - 8, 22); g.fill();
        g.strokeStyle = th.accent; g.lineWidth = 6; g.stroke();
        g.fillStyle = '#fff'; g.font = '900 64px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(`${course.length - d}m`, w / 2, h / 2 + 4);
      });
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, fog: true }));
      sp.scale.set(6, 3, 1);
      sp.position.set(x, course.baseHeight(x, d) + 4.5, -d);
      this.root.add(sp);
    }
  }

  buildPads() {
    const course = this.course, th = this.theme;
    this.padTex = canvasTex(128, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(255,255,255,0.0)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.18)'); grd.addColorStop(1, 'rgba(255,255,255,0.0)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 3; i++) {
        const y = 40 + i * 74;
        g.lineWidth = 16; g.lineJoin = 'round'; g.lineCap = 'round';
        g.strokeStyle = th.accent; g.shadowColor = th.accent; g.shadowBlur = 18;
        g.beginPath(); g.moveTo(22, y + 36); g.lineTo(w / 2, y); g.lineTo(w - 22, y + 36); g.stroke();
        g.shadowBlur = 0; g.lineWidth = 6; g.strokeStyle = '#ffffff';
        g.beginPath(); g.moveTo(30, y + 36); g.lineTo(w / 2, y + 4); g.lineTo(w - 30, y + 36); g.stroke();
      }
    });
    this.padTex.wrapT = THREE.RepeatWrapping;
    const mat = new THREE.MeshBasicMaterial({ map: this.padTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true });
    const nx = 4, nr = 8;
    const geos = [];
    for (const pd of course.pads) {
      const w = pd.r * 0.95, l = pd.r * 1.5;
      const pos = [], uv = [], idx = [];
      for (let r = 0; r <= nr; r++) for (let c = 0; c <= nx; c++) {
        const lx = (c / nx * 2 - 1) * w, lp = (r / nr * 2 - 1) * l;
        const x = pd.x + lx, p = pd.p + lp;
        pos.push(x, course.height(x, p) + 0.08, -p);
        uv.push(c / nx, r / nr);
      }
      for (let r = 0; r < nr; r++) for (let c = 0; c < nx; c++) {
        const a = r * (nx + 1) + c, b = a + 1, d = a + nx + 1, f = d + 1;
        idx.push(a, b, d, b, f, d);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      geos.push(g);
    }
    if (geos.length) {
      const merged = mergeGeometries(geos);
      const m = new THREE.Mesh(merged, mat);
      m.frustumCulled = false; m.renderOrder = 2;
      this.root.add(m);
    }
  }

  buildGates() {
    const course = this.course, th = this.theme, hw = course.hw;
    const mk = (p, text, checker) => {
      const g = new THREE.Group();
      const x0 = course.centerX(p), y0 = course.baseHeight(x0, p);
      const half = hw - 1.2;
      const postMat = new THREE.MeshStandardMaterial({ color: '#f2f6ff', roughness: 0.5 });
      const accMat = new THREE.MeshStandardMaterial({ color: th.accent, roughness: 0.45, emissive: th.accent, emissiveIntensity: 0.25 });
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 8.4, 10), postMat);
        post.position.set(s * half, 4.2, 0); post.castShadow = this.quality >= 1;
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 8), accMat); cap.position.set(s * half, 8.5, 0);
        g.add(post, cap);
      }
      const tex = canvasTex(1024, 160, (c, w, h) => {
        const grd = c.createLinearGradient(0, 0, w, 0);
        grd.addColorStop(0, '#0e1630'); grd.addColorStop(0.5, '#1d2a55'); grd.addColorStop(1, '#0e1630');
        c.fillStyle = grd; c.fillRect(0, 0, w, h);
        if (checker) {
          const s = 20;
          for (let y = 0; y < 3; y++) for (let x = 0; x < w / s; x++) { c.fillStyle = (x + y) % 2 ? '#fff' : '#111'; c.fillRect(x * s, y * s, s, s); c.fillRect(x * s, h - (y + 1) * s, s, s); }
        }
        c.fillStyle = '#ffffff'; c.font = '900 92px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.shadowColor = th.accent; c.shadowBlur = 24;
        c.fillText(text, w / 2, h / 2 + 4);
      });
      const banner = new THREE.Mesh(new THREE.BoxGeometry(half * 2, 2.6, 0.5), [
        accMat, accMat, accMat, accMat, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })]);
      banner.position.set(0, 7.4, 0); banner.castShadow = this.quality >= 1;
      g.add(banner);
      const line = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, 1.1), new THREE.MeshBasicMaterial({
        map: canvasTex(512, 64, (c, w, h) => { const s = 32; for (let y = 0; y < 2; y++) for (let x = 0; x < w / s; x++) { c.fillStyle = (x + y) % 2 ? '#fff' : '#161616'; c.fillRect(x * s, y * s, s, s); } }),
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      line.position.set(0, 0.12, 0);
      line.rotation.x = -Math.PI / 2 + Math.atan(course.slope);
      g.add(line);
      g.position.set(x0, y0, -p);
      this.root.add(g);
    };
    mk(0, 'S K I I I', false);
    mk(course.length, 'FINISH', true);
  }

  // ------------------------------------------------------------ 갱신
  update(dt, t, focus, camera) {
    this.time = t;
    this.sky.update(camera, t);
    this.mount.position.set(camera.position.x, camera.position.y, camera.position.z);
    this.weather.update(t, camera);
    this.padTex.offset.y -= dt * 0.9;

    // 청크 스트리밍 (프레임당 최대 2개)
    const [a, b] = this.chunkRange(focus.p);
    let built = 0;
    for (let k = a; k <= b && built < 2; k++) {
      if (!this.chunks.has(k)) { const before = this.chunks.size; this.ensureChunk(k); if (this.chunks.size > before) built++; }
    }
    for (const [k, m] of this.chunks) {
      if (k < a - 1 || k > b + 1) { this.root.remove(m); m.geometry.dispose(); this.chunks.delete(k); }
    }

    // 그림자 카메라 추적
    const fx = focus.x, fy = focus.y, fz = -focus.p;
    this.sun.target.position.set(fx, fy, fz);
    this.sun.position.set(fx + this.lightDir.x * 110, fy + this.lightDir.y * 110, fz + this.lightDir.z * 110);
    this.sun.target.updateMatrixWorld();
  }

  setViewport(h) { this.weather.setViewport(h); }

  dispose() {
    const sc = this.scene;
    sc.remove(this.root, this.sky.mesh, this.mount);
    this.weather.dispose();
    const kill = (o) => o.traverse((n) => {
      if (n.geometry) n.geometry.dispose();
      if (n.material) { const ms = Array.isArray(n.material) ? n.material : [n.material]; ms.forEach((m) => { m.map?.dispose?.(); m.dispose(); }); }
    });
    kill(this.root); kill(this.mount);
    this.sky.mesh.geometry.dispose(); this.sky.mesh.material.dispose();
    sc.fog = null;
  }
}
