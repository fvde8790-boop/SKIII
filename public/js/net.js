// WebSocket 클라이언트 (간단한 이벤트 에미터)
export class Net {
  constructor() { this.ws = null; this.h = {}; this.open = false; }

  on(type, fn) { (this.h[type] ||= new Set()).add(fn); return () => this.h[type].delete(fn); }
  emit(type, data) { this.h[type]?.forEach((fn) => fn(data)); this.h['*']?.forEach((fn) => fn(type, data)); }

  connect() {
    if (this.ws && this.ws.readyState <= 1) return this.ready;
    this.ready = new Promise((resolve, reject) => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${location.host}/ws`);
      this.ws = ws;
      const timer = setTimeout(() => { reject(new Error('timeout')); try { ws.close(); } catch {} }, 12000);
      ws.onopen = () => { clearTimeout(timer); this.open = true; resolve(); };
      ws.onerror = () => { clearTimeout(timer); reject(new Error('연결 실패')); };
      ws.onclose = () => { this.open = false; this.emit('close'); };
      ws.onmessage = (e) => {
        let m; try { m = JSON.parse(e.data); } catch { return; }
        this.emit(m.t, m);
      };
    });
    return this.ready;
  }

  send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  close() { try { this.ws?.close(); } catch {} this.ws = null; this.open = false; }
}
