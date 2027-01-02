// Toetsenbord, gamepad en aanraking.
export class Input {
  constructor() {
    this.k = {}; this.t = {}; this.pressed = new Set(); this.touch = false; this.last = 'keys'; this.moved = new Set(); this.down = {}; this.still = false; this.nav = { active: false, dir: '', spin: 0 }; this.eye = [0, 0]; this.free = false;
    addEventListener('gamepadconnected', () => { this.last = 'pad'; });
    addEventListener('keydown', (e) => { if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && e.target.type !== 'range') e.preventDefault(); if (!e.repeat) this.pressed.add(e.code); this.k[e.code] = true; this.last = 'keys'; });
    addEventListener('keyup', (e) => (this.k[e.code] = false)); addEventListener('blur', () => { this.k = {}; this.t = {}; });
    // Aanraking: elke vinger wordt gekoppeld aan de knop onder die vinger, zodat schuiven van links naar rechts werkt.
    const zone = document.getElementById('touch'), btn = [...zone.querySelectorAll('[data-k]')]; const read = (e) => { if (e.cancelable) e.preventDefault(); this.touch = true; this.last = 'touch'; const on = {}; for (const f of e.touches) { let best = null, bd = 1e9; for (const b of btn) { const r = b.getBoundingClientRect(), dx = Math.max(r.left - f.clientX, 0, f.clientX - r.right), dy = Math.max(r.top - f.clientY, 0, f.clientY - r.bottom), d = Math.hypot(dx, dy); if (d < bd) { bd = d; best = b; } } if (best && bd < 34) on[best.dataset.k] = true; } this.t = on; for (const b of btn) b.classList.toggle('on', !!on[b.dataset.k]); };
    for (const n of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) zone.addEventListener(n, read, { passive: false });
  }
  // De browser laat een controller pas zien nadat er een knop op is ingedrukt. Android noemt een onbekend merk niet 'standard', maar zet de knoppen wel op dezelfde plek.
  get pad() { return (navigator.getGamepads ? [...navigator.getGamepads()].find((p) => p && p.connected && (p.mapping === 'standard' || (/Android/.test(navigator.userAgent) && p.buttons.length >= 16))) : null) || null; }
  // Stand van een knop, 0 tot 1. Op oudere Android-telefoons staat een trekker van PlayStation precies half ingedrukt tot je hem aanraakt: dat telt niet.
  val(gp, i) { const v = gp.buttons[i] ? gp.buttons[i].value : 0; if (i !== 6 && i !== 7) return v; const k = gp.index + ':' + gp.id + ':' + i; if (v !== 0.5) this.moved.add(k); return this.moved.has(k) ? v : 0; }
  // Elk beeld, ook in het menu. Wie de controller pakt, neemt het gas over; een tik op de knoppen op het scherm geeft het terug.
  poll() {
    const gp = this.pad; if (!gp) { this.down = {}; this.nav = { active: false, dir: '', spin: 0 }; this.eye = [0, 0]; this.free = false; return null; }
    const on = (i) => this.val(gp, i) > 0.5, [x, y] = gp.axes, ax = Math.abs(x), ay = Math.abs(y), busy = ax > 0.3 || gp.buttons.some((_, i) => this.val(gp, i) > 0.3); if (busy) this.last = 'pad';
    for (const [i, n] of [[9, 'Start'], [0, 'Kruisje'], [1, 'Rondje'], [2, 'Vierkant'], [3, 'Driehoek']]) { const d = on(i); if (d && !this.down[i]) this.pressed.add(n); this.down[i] = d; }
    // richting voor de menu's: de pijltjes of de linkerstick. spin = de rechterstick, die draait om de wagen bij het kiezen
    const rx = gp.axes[2] || 0, ry = gp.axes[3] || 0, spin = Math.abs(rx) > 0.2 ? rx : 0;
    this.nav = { active: busy || ay > 0.6 || !!spin, spin, dir: on(12) ? 'up' : on(13) ? 'down' : on(14) ? 'left' : on(15) ? 'right' : Math.max(ax, ay) < 0.6 ? '' : ax > ay ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up' };
    // eye = de rechterstick tijdens het rijden. Hij telt pas als hij een keer in rust stond, want bij een onbekende controller kan hier iets anders zitten
    if (Math.hypot(rx, ry) < 0.18) this.free = true; this.eye = this.free ? [rx, ry] : [0, 0];
    if (!on(0) && !on(1)) this.still = false; return gp;
  }
  // Aan het begin van een race: met een controller geef je zelf gas, op een telefoon zonder controller gaat het gas vanzelf
  begin(phone) { if (this.pad) this.last = 'pad'; else if (phone) this.last = 'touch'; }
  // Wie met kruisje of rondje uit een menu komt, houdt die knop nog even vast: dat is geen boost of handrem
  rest() { this.still = true; }
  hit(c) { const h = this.pressed.has(c); this.pressed.delete(c); return h; }
  read(o, dt, bike = false) { // bike: een motor stuurt met het lijf en reageert op een kleinere en snellere beweging
    const k = this.k, t = this.t; let s = (k.ArrowRight || k.KeyD ? 1 : 0) - (k.ArrowLeft || k.KeyA || k.KeyQ ? 1 : 0), g = k.ArrowUp || k.KeyW || k.KeyZ ? 1 : 0, b = k.ArrowDown || k.KeyS ? 1 : 0, h = !!k.Space, n = !!(k.ShiftLeft || k.ShiftRight), analog = false;
    const gp = this.poll();
    if (this.last === 'touch') { s += (t.right ? 1 : 0) - (t.left ? 1 : 0); b = t.brake ? 1 : b; g = b ? 0 : 1; n = n || !!t.boost; h = h || !!t.hand; }
    if (gp) { const x = gp.axes[0], v = (i) => this.val(gp, i); if (Math.abs(x) > 0.12) { s = Math.sign(x) * ((Math.abs(x) - 0.12) / 0.88) ** (bike ? 0.8 : 1.4); analog = true; } g = Math.max(g, v(7)); b = Math.max(b, v(6)); n = n || (!this.still && v(0) > 0.5); h = h || (!this.still && v(1) > 0.5) || v(5) > 0.5; }
    // toetsen worden een vloeiende stuurbeweging
    if (analog) o.steer = s; else { const rate = s === 0 ? 7 : Math.sign(s) !== Math.sign(o.steer) ? 9 : bike ? 4.8 : 3.4; o.steer += Math.max(-rate * dt, Math.min(rate * dt, s - o.steer)); }
    o.gas = g; o.brake = b; o.hand = h; o.boost = n;
  }
}

// Namen van de knoppen op de controller, zoals ze erop staan
export const padHelp = (id) => { const ps = /054c|sony|playstation|dualsense|dualshock|^wireless controller/i.test(id), [gas, rem, boost, hand, reset, view, menu] = ps ? ['R2', 'L2', 'kruisje', 'rondje', 'driehoek', 'vierkant', 'Options'] : ['RT', 'LT', 'A', 'B', 'Y', 'X', 'Start']; return [['Sturen', 'linkerstick'], ['gas', gas], ['rem', rem], ['boost', boost], ['handrem', hand], ['reset', reset], ['rondkijken', 'rechterstick'], ['camera', view], ['menu', menu]]; };
