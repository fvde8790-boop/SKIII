// 기기 성능 감지 + 실시간 해상도 자동 조절 + FPS 표시
export const TIER_NAMES = ['낮음', '보통', '높음'];
const coarse = matchMedia('(pointer: coarse)').matches;

// 0 = 낮음, 1 = 보통, 2 = 높음 (대략적인 추정치. 실제 프레임은 아래 PerfMonitor가 보정한다)
export function detectTier() {
  let t = coarse ? 1 : 2;
  const mem = navigator.deviceMemory, cores = navigator.hardwareConcurrency || 4;
  let gpu = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  } catch {}
  if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) t = 0;
  else if (/mali-(4|t[67])|adreno \(?(3|4)\d\d|powervr|videocore|sgx/i.test(gpu)) t = 0;
  else if (/intel/i.test(gpu) && !/arc|iris xe/i.test(gpu)) t = Math.min(t, 1);
  if (mem && mem <= 2) t = 0;
  else if (mem && mem <= 4) t = Math.min(t, 1);
  if (cores <= 2) t = 0;
  else if (coarse && cores <= 4 && !/iPhone|iPad|Mac/i.test(navigator.userAgent)) t = Math.min(t, 1);
  if (coarse && (/iPhone|iPad/i.test(navigator.userAgent) || (mem && mem >= 6 && cores >= 8))) t = Math.max(t, 2);
  return t;
}
export const resolveTier = (q, detected) => (q === 'low' ? 0 : q === 'medium' ? 1 : q === 'high' ? 2 : detected);

// 1초마다 평균 FPS를 재서 해상도 배율(0.5~1)을 조절한다.
export class PerfMonitor {
  constructor({ onScale, onSlow }) {
    this.onScale = onScale; this.onSlow = onSlow;
    this.scale = 1; this.min = 0.5;
    this.frames = 0; this.acc = 0; this.fps = 60; this.ms = 16;
    this.good = 0; this.bad = 0; this.warm = 2;       // 시작 직후/화면 전환 직후는 건너뜀
    this.adaptive = true; this.slowFired = false;
    this.el = document.getElementById('fps');
    this.show = true;
  }
  reset(warm = 2) { this.warm = warm; this.frames = 0; this.acc = 0; this.good = 0; this.bad = 0; }
  setShow(v) { this.show = v; this.el.classList.toggle('hidden', !v); }
  tick(rawDt) {
    if (rawDt > 0.35) { this.reset(1.5); return; }          // 탭 전환/로딩 끊김은 무시
    this.frames++; this.acc += rawDt;
    if (this.acc < 1) return;
    this.fps = this.frames / this.acc; this.ms = (this.acc / this.frames) * 1000;
    this.frames = 0; this.acc = 0;
    if (this.show) {
      const f = Math.round(this.fps);
      this.el.textContent = `${f} FPS · ${Math.round(this.ms)}ms · ${Math.round(this.scale * 100)}%`;
      this.el.dataset.lv = f >= 55 ? 'ok' : f >= 40 ? 'mid' : 'bad';
    }
    if (this.warm > 0) { this.warm--; return; }
    if (!this.adaptive) return;
    if (this.fps < 46) {
      this.good = 0; this.bad++;
      if (this.scale > this.min + 0.01) { this.scale = Math.max(this.min, +(this.scale - (this.fps < 30 ? 0.15 : 0.08)).toFixed(2)); this.onScale(this.scale); this.bad = 0; this.warm = 1; }
      else if (this.fps < 30 && this.bad >= 4 && !this.slowFired) { this.slowFired = true; this.onSlow(); }
    } else if (this.fps >= 57) {
      this.bad = 0; this.good++;
      if (this.good >= 6 && this.scale < 1) { this.scale = Math.min(1, +(this.scale + 0.05).toFixed(2)); this.onScale(this.scale); this.good = 0; this.warm = 1; }
    } else { this.good = 0; this.bad = 0; }
  }
}
