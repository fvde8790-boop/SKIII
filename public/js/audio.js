// WebAudio 합성 사운드 (외부 파일 없음): 바람/활강 소리, 효과음, 맵별 분위기 음악
const MOODS = {
  alps:     { bpm: 104, root: 57, scale: [0, 2, 4, 7, 9], prog: [0, 3, 4, 2], wave: 'triangle', swing: 0 },
  sakura:   { bpm: 92,  root: 62, scale: [0, 1, 5, 7, 8], prog: [0, 2, 3, 1], wave: 'sine',     swing: 0 },
  aurora:   { bpm: 78,  root: 55, scale: [0, 2, 3, 7, 10], prog: [0, 3, 2, 4], wave: 'sine',    swing: 0 },
  sunset:   { bpm: 112, root: 52, scale: [0, 3, 5, 7, 10], prog: [0, 4, 3, 4], wave: 'sawtooth', swing: 0.12 },
  blizzard: { bpm: 126, root: 50, scale: [0, 2, 3, 5, 7, 8, 10], prog: [0, 5, 3, 4], wave: 'square', swing: 0 },
  menu:     { bpm: 90,  root: 60, scale: [0, 2, 4, 7, 9], prog: [0, 4, 3, 4], wave: 'sine', swing: 0 },
};

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    try { this.muted = localStorage.getItem('skiii.muted') === '1'; } catch {}
    this.musicOn = true;
    this.mood = null; this.step = 0; this.timer = null; this.nextT = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const c = this.ctx;
      this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.8; this.master.connect(c.destination);
      this.sfx = c.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.master);
      this.music = c.createGain(); this.music.gain.value = 0.22; this.music.connect(this.master);
      // 노이즈 버퍼
      const len = c.sampleRate * 2;
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.initWind();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    try { localStorage.setItem('skiii.muted', m ? '1' : '0'); } catch {}
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  noise() { const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; return s; }

  initWind() {
    const c = this.ctx;
    this.windSrc = this.noise();
    this.windF = c.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.frequency.value = 500; this.windF.Q.value = 0.6;
    this.windG = c.createGain(); this.windG.gain.value = 0;
    this.windSrc.connect(this.windF).connect(this.windG).connect(this.sfx);
    this.windSrc.start();
    this.carveSrc = this.noise();
    this.carveF = c.createBiquadFilter(); this.carveF.type = 'highpass'; this.carveF.frequency.value = 2400;
    this.carveG = c.createGain(); this.carveG.gain.value = 0;
    this.carveSrc.connect(this.carveF).connect(this.carveG).connect(this.sfx);
    this.carveSrc.start();
  }

  // speed 0..1, grounded, carving 0..1
  setRide(speed, grounded, carve) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.windG.gain.setTargetAtTime(speed * speed * 0.3, t, 0.1);
    this.windF.frequency.setTargetAtTime(280 + speed * 1700, t, 0.1);
    this.carveG.gain.setTargetAtTime(grounded ? speed * (0.05 + carve * 0.12) : 0, t, 0.06);
  }
  silenceRide() { if (this.ctx) { this.windG.gain.value = 0; this.carveG.gain.value = 0; } }

  tone(freq, dur, type = 'sine', vol = 0.3, when = 0, slideTo = null, dest = null) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + when;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest || this.sfx);
    o.start(t); o.stop(t + dur + 0.05);
  }
  burst(dur, freq, q, vol, when = 0, type = 'bandpass') {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + when;
    const s = this.noise(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.sfx);
    s.start(t); s.stop(t + dur + 0.05);
  }

  click() { this.tone(660, 0.07, 'triangle', 0.18); }
  hover() { this.tone(880, 0.04, 'sine', 0.06); }
  beep(final) { this.tone(final ? 1046 : 523, final ? 0.5 : 0.18, 'square', 0.2); }
  pop() { this.tone(300, 0.12, 'sine', 0.22, 0, 600); this.burst(0.1, 1800, 1, 0.08); }
  air() { this.burst(0.35, 900, 0.5, 0.1); }
  land(hard) { this.burst(hard ? 0.3 : 0.16, 200, 0.7, hard ? 0.5 : 0.25); this.tone(90, 0.15, 'sine', hard ? 0.35 : 0.18, 0, 50); }
  pad() { this.tone(400, 0.35, 'sawtooth', 0.12, 0, 1400); this.tone(800, 0.35, 'triangle', 0.12, 0.04, 2400); }
  trick(level, perfect) {
    const base = [523, 659, 784, 1046, 1318];
    const n = Math.min(5, 2 + level);
    for (let i = 0; i < n; i++) this.tone(base[i], 0.18, 'triangle', 0.18, i * 0.055);
    if (perfect) this.tone(1568, 0.4, 'sine', 0.16, n * 0.055);
  }
  crash() { this.burst(0.5, 160, 0.5, 0.7); this.tone(120, 0.4, 'sawtooth', 0.25, 0, 40); }
  stumble() { this.burst(0.25, 300, 0.8, 0.4); this.tone(200, 0.2, 'square', 0.14, 0, 90); }
  smash() { this.burst(0.2, 2400, 0.8, 0.3); }
  finish() { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.22, i * 0.11)); }
  boost() { this.tone(200, 0.5, 'sawtooth', 0.1, 0, 800); }
  ready() { this.tone(784, 0.12, 'triangle', 0.2); this.tone(1175, 0.2, 'triangle', 0.2, 0.08); }
  join() { this.tone(587, 0.1, 'sine', 0.2); this.tone(880, 0.14, 'sine', 0.2, 0.08); }

  // ---- 음악 ----
  startMusic(moodId) {
    if (!this.ctx) return;
    const m = MOODS[moodId] || MOODS.menu;
    if (this.mood === m && this.timer) return;
    this.stopMusic();
    this.mood = m; this.step = 0; this.nextT = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 120);
  }
  stopMusic() { if (this.timer) clearInterval(this.timer); this.timer = null; this.mood = null; }

  schedule() {
    if (!this.ctx || !this.mood || !this.musicOn) { if (this.ctx) this.nextT = Math.max(this.nextT, this.ctx.currentTime); return; }
    const m = this.mood, c = this.ctx;
    const beat = 60 / m.bpm / 2; // 8분음표
    while (this.nextT < c.currentTime + 0.4) {
      const s = this.step++;
      const bar = Math.floor(s / 16) % m.prog.length;
      const deg = m.prog[bar];
      const root = m.root + m.scale[deg % m.scale.length];
      const t = this.nextT + (s % 2 ? beat * m.swing : 0);
      // 패드 (마디 시작)
      if (s % 16 === 0) {
        [0, 7, 12 + (m.scale[(deg + 2) % m.scale.length] - m.scale[deg % m.scale.length] + 12) % 12].forEach((iv) => this.note(root - 12 + iv, beat * 15, 'sine', 0.11, t, 0.4));
      }
      // 베이스
      if (s % 4 === 0) this.note(root - 24, beat * 3.2, m.wave === 'square' ? 'square' : 'triangle', 0.16, t, 0.01);
      // 아르페지오
      const pat = [0, 2, 4, 2, 5, 4, 2, 1];
      if (s % 2 === 0 || m.bpm > 100) {
        const idx = (pat[s % 8] + deg) % m.scale.length;
        const oct = ((s >> 3) % 2) * 12;
        if ((s * 7 + bar * 3) % 5 !== 0) this.note(m.root + 12 + m.scale[idx] + oct, beat * 1.6, m.wave, 0.07, t, 0.005);
      }
      this.nextT += beat;
    }
  }
  note(midi, dur, type, vol, t, attack) {
    const c = this.ctx;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = mtof(midi);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.max(0.005, attack));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.music);
    o.start(t); o.stop(t + dur + 0.05);
  }
}
