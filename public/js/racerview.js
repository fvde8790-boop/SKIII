// 라이더 모델(캐릭터 8종 × 보드 8종 × 보드/스키 장비) + 애니메이션 + 빛 트레일 + 이름표
import * as THREE from 'three';
import { charById, boardById } from '/shared/skins.js';
import { clamp, lerp } from '/shared/rng.js';

const TAU = Math.PI * 2;
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.02, ...o });
const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
const ball = (r, m, ws = 14, hs = 10) => new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), m);

// ---------------------------------------------------------------- 보드 무늬
const patCache = new Map();
export function boardTexture(b) {
  if (patCache.has(b.id)) return patCache.get(b.id);
  const W = 128, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, b.a); grd.addColorStop(1, b.b);
  const fill = (s) => { g.fillStyle = s; g.fillRect(0, 0, W, H); };
  const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  switch (b.pattern) {
    case 'stripe':
      fill(b.a); g.fillStyle = b.b;
      g.fillRect(W * 0.38, 0, W * 0.24, H);
      for (let y = 40; y < H; y += 90) g.fillRect(0, y, W, 16);
      break;
    case 'gradient': fill(grd); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(W * 0.46, 0, W * 0.08, H); break;
    case 'flame':
      fill(b.a);
      g.fillStyle = b.b;
      for (let i = 0; i < 6; i++) {
        const x = 12 + i * 20, h = 130 + rnd(i) * 160;
        g.beginPath(); g.moveTo(x - 12, H); g.quadraticCurveTo(x - 6, H - h * 0.5, x, H - h); g.quadraticCurveTo(x + 6, H - h * 0.5, x + 12, H); g.fill();
      }
      g.fillStyle = '#fff5b0';
      for (let i = 0; i < 6; i++) { const x = 12 + i * 20, h = 40 + rnd(i + 9) * 70; g.beginPath(); g.moveTo(x - 6, H); g.quadraticCurveTo(x, H - h, x + 6, H); g.fill(); }
      break;
    case 'stars':
      fill(grd); g.fillStyle = '#fff';
      for (let i = 0; i < 70; i++) { const x = rnd(i) * W, y = rnd(i + 50) * H, r = 1 + rnd(i + 99) * 3.2; g.globalAlpha = 0.5 + rnd(i + 7) * 0.5; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
      g.globalAlpha = 1;
      break;
    case 'rainbow': {
      const cols = ['#ff4d6d', '#ff9a3d', '#ffe14d', '#5be37d', '#4dd2ff', '#9b6bff'];
      cols.forEach((col, i) => { g.fillStyle = col; g.fillRect(0, (i / cols.length) * H, W, H / cols.length + 1); });
      g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(W * 0.45, 0, W * 0.1, H);
      break;
    }
    case 'petals':
      fill(b.a); g.fillStyle = b.b;
      for (let i = 0; i < 26; i++) { const x = rnd(i) * W, y = rnd(i + 30) * H; g.save(); g.translate(x, y); g.rotate(rnd(i + 5) * 6); g.beginPath(); g.ellipse(0, 0, 14, 7, 0, 0, TAU); g.fill(); g.restore(); }
      break;
    case 'lines':
      fill(b.a); g.strokeStyle = b.b; g.lineWidth = 6; g.shadowColor = b.b; g.shadowBlur = 12;
      for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(16 + i * 24, 0); g.lineTo(16 + i * 24 + (i - 2) * 10, H); g.stroke(); }
      break;
    case 'waves':
      fill(grd); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 5;
      for (let y = 20; y < H; y += 34) { g.beginPath(); for (let x = 0; x <= W; x += 8) { const yy = y + Math.sin(x * 0.11 + y * 0.05) * 8; if (x) g.lineTo(x, yy); else g.moveTo(x, yy); } g.stroke(); }
      break;
    case 'cracks':
      fill(b.a); g.strokeStyle = b.b; g.lineWidth = 5; g.shadowColor = b.b; g.shadowBlur = 14;
      for (let i = 0; i < 9; i++) { let x = rnd(i) * W, y = (i / 9) * H; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (rnd(i * 7 + k) - 0.5) * 50; y += 20 + rnd(i * 3 + k) * 30; g.lineTo(x, y); } g.stroke(); }
      break;
    case 'grid':
      fill(b.a); g.strokeStyle = b.b; g.lineWidth = 3; g.shadowColor = b.b; g.shadowBlur = 10;
      for (let x = 0; x <= W; x += 21) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
      for (let y = 0; y <= H; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
      break;
    default: fill(grd);
  }
  g.shadowBlur = 0;
  g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, 0, 6, H); g.fillRect(W - 6, 0, 6, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  patCache.set(b.id, t);
  return t;
}

// ---------------------------------------------------------------- 장비
function buildGear(boardId, gear) {
  const b = boardById(boardId);
  const g = new THREE.Group();
  const top = new THREE.MeshStandardMaterial({ map: boardTexture(b), roughness: 0.4, metalness: 0.1 });
  const edge = mat(b.a, { roughness: 0.5 });
  const dark = mat('#20232b');
  const mkDeck = (w, len, x) => {
    const d = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, 0.055, len), [edge, edge, top, dark, edge, edge]);
    d.add(body);
    for (const s of [-1, 1]) {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.055, 0.3), edge);
      tip.position.set(0, 0.055, s * (len / 2 + 0.07)); tip.rotation.x = s * 0.42;
      d.add(tip);
    }
    d.position.x = x; d.position.y = 0.03;
    return d;
  };
  if (gear === 'ski') {
    g.add(mkDeck(0.12, 1.55, -0.17), mkDeck(0.12, 1.55, 0.17));
    for (const x of [-0.17, 0.17]) { const bind = box(0.1, 0.07, 0.3, dark); bind.position.set(x, 0.09, 0.05); g.add(bind); }
  } else {
    g.add(mkDeck(0.36, 1.45, 0));
    for (const z of [-0.28, 0.28]) { const bind = box(0.3, 0.07, 0.14, dark); bind.position.set(0, 0.1, z); bind.rotation.y = 0.0; g.add(bind); }
  }
  return g;
}

// ---------------------------------------------------------------- 캐릭터
function buildRider(charId, gear) {
  const c = charById(charId);
  const jacket = mat(c.jacket), pants = mat(c.pants), skin = mat(c.skin, { roughness: 0.8 });
  const hat = mat(c.hatColor), dark = mat('#1d2030'), scarf = mat(c.scarf);
  const root = new THREE.Group();

  // 다리
  const legs = new THREE.Group(); root.add(legs);
  const legL = new THREE.Group(), legR = new THREE.Group();
  for (const [lg, x] of [[legL, -0.13], [legR, 0.13]]) {
    const leg = box(0.17, 0.5, 0.2, pants); leg.position.y = 0.43;
    const boot = box(0.2, 0.18, 0.34, dark); boot.position.set(0, 0.09, -0.04);
    lg.add(leg, boot); lg.position.x = x; legs.add(lg);
  }

  // 몸통
  const hips = new THREE.Group(); hips.position.y = 0.68; root.add(hips);
  const torso = box(0.46, 0.55, 0.3, jacket); torso.position.y = 0.3; hips.add(torso);
  const belt = box(0.48, 0.07, 0.32, dark); belt.position.y = 0.04; hips.add(belt);
  const pack = box(0.3, 0.32, 0.12, mat(c.hatColor, { roughness: 0.8 })); pack.position.set(0, 0.34, 0.2); hips.add(pack);

  // 팔
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * 0.31, 0.52, 0);
    const arm = box(0.12, 0.46, 0.13, jacket); arm.position.y = -0.22;
    const hand = ball(0.075, dark, 8, 6); hand.position.y = -0.47;
    sh.add(arm, hand);
    if (gear === 'ski') {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.25, 5), mat('#c9ced9', { metalness: 0.6, roughness: 0.3 }));
      pole.position.set(0, -0.5, 0.45); pole.rotation.x = -1.05; sh.add(pole);
    }
    hips.add(sh); arms.push(sh);
  }

  // 머리
  const head = new THREE.Group(); head.position.y = 0.88; hips.add(head);
  const skull = ball(0.25, skin, 16, 12); head.add(skull);
  const gog = box(0.37, 0.12, 0.1, mat(c.goggle, { roughness: 0.15, metalness: 0.4, emissive: c.goggle, emissiveIntensity: 0.12 }));
  gog.position.set(0, 0.03, -0.2); head.add(gog);
  const band = box(0.52, 0.06, 0.4, dark); band.position.set(0, 0.03, -0.02); head.add(band);
  const nose = ball(0.035, skin, 6, 5); nose.position.set(0, -0.05, -0.25); head.add(nose);

  const dome = (r, y, m, sy = 0.75) => { const d = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10, 0, TAU, 0, Math.PI / 2), m); d.position.y = y; d.scale.y = sy; return d; };
  switch (c.hat) {
    case 'beanie': { head.add(dome(0.28, 0.08, hat, 0.95)); const pom = ball(0.075, mat('#ffffff'), 8, 6); pom.position.y = 0.34; head.add(pom); const cuff = box(0.55, 0.07, 0.5, mat(c.scarf)); cuff.position.y = 0.1; head.add(cuff); break; }
    case 'bear': { head.add(dome(0.27, 0.05, hat, 0.8)); for (const s of [-1, 1]) { const e = ball(0.09, hat, 8, 6); e.position.set(s * 0.2, 0.25, 0.0); head.add(e); } break; }
    case 'fox': { head.add(dome(0.27, 0.05, hat, 0.8)); for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.26, 4), hat); e.position.set(s * 0.15, 0.36, 0); head.add(e); const ie = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 4), mat('#fff')); ie.position.set(s * 0.15, 0.33, -0.04); head.add(ie); } break; }
    case 'bunny': { head.add(dome(0.27, 0.05, hat, 0.75)); for (const s of [-1, 1]) { const e = box(0.09, 0.42, 0.05, hat); e.position.set(s * 0.1, 0.46, 0.02); e.rotation.z = -s * 0.12; head.add(e); const ie = box(0.045, 0.3, 0.03, mat('#ffb3d1')); ie.position.set(s * 0.1, 0.46, -0.01); ie.rotation.z = -s * 0.12; head.add(ie); } break; }
    case 'penguin': { head.add(dome(0.275, 0.05, hat, 0.95)); const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 4), mat('#ffa31a')); beak.rotation.x = -Math.PI / 2; beak.position.set(0, -0.06, -0.3); head.add(beak); break; }
    case 'astro': { const bub = ball(0.33, new THREE.MeshStandardMaterial({ color: hat.color, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.3 }), 18, 12); head.add(bub); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 6, 16), mat('#e3e8f5')); ring.rotation.x = Math.PI / 2; ring.position.y = -0.2; head.add(ring); break; }
    case 'ninja': { head.add(dome(0.265, 0.06, hat, 0.9)); const mask = box(0.5, 0.17, 0.46, hat); mask.position.set(0, -0.12, -0.02); head.add(mask); const tail = box(0.07, 0.07, 0.5, mat(c.scarf)); tail.position.set(0, 0.07, 0.4); tail.rotation.x = 0.2; head.add(tail); const hb = box(0.54, 0.07, 0.5, mat(c.scarf)); hb.position.set(0, 0.17, 0); head.add(hb); break; }
    case 'visor': { head.add(dome(0.27, 0.06, mat('#2a1052'), 0.9)); const v = box(0.5, 0.06, 0.14, new THREE.MeshStandardMaterial({ color: hat.color, emissive: hat.color, emissiveIntensity: 0.9 })); v.position.set(0, 0.2, -0.2); head.add(v); break; }
    case 'robot': {
      const hd = box(0.5, 0.46, 0.46, mat('#9aa7bd', { metalness: 0.6, roughness: 0.35 })); hd.position.y = 0.02; head.add(hd);
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 5), dark); ant.position.set(0.12, 0.38, 0); head.add(ant);
      const tip = ball(0.045, new THREE.MeshStandardMaterial({ color: hat.color, emissive: hat.color, emissiveIntensity: 0.9 }), 8, 6); tip.position.set(0.12, 0.5, 0); head.add(tip);
      for (const sd of [-1, 1]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 8), mat('#566178')); e.rotation.z = Math.PI / 2; e.position.set(sd * 0.27, 0.02, 0); head.add(e); }
      gog.position.z = -0.25; gog.scale.set(1.15, 1, 1); nose.visible = false; break;
    }
    case 'dragon': {
      head.add(dome(0.27, 0.05, hat, 0.9));
      for (const sd of [-1, 1]) { const h = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 5), mat('#f4e3c3')); h.position.set(sd * 0.17, 0.34, 0.02); h.rotation.z = -sd * 0.4; h.rotation.x = -0.2; head.add(h); }
      for (let i = 0; i < 4; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.13, 4), mat('#ffb000')); sp.position.set(0, 0.27 - i * 0.015, 0.08 + i * 0.1); sp.rotation.x = 0.5 + i * 0.1; head.add(sp); }
      break;
    }
    case 'crown': {
      const gold = mat('#ffd23f', { metalness: 0.7, roughness: 0.25, emissive: '#7a5a00', emissiveIntensity: 0.3, side: THREE.DoubleSide });
      head.add(dome(0.26, 0.1, mat('#7b1fa2'), 0.55));
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.22, 0.14, 10, 1, true), gold); base.position.y = 0.26; head.add(base);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        const pk = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 4), gold); pk.position.set(Math.cos(a) * 0.235, 0.38, Math.sin(a) * 0.235); head.add(pk);
        const gc = i % 2 ? '#ff4d6d' : '#4de1ff';
        const gem = ball(0.03, mat(gc, { emissive: gc, emissiveIntensity: 0.6 }), 6, 5); gem.position.set(Math.cos(a) * 0.245, 0.27, Math.sin(a) * 0.245); head.add(gem);
      }
      break;
    }
    default: break;
  }

  // 목도리
  const neck = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.065, 6, 14), scarf);
  neck.rotation.x = Math.PI / 2; neck.position.y = 0.6; hips.add(neck);
  const tail = box(0.1, 0.32, 0.04, scarf); tail.position.set(0.1, 0.45, 0.22); tail.rotation.x = 0.35; hips.add(tail);

  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { root, hips, head, arms, legs, tail, torso, hat: c.hat };
}

// ---------------------------------------------------------------- 이름표 / 트레일
function nameSprite(text, color) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 80;
  const g = c.getContext('2d');
  g.font = '800 40px system-ui, "Noto Sans KR", sans-serif';
  const w = Math.min(360, g.measureText(text).width + 40);
  g.fillStyle = 'rgba(10,16,34,.62)'; g.beginPath(); g.roundRect((384 - w) / 2, 10, w, 58, 29); g.fill();
  g.fillStyle = color; g.beginPath(); g.arc((384 - w) / 2 + 22, 39, 8, 0, TAU); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 384 / 2 + 8, 41, 300);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  s.scale.set(4.2, 0.88, 1); s.renderOrder = 20;
  return s;
}

const TRAIL_N = 46;

export class RacerView {
  constructor(scene, opts) {
    this.scene = scene;
    this.opts = opts;
    this.board = boardById(opts.board);
    this.gear = opts.gear === 'ski' ? 'ski' : 'board';
    this.group = new THREE.Group();
    this.tumble = new THREE.Group();            // 넘어질 때 회전
    this.tumble.position.y = 0.6;
    this.inner = new THREE.Group();             // 장비+라이더
    this.inner.position.y = -0.6;
    this.tumble.add(this.inner); this.group.add(this.tumble);

    this.gearMesh = buildGear(opts.board, this.gear);
    this.inner.add(this.gearMesh);
    this.rig = buildRider(opts.char, this.gear);
    this.rig.root.position.y = 0.075;
    this.pivot = new THREE.Group();
    this.pivot.add(this.rig.root);
    this.inner.add(this.pivot);
    if (this.gear === 'board') { this.pivot.rotation.y = Math.PI / 2; this.rig.head.rotation.y = -Math.PI / 2; }
    this.gearMesh.castShadow = true; this.gearMesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });

    this.group.rotation.order = 'YXZ';
    scene.add(this.group);

    if (opts.name) {
      this.tag = nameSprite(opts.name, opts.me ? '#ffd23f' : this.board.trail);
      this.tag.position.y = 3.0; this.group.add(this.tag);
    }
    // 빛 트레일
    this.trailPts = [];
    const n = TRAIL_N;
    this.trailPos = new Float32Array(n * 2 * 3);
    this.trailCol = new Float32Array(n * 2 * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.trailCol, 4).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    this.trail = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    this.trail.frustumCulled = false; this.trail.renderOrder = 5;
    scene.add(this.trail);
    this.trailColor = new THREE.Color(this.board.trail);

    this.pitch = 0; this.roll = 0; this.lean = 0; this.tum = 0; this.crouch = 0.3; this.landKick = 0;
    this.lastPsi = 0; this.lastY = null; this.lastGround = true; this.vy = 0; this.t = Math.random() * 10;
    this.lastX = 0; this.lastP = 0; this.trailActive = false;
  }

  setVisible(v) { this.group.visibility = v; this.group.visible = v; this.trail.visible = v; }

  // s: {x,y,p,psi,v,spin,flip,grab,grounded,crash,boosting}
  update(s, dt, course, camPos) {
    this.t += dt;
    const g = this.group;
    g.position.set(s.x, s.y + 0.02, -s.p);

    // 수직 속도 추정
    if (this.lastY == null) this.lastY = s.y;
    const vy = dt > 0 ? (s.y - this.lastY) / dt : 0;
    this.vy = lerp(this.vy, vy, Math.min(1, dt * 14));
    this.lastY = s.y;

    const k = Math.min(1, dt * (s.grounded ? 16 : 6));
    let pitchT = 0, rollT = 0;
    if (s.grounded) {
      const sn = Math.sin(s.psi), cs = Math.cos(s.psi);
      const h1 = course.height(s.x + sn * 0.9, s.p + cs * 0.9), h0 = course.height(s.x - sn * 0.9, s.p - cs * 0.9);
      pitchT = Math.atan2(h1 - h0, 1.8);
      const hr = course.height(s.x + cs * 0.6, s.p - sn * 0.6), hl = course.height(s.x - cs * 0.6, s.p + sn * 0.6);
      rollT = Math.atan2(hr - hl, 1.2);
    } else {
      const hs = Math.max(4, s.v);
      pitchT = Math.atan2(this.vy, hs) * 0.9;
    }
    this.pitch += (pitchT - this.pitch) * k;
    this.roll += (rollT - this.roll) * k;

    // 회전 입력에 따른 기울기
    let dpsi = dt > 0 ? (s.psi - this.lastPsi) / dt : 0;
    this.lastPsi = s.psi;
    const leanT = clamp(-dpsi * 0.1 - s.psi * 0.45, -0.7, 0.7) * (s.grounded ? 1 : 0.4);
    this.lean += (leanT - this.lean) * Math.min(1, dt * 9);

    g.rotation.set(this.pitch - s.flip, -s.psi - s.spin, this.roll * 0.8, 'YXZ');
    this.inner.rotation.z = this.lean;

    // 착지 순간 웅크림
    if (s.grounded && !this.lastGround) this.landKick = 1;
    this.lastGround = s.grounded;
    this.landKick = Math.max(0, this.landKick - dt * 3.2);
    const speedK = clamp(s.v / 42, 0, 1);
    let crouchT = 0.25 + speedK * 0.45 + this.landKick * 0.55;
    if (!s.grounded) crouchT = s.grab ? 1.0 : 0.35;
    this.crouch += (crouchT - this.crouch) * Math.min(1, dt * 12);
    const cr = this.crouch;

    // 포즈
    const r = this.rig;
    r.hips.position.y = 0.68 - cr * 0.2;
    r.hips.rotation.x = -cr * 0.35;
    r.legs.children.forEach((l) => { l.scale.y = 1 - cr * 0.24; });
    r.head.rotation.x = cr * 0.25;
    const sway = Math.sin(this.t * 6) * 0.06 * speedK;
    const armSpread = s.grounded ? 0.35 + Math.abs(this.lean) * 0.6 : (s.grab ? 0.1 : 1.0);
    r.arms[0].rotation.z = -armSpread - sway; r.arms[1].rotation.z = armSpread + sway;
    r.arms[0].rotation.x = r.arms[1].rotation.x = s.grab && !s.grounded ? -0.9 : -0.25 - cr * 0.5;
    r.tail.rotation.x = 0.35 + Math.sin(this.t * 14) * 0.25 * speedK + speedK * 0.5;

    // 넘어짐
    if (s.crash) { this.tum += dt * 11; }
    else if (this.tum !== 0) {
      const target = Math.round(this.tum / TAU) * TAU;
      this.tum += (target - this.tum) * Math.min(1, dt * 10);
      if (Math.abs(target - this.tum) < 0.02) this.tum = 0;
    }
    this.tumble.rotation.x = -this.tum;
    this.tumble.position.y = 0.6 + (s.crash ? Math.abs(Math.sin(this.tum * 0.5)) * 0.35 : 0);

    // 이름표 (가까울 때만)
    if (this.tag && camPos) {
      const d = Math.hypot(camPos.x - s.x, camPos.z + s.p);
      this.tag.visible = d < 70 && d > 2.5;
      this.tag.material.opacity = clamp(1.2 - d / 70, 0.25, 1);
      const w = clamp(d * 0.12, 1.7, 5);
      this.tag.scale.set(w, w * 0.21, 1);
    }

    this.updateTrail(s, dt);
  }

  updateTrail(s, dt) {
    const g = this.group;
    const pts = this.trailPts;
    const speed = s.v;
    const active = speed > 8 && !s.crash;
    if (!active) {
      // 끊기면 리본이 이어지지 않도록 빠르게 지운다
      for (const p of pts) p.age += dt * 5;
    } else {
      const px = s.x - Math.sin(s.psi) * 0.9, pz = -(s.p - Math.cos(s.psi) * 0.9);
      const last = pts[0];
      if (last && Math.hypot(last.x - px, last.z - pz) > 5) pts.length = 0;   // 순간이동/랙 스파이크
      if (!pts[0] || Math.hypot(pts[0].x - px, pts[0].z - pz) > 0.35) {
        pts.unshift({ x: px, y: s.y + 0.12, z: pz, sx: Math.cos(s.psi), sz: Math.sin(s.psi), age: 0, w: s.boosting ? 0.4 : 0.2 });
        if (pts.length > TRAIL_N) pts.pop();
      }
    }
    for (const p of pts) p.age += dt;
    // 오래된 점 제거
    while (pts.length && pts[pts.length - 1].age > 2.2) pts.pop();
    const c = this.trailColor;
    const n = TRAIL_N;
    for (let i = 0; i < n; i++) {
      const p = pts[Math.min(i, pts.length - 1)];
      const o = i * 2;
      if (!p) { for (let j = 0; j < 6; j++) this.trailPos[o * 3 + j] = 0; for (let j = 0; j < 8; j++) this.trailCol[o * 4 + j] = 0; continue; }
      const a = clamp(1 - p.age / 2.2, 0, 1) * (i < pts.length ? 1 : 0);
      const wd = p.w * (0.4 + a * 0.6);
      // 월드 좌표의 좌우 벡터 = (cosψ, sinψ)  (z = -p 이므로 부호가 반전됨)
      this.trailPos[o * 3] = p.x - p.sx * wd; this.trailPos[o * 3 + 1] = p.y; this.trailPos[o * 3 + 2] = p.z - p.sz * wd;
      this.trailPos[o * 3 + 3] = p.x + p.sx * wd; this.trailPos[o * 3 + 4] = p.y; this.trailPos[o * 3 + 5] = p.z + p.sz * wd;
      if (this.board.fx === 'rainbow') c.setHSL((this.t * 0.4 + i * 0.03) % 1, 0.95, 0.62);
      const al = a * a * (s.boosting ? 0.7 : 0.32);
      for (let j = 0; j < 2; j++) { const q = (o + j) * 4; this.trailCol[q] = c.r; this.trailCol[q + 1] = c.g; this.trailCol[q + 2] = c.b; this.trailCol[q + 3] = al; }
    }
    this.trail.geometry.attributes.position.needsUpdate = true;
    this.trail.geometry.attributes.color.needsUpdate = true;
  }

  resetTrail() { this.trailPts.length = 0; this.lastY = null; this.tum = 0; }

  dispose() {
    this.scene.remove(this.group, this.trail);
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o !== this.tag) { (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); } });
    if (this.tag) { this.tag.material.map.dispose(); this.tag.material.dispose(); }
    this.trail.geometry.dispose(); this.trail.material.dispose();
  }
}

// ---------------------------------------------------------------- 아바타(UI용 2D 초상화)
const avCache = new Map();
export function avatarURL(charId, size = 96) {
  const key = charId + size;
  if (avCache.has(key)) return avCache.get(key);
  const c = charById(charId);
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const g = cv.getContext('2d');
  const S = size / 96;
  g.scale(S, S);
  const bg = g.createLinearGradient(0, 0, 0, 96);
  bg.addColorStop(0, '#cfe6ff'); bg.addColorStop(1, '#eaf3ff');
  g.fillStyle = bg; g.beginPath(); g.arc(48, 48, 48, 0, TAU); g.fill();
  g.save(); g.beginPath(); g.arc(48, 48, 47, 0, TAU); g.clip();
  g.fillStyle = c.jacket; g.beginPath(); g.roundRect(14, 70, 68, 40, 18); g.fill();
  g.fillStyle = c.scarf; g.beginPath(); g.roundRect(30, 62, 36, 14, 7); g.fill();
  g.fillStyle = c.skin; g.beginPath(); g.arc(48, 46, 22, 0, TAU); g.fill();
  const hatDraw = {
    beanie: () => { g.fillStyle = c.hatColor; g.beginPath(); g.arc(48, 40, 24, Math.PI, 0); g.fill(); g.fillRect(24, 36, 48, 8); g.fillStyle = '#fff'; g.beginPath(); g.arc(48, 14, 6, 0, TAU); g.fill(); },
    bear: () => { g.fillStyle = c.hatColor; g.beginPath(); g.arc(48, 38, 24, Math.PI, 0); g.fill(); g.beginPath(); g.arc(28, 20, 8, 0, TAU); g.arc(68, 20, 8, 0, TAU); g.fill(); },
    fox: () => { g.fillStyle = c.hatColor; g.beginPath(); g.arc(48, 38, 24, Math.PI, 0); g.fill(); [[28, 12], [68, 12]].forEach(([x, y]) => { g.beginPath(); g.moveTo(x - 9, y + 14); g.lineTo(x, y - 6); g.lineTo(x + 9, y + 14); g.fill(); }); },
    bunny: () => { g.fillStyle = c.hatColor; g.beginPath(); g.arc(48, 38, 24, Math.PI, 0); g.fill(); g.beginPath(); g.ellipse(36, 12, 6, 17, -0.1, 0, TAU); g.ellipse(60, 12, 6, 17, 0.1, 0, TAU); g.fill(); g.fillStyle = '#ffb3d1'; g.beginPath(); g.ellipse(36, 12, 2.6, 11, -0.1, 0, TAU); g.ellipse(60, 12, 2.6, 11, 0.1, 0, TAU); g.fill(); },
    penguin: () => { g.fillStyle = c.hatColor; g.beginPath(); g.arc(48, 40, 24, Math.PI, 0); g.fill(); g.fillStyle = '#ffa31a'; g.beginPath(); g.moveTo(42, 52); g.lineTo(54, 52); g.lineTo(48, 60); g.fill(); },
    astro: () => { g.strokeStyle = 'rgba(155,231,255,.9)'; g.lineWidth = 5; g.beginPath(); g.arc(48, 46, 27, 0, TAU); g.stroke(); g.fillStyle = 'rgba(155,231,255,.25)'; g.fill(); },
    ninja: () => { g.fillStyle = c.hatColor; g.beginPath(); g.arc(48, 40, 24, Math.PI, 0); g.fill(); g.fillRect(24, 54, 48, 18); g.fillStyle = c.scarf; g.fillRect(24, 34, 48, 6); },
    robot: () => { g.fillStyle = '#9aa7bd'; g.beginPath(); g.roundRect(24, 24, 48, 44, 8); g.fill(); g.fillStyle = c.hatColor; g.beginPath(); g.arc(60, 16, 4, 0, TAU); g.fill(); g.fillRect(58.5, 16, 2.5, 10); },
    dragon: () => { g.fillStyle = c.hatColor; g.beginPath(); g.arc(48, 40, 24, Math.PI, 0); g.fill(); g.fillStyle = '#f4e3c3'; [[30, 14, -1], [66, 14, 1]].forEach(([x, y, sd]) => { g.beginPath(); g.moveTo(x - 6, y + 16); g.lineTo(x + sd * 6, y - 6); g.lineTo(x + 6, y + 16); g.fill(); }); },
    crown: () => { g.fillStyle = '#7b1fa2'; g.beginPath(); g.arc(48, 40, 24, Math.PI, 0); g.fill(); g.fillStyle = '#ffd23f'; g.beginPath(); g.moveTo(26, 30); g.lineTo(26, 10); g.lineTo(38, 22); g.lineTo(48, 6); g.lineTo(58, 22); g.lineTo(70, 10); g.lineTo(70, 30); g.closePath(); g.fill(); },
    visor: () => { g.fillStyle = '#2a1052'; g.beginPath(); g.arc(48, 40, 24, Math.PI, 0); g.fill(); g.fillStyle = c.hatColor; g.fillRect(26, 34, 44, 6); },
  };
  (hatDraw[c.hat] || hatDraw.beanie)();
  g.fillStyle = c.goggle; g.beginPath(); g.roundRect(28, 42, 40, 13, 6); g.fill();
  g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.roundRect(31, 44, 12, 4, 2); g.fill();
  g.restore();
  g.strokeStyle = 'rgba(30,50,90,.35)'; g.lineWidth = 2; g.beginPath(); g.arc(48, 48, 47, 0, TAU); g.stroke();
  const url = cv.toDataURL();
  avCache.set(key, url);
  return url;
}

export function boardSwatchURL(boardId) {
  const key = 'b' + boardId;
  if (avCache.has(key)) return avCache.get(key);
  const b = boardById(boardId);
  const src = boardTexture(b).image;
  const cv = document.createElement('canvas'); cv.width = 48; cv.height = 96;
  const g = cv.getContext('2d');
  g.beginPath(); g.roundRect(6, 2, 36, 92, 16); g.clip();
  g.drawImage(src, 0, 0, 48, 96);
  const url = cv.toDataURL();
  avCache.set(key, url);
  return url;
}
