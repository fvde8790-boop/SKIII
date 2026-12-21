// 파티클: 눈보라 스프레이/충돌/트릭 반짝임(풀링) + 카메라 주변 날씨(눈/꽃잎)
import * as THREE from 'three';

const pvert = /* glsl */`
attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
varying float vA; varying vec3 vC;
uniform float uScale;
void main() {
  vA = aAlpha; vC = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aSize * uScale / max(0.1, -mv.z), 1.0, 70.0);
  gl_Position = projectionMatrix * mv;
}`;
const pfrag = /* glsl */`
varying float vA; varying vec3 vC;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float a = smoothstep(0.5, 0.15, d) * vA;
  gl_FragColor = vec4(vC, a);
  #include <colorspace_fragment>
}`;

export class FX {
  constructor(scene, max = 1400) {
    this.max = max; this.n = 0; this.head = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.ttl = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.col = new Float32Array(max * 3);
    this.aSize = new Float32Array(max);
    this.aAlpha = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.aSize, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.aAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: pvert, fragmentShader: pfrag, transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 600 } }, fog: false,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    scene.add(this.points);
    this._c = new THREE.Color();
  }

  setViewport(h) { this.mat.uniforms.uScale.value = h * 0.9; }

  emit(x, y, z, vx, vy, vz, size, ttl, color, grav = 6) {
    const i = this.head; this.head = (this.head + 1) % this.max;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.life[i] = ttl; this.ttl[i] = ttl; this.size0[i] = size; this.grav[i] = grav;
    this._c.set(color);
    this.col[i3] = this._c.r; this.col[i3 + 1] = this._c.g; this.col[i3 + 2] = this._c.b;
  }

  // 스키 뒤로 날리는 눈
  spray(x, y, z, bx, bz, speed, color = '#ffffff', n = 2) {
    for (let k = 0; k < n; k++) {
      const s = 0.6 + Math.random() * 1.4;
      this.emit(x + (Math.random() - 0.5) * 0.5, y + 0.1, z + (Math.random() - 0.5) * 0.5,
        bx * s * 0.25 + (Math.random() - 0.5) * 2.2, 1.2 + Math.random() * 2.2 + speed * 0.03, bz * s * 0.25 + (Math.random() - 0.5) * 2.2,
        0.5 + Math.random() * 0.6, 0.45 + Math.random() * 0.4, color, 5);
    }
  }

  burst(x, y, z, color, n = 24, speed = 6, size = 0.5, ttl = 0.9, grav = 8) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, b = Math.random() * 2 - 0.4;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.emit(x, y, z, Math.cos(a) * s, b * s, Math.sin(a) * s, size * (0.6 + Math.random() * 0.8), ttl * (0.6 + Math.random() * 0.6), color, grav);
    }
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.aAlpha[i] = 0; this.aSize[i] = 0; continue; }
      this.life[i] -= dt;
      const i3 = i * 3;
      this.vel[i3 + 1] -= this.grav[i] * dt;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const k = Math.max(0, this.life[i] / this.ttl[i]);
      this.aAlpha[i] = Math.min(1, k * 1.6) * 0.9;
      this.aSize[i] = this.size0[i] * (0.5 + (1 - k) * 1.2);
    }
    const g = this.geo.attributes;
    g.position.needsUpdate = g.aSize.needsUpdate = g.aAlpha.needsUpdate = g.aColor.needsUpdate = true;
  }

  dispose(scene) { scene.remove(this.points); this.geo.dispose(); this.mat.dispose(); }
}

// ---- 카메라 주변 날씨 (GPU에서 순환) ----
const wvert = /* glsl */`
attribute vec4 aSeed;
uniform float uTime, uSize, uScale, uSpeed, uWind, uPetal;
uniform vec3 uCam; uniform vec3 uBox;
varying float vA;
void main() {
  vec3 base = aSeed.xyz * uBox;
  float fall = uTime * uSpeed * (0.7 + aSeed.w * 0.6);
  vec3 p = base;
  p.y -= fall;
  p.x += uTime * uWind * (0.6 + aSeed.w * 0.8) + sin(uTime * (0.8 + aSeed.w) + aSeed.x * 40.0) * (0.4 + uPetal * 1.6);
  p.z += uTime * uWind * 0.25 + cos(uTime * (0.7 + aSeed.w) + aSeed.y * 40.0) * (0.3 + uPetal * 1.2);
  p = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float d = -mv.z;
  vA = smoothstep(uBox.x * 0.5, uBox.x * 0.25, d) * smoothstep(0.5, 2.5, d);
  gl_PointSize = clamp(uSize * (0.6 + aSeed.w * 0.8) * uScale / max(0.1, d), 1.0, 20.0);
  gl_Position = projectionMatrix * mv;
}`;
const wfrag = /* glsl */`
uniform vec3 uColor; uniform float uPetal;
varying float vA;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a;
  if (uPetal > 0.5) { c = vec2(c.x * 1.4, c.y * 0.8); a = smoothstep(0.5, 0.25, length(c)); }
  else a = smoothstep(0.5, 0.1, d);
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a * vA * 0.9);
  #include <colorspace_fragment>
}`;

export class Weather {
  constructor(scene, cfg, quality = 1) {
    const count = Math.floor(cfg.count * (quality < 1 ? 0.45 : quality < 2 ? 0.75 : 1));
    const seeds = new Float32Array(count * 4);
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count * 4; i++) seeds[i] = Math.random();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: wvert, fragmentShader: wfrag, transparent: true, depthWrite: false, fog: false,
      uniforms: {
        uTime: { value: 0 }, uSize: { value: cfg.size }, uScale: { value: 600 }, uSpeed: { value: cfg.speed },
        uWind: { value: cfg.wind }, uPetal: { value: cfg.type === 'petal' ? 1 : 0 },
        uCam: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(70, 40, 70) },
        uColor: { value: new THREE.Color(cfg.color) },
      },
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 9;
    scene.add(this.points);
    this.scene = scene;
  }
  setViewport(h) { this.mat.uniforms.uScale.value = h * 0.9; }
  update(t, cam) { this.mat.uniforms.uTime.value = t; this.mat.uniforms.uCam.value.copy(cam.position); }
  dispose() { this.scene.remove(this.points); this.points.geometry.dispose(); this.mat.dispose(); }
}
