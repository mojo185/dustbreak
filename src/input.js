// Toetsenbord, gamepad en aanraking.
export class Input {
  constructor() {
    this.k = {}; this.t = {}; this.pressed = new Set(); this.touch = false; this.last = 'keys';
    addEventListener('keydown', (e) => { if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && e.target.type !== 'range') e.preventDefault(); if (!e.repeat) this.pressed.add(e.code); this.k[e.code] = true; this.last = 'keys'; });
    addEventListener('keyup', (e) => (this.k[e.code] = false)); addEventListener('blur', () => { this.k = {}; this.t = {}; });
    // Aanraking: elke vinger wordt gekoppeld aan de knop onder die vinger, zodat schuiven van links naar rechts werkt.
    const zone = document.getElementById('touch'), btn = [...zone.querySelectorAll('[data-k]')]; const read = (e) => { if (e.cancelable) e.preventDefault(); this.touch = true; this.last = 'touch'; const on = {}; for (const f of e.touches) { let best = null, bd = 1e9; for (const b of btn) { const r = b.getBoundingClientRect(), dx = Math.max(r.left - f.clientX, 0, f.clientX - r.right), dy = Math.max(r.top - f.clientY, 0, f.clientY - r.bottom), d = Math.hypot(dx, dy); if (d < bd) { bd = d; best = b; } } if (best && bd < 34) on[best.dataset.k] = true; } this.t = on; for (const b of btn) b.classList.toggle('on', !!on[b.dataset.k]); };
    for (const n of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) zone.addEventListener(n, read, { passive: false });
  }
  // De browser laat een controller pas zien nadat er een knop op is ingedrukt
  get pad() { return (navigator.getGamepads ? [...navigator.getGamepads()].find((p) => p && p.connected && p.mapping === 'standard') : null) || null; }
  // Aan het begin van een race: met een controller geef je zelf gas, op een telefoon zonder controller gaat het gas vanzelf
  begin(phone) { if (this.pad) this.last = 'pad'; else if (phone) this.last = 'touch'; }
  hit(c) { const h = this.pressed.has(c); this.pressed.delete(c); return h; }
  read(o, dt) {
    const k = this.k, t = this.t; let s = (k.ArrowRight || k.KeyD ? 1 : 0) - (k.ArrowLeft || k.KeyA || k.KeyQ ? 1 : 0), g = k.ArrowUp || k.KeyW || k.KeyZ ? 1 : 0, b = k.ArrowDown || k.KeyS ? 1 : 0, h = !!k.Space, n = !!(k.ShiftLeft || k.ShiftRight), analog = false;
    const gp = this.pad; if (gp && (Math.abs(gp.axes[0]) > 0.3 || gp.buttons.some((x) => x.value > 0.3))) this.last = 'pad'; // wie de controller pakt, neemt het gas over; een tik op het scherm geeft het terug
    if (this.last === 'touch') { s += (t.right ? 1 : 0) - (t.left ? 1 : 0); b = t.brake ? 1 : b; g = b ? 0 : 1; n = n || !!t.boost; h = h || !!t.hand; }
    if (gp) { const x = gp.axes[0], v = (i) => (gp.buttons[i] ? gp.buttons[i].value : 0); if (Math.abs(x) > 0.12) { s = Math.sign(x) * ((Math.abs(x) - 0.12) / 0.88) ** 1.4; analog = true; } g = Math.max(g, v(7)); b = Math.max(b, v(6)); n = n || v(0) > 0.5; h = h || v(1) > 0.5 || v(5) > 0.5; if (v(9) > 0.5 && !this.st) this.pressed.add('Enter'); this.st = v(9) > 0.5; }
    // toetsen worden een vloeiende stuurbeweging
    if (analog) o.steer = s; else { const rate = s === 0 ? 7 : Math.sign(s) !== Math.sign(o.steer) ? 9 : 3.4; o.steer += Math.max(-rate * dt, Math.min(rate * dt, s - o.steer)); }
    o.gas = g; o.brake = b; o.hand = h; o.boost = n;
  }
}
