// 하늘 돔 셰이더: 그라데이션 + 태양/노을 글로우 + 흐르는 구름 + 별 + 오로라
import * as THREE from 'three';

const vert = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * p;
  gl_Position.z = gl_Position.w * 0.99999;
}`;

const frag = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform vec3 uZenith, uMid, uHorizon, uGround;
uniform vec3 uSunDir, uSunColor;
uniform float uSunRadius, uSunGlow;
uniform float uCloud, uTime, uCloudSpeed, uStars, uAurora;
uniform vec3 uCloudColor, uCloudShade, uAurA, uAurB;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.3; a *= 0.5; }
  return v;
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;

  // --- 기본 그라데이션 ---
  vec3 col;
  if (h >= 0.0) {
    float a = pow(smoothstep(0.0, 0.42, h), 0.62);
    float b = smoothstep(0.22, 0.95, h);
    col = mix(uHorizon, uMid, a);
    col = mix(col, uZenith, b);
  } else {
    col = mix(uHorizon, uGround, smoothstep(0.0, -0.25, h));
  }

  float sd = max(dot(d, normalize(uSunDir)), 0.0);

  // --- 별 ---
  if (uStars > 0.01 && h > 0.0) {
    vec3 sp = d * 220.0;
    vec3 cell = floor(sp);
    float r = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    vec3 fp = fract(sp) - 0.5;
    float star = smoothstep(0.985, 1.0, r) * smoothstep(0.35, 0.0, length(fp));
    float tw = 0.65 + 0.35 * sin(uTime * 2.0 + r * 60.0);
    col += vec3(0.9, 0.95, 1.0) * star * tw * uStars * smoothstep(0.02, 0.35, h);
    // 은하수 띠
    float band = exp(-pow((d.x * 0.5 + d.y * 0.8 - d.z * 0.3) * 3.2, 2.0));
    col += vec3(0.25, 0.3, 0.5) * band * fbm(d.xz * 6.0 + d.y * 4.0) * 0.35 * uStars * smoothstep(0.0, 0.4, h);
  }

  // --- 오로라 ---
  if (uAurora > 0.01 && h > 0.04) {
    // 방위각 기준 커튼: 세로로 늘어진 빛줄기가 되도록 (고도 기준이면 수평 띠가 됨)
    float az = atan(d.x, -d.z);
    float t = uTime * 0.05;
    float wave = fbm(vec2(az * 2.4 + t, h * 2.2 + t * 0.6));
    float curtain = smoothstep(0.36, 0.82, fbm(vec2(az * 4.2 + wave * 2.6 - t * 1.6, h * 1.1 + wave)));
    float ray = 0.5 + 0.5 * noise(vec2(az * 70.0, t * 6.0));
    float fall = smoothstep(0.03, 0.16, h) * smoothstep(0.9, 0.3, h);
    vec3 ac = mix(uAurA, uAurB, smoothstep(0.1, 0.75, h + wave * 0.35));
    col += ac * curtain * ray * fall * 0.95 * uAurora;
  }

  // --- 태양 / 글로우 ---
  float disk = smoothstep(cos(uSunRadius * 1.15), cos(uSunRadius * 0.85), sd);
  float glow = pow(sd, 7.0) * 0.5 + pow(sd, 48.0) * 0.55 + pow(sd, 400.0) * 0.8;
  float horizonBand = exp(-abs(h) * 7.0) * pow(sd, 2.0) * 0.55;
  vec3 sunCol = uSunColor;
  if (uSunRadius > 0.001) col += sunCol * (glow * uSunGlow + horizonBand * uSunGlow) + sunCol * disk * 2.2;
  else col += sunCol * (pow(sd, 6.0) * 0.12 * uSunGlow);

  // --- 구름 ---
  if (uCloud > 0.01 && h > -0.02) {
    vec2 uv = d.xz / (h + 0.17);
    vec2 w = uv * 0.42 + vec2(uTime * uCloudSpeed, uTime * uCloudSpeed * 0.35);
    float n = fbm(w);
    float n2 = fbm(w * 2.3 + 8.0);
    float cov = smoothstep(1.0 - uCloud * 0.85, 1.0 - uCloud * 0.85 + 0.28, n * 0.75 + n2 * 0.35);
    float thin = smoothstep(0.3, 0.7, fbm(w * 0.6 + 40.0)) * 0.25 * uCloud;
    // 태양쪽 가장자리 밝게(실버 라이닝) + 아랫면 어둡게
    float lit = clamp(fbm(w + normalize(uSunDir).xz * 0.18) - n + 0.5, 0.0, 1.0);
    vec3 cc = mix(uCloudShade, uCloudColor, lit);
    cc += uSunColor * pow(sd, 6.0) * 0.35 * (1.0 - cov * 0.4);
    float fade = smoothstep(-0.02, 0.16, h);
    col = mix(col, cc, clamp(cov + thin, 0.0, 1.0) * fade);
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Sky {
  constructor() {
    const U = THREE.UniformsLib;
    this.uniforms = {
      uZenith: { value: new THREE.Color() }, uMid: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() }, uGround: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 0.2, -1) }, uSunColor: { value: new THREE.Color() },
      uSunRadius: { value: 0.04 }, uSunGlow: { value: 1 },
      uCloud: { value: 0.5 }, uCloudColor: { value: new THREE.Color() }, uCloudShade: { value: new THREE.Color() },
      uCloudSpeed: { value: 0.004 }, uStars: { value: 0 }, uAurora: { value: 0 },
      uAurA: { value: new THREE.Color() }, uAurB: { value: new THREE.Color() },
      uTime: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: vert, fragmentShader: frag,
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.sunDir = new THREE.Vector3();
  }

  apply(s) {
    const u = this.uniforms;
    u.uZenith.value.set(s.zenith); u.uMid.value.set(s.mid);
    u.uHorizon.value.set(s.horizon); u.uGround.value.set(s.ground);
    this.sunDir.set(...s.sunDir).normalize();
    u.uSunDir.value.copy(this.sunDir);
    u.uSunColor.value.set(s.sunColor);
    u.uSunRadius.value = s.sunRadius; u.uSunGlow.value = s.sunGlow;
    u.uCloud.value = s.cloud; u.uCloudColor.value.set(s.cloudColor); u.uCloudShade.value.set(s.cloudShade);
    u.uCloudSpeed.value = s.cloudSpeed;
    u.uStars.value = s.stars; u.uAurora.value = s.aurora;
    u.uAurA.value.set(s.aurA || '#31ff9a'); u.uAurB.value.set(s.aurB || '#b45cff');
  }

  update(camera, t) {
    this.uniforms.uTime.value = t;
    this.mesh.position.copy(camera.position);
    this.mesh.scale.setScalar(camera.far * 0.9);
  }
}
