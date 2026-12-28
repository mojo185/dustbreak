// Door de menu's met de controller: richtingen verplaatsen de markering, kruisje kiest, rondje gaat terug.
// Een schuif, keuzelijst of tekstvak pak je eerst vast met kruisje. Daarna veranderen de richtingen de waarde, tot kruisje (klaar) of rondje (terug naar de oude waarde).
const SIDE = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', SIGNS = ` ${ABC}0123456789`, FIRST = 0.4, NEXT = 0.13, WAIT = 0.35; // herhalen bij vasthouden, en rust als het race- of uitslagscherm verschijnt, want dan druk je misschien nog op boost (s)
const gap = (a0, a1, b0, b1) => Math.max(0, b0 - a1, a0 - b1), mid = (r) => [(r.left + r.right) / 2, (r.top + r.bottom) / 2];

// Welke rechthoek ligt vanaf `from` in richting `dir`? Links en rechts blijven op dezelfde regel, op en neer gaan naar de dichtstbijzijnde regel. Geeft een index of -1.
export function step(from, list, dir) {
  const [dx, dy] = SIDE[dir], [cx, cy] = mid(from), slack = 4;
  if (dx) {
    let best = -1, bd = 1e9; list.forEach((r, i) => { const [x, y] = mid(r), d = (x - cx) * dx; if (d <= slack || gap(from.top, from.bottom, r.top, r.bottom) > 0 || Math.min(from.bottom, r.bottom) - Math.max(from.top, r.top) < 8) return; const s = d + Math.abs(y - cy); if (s < bd) { bd = s; best = i; } }); return best;
  }
  const ahead = list.map((r, i) => ({ r, i, d: dy > 0 ? r.top - from.bottom : from.top - r.bottom })).filter((o) => o.d > -slack); if (!ahead.length) return -1;
  const near = ahead.reduce((a, b) => (b.d < a.d ? b : a)).r, row = ahead.filter((o) => { const y = mid(o.r)[1]; return y > near.top && y < near.bottom; });
  const cost = (r) => gap(from.left, from.right, r.left, r.right) * 1000 + Math.abs(mid(r)[0] - cx); return row.reduce((a, b) => (cost(b.r) < cost(a.r) ? b : a)).i;
}
// Dezelfde plek terugvinden als een knop is vervangen of uitgezet
export function nearest(from, list) { const [x, y] = mid(from); let best = -1, bd = 1e9; list.forEach((r, i) => { const [a, b] = mid(r), d = Math.hypot(a - x, (b - y) * 2); if (d < bd) { bd = d; best = i; } }); return best; }

export class PadMenu {
  // api: { back(scherm), first(scherm), hint(bezig) }
  constructor(api) {
    this.api = api; this.scope = null; this.seen = new WeakMap(); this.edit = null; this.dir = ''; this.wait = 0; this.age = 0; this.rect = null; this.on = false; this.used = false;
    // een vinger of muis neemt het over; het toetsenbord van de telefoon mag dan weer open
    addEventListener('pointerdown', (e) => { this.used = false; this.drop(false); this.show(false); if (e.target.inputMode === 'none') e.target.inputMode = ''; }, true);
  }
  show(on) { if (on !== this.on) { this.on = on; document.body.classList.toggle('padnav', on); } }
  items() { return [...this.scope.querySelectorAll('button,select,input')].filter((e) => !e.disabled && e.getClientRects().length); }
  focus(e) { if (!e) return; if (e.tagName === 'INPUT' && e.type !== 'range') e.inputMode = 'none'; /* anders springt het toetsenbord open */ e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); this.mark(e); }
  mark(e) { this.seen.set(this.scope, e); this.rect = e.getBoundingClientRect(); }
  // Het gemarkeerde onderdeel, of wat daar nu het dichtst bij ligt
  at() {
    const l = this.items(), a = document.activeElement; if (l.includes(a)) return a; const s = this.seen.get(this.scope); if (l.includes(s)) return s;
    if (s && this.rect) return l[nearest(this.rect, l.map((e) => e.getBoundingClientRect()))]; const f = this.api.first(this.scope); return l.includes(f) ? f : l[0];
  }
  // keys: { active, dir, ok, back } van dit beeld. active = de speler raakt de controller aan.
  update(dt, scope, keys) {
    if (keys.active) this.used = true;
    if (this.edit && !(scope === this.scope && this.edit.e.isConnected && !this.edit.e.disabled)) this.drop(false);
    const opened = scope !== this.scope;
    if (opened) { this.scope = scope; this.age = 0; this.rect = null; this.wait = 1e9; if (scope?.id === 'panel') this.seen.delete(scope); } // een ingedrukte richting telt pas weer na loslaten
    if (!scope) { this.show(false); this.dir = keys.dir; return; }
    this.age += dt; let go = ''; if (keys.dir !== this.dir) { this.dir = keys.dir; go = keys.dir; this.wait = FIRST; } else if (keys.dir && (this.wait -= dt) <= 0) { go = keys.dir; this.wait = NEXT; }
    if (!this.used) return;
    const fresh = !this.on, e = this.at(); if (!e) return; this.show(true); this.api.hint(!!this.edit);
    if (fresh && !opened) { this.focus(e); return; } // de eerste druk op een knop laat alleen zien waar je bent
    if (document.activeElement !== e) this.focus(e); else this.mark(e);
    if (this.edit) { if (keys.ok) this.drop(true); else if (keys.back) this.drop(false); else if (go) this.turn(go); return; }
    const calm = scope.id !== 'panel' || this.age > WAIT;
    if (keys.back) { if (calm) this.api.back(scope); return; }
    if (keys.ok) { if (calm) this.press(e); return; }
    if (!go) return;
    let l = this.items().filter((x) => x !== e); const from = e.getBoundingClientRect(), box = (x) => x.getBoundingClientRect(), head = (x) => !!x.closest('.kop');
    if (go === 'up' && !head(e)) { const under = l.filter((x) => !head(x)), i = step(from, under.map(box), go); if (i >= 0) return this.focus(under[i]); } // de vaste kop ligt over de regels heen
    if (go === 'down' && head(e)) { scope.scrollTop = 0; return this.focus(l.find((x) => !head(x))); }
    const i = step(from, l.map(box), go); if (i >= 0) this.focus(l[i]); else if (go === 'up') scope.scrollTop = 0;
  }
  press(e) {
    if (e.tagName === 'BUTTON') return e.click();
    this.edit = { e, was: e.value, i: 0 }; e.classList.add('vast'); this.api.hint(true); if (e.type === 'text') this.caret();
  }
  caret() { const { e, i } = this.edit; e.setSelectionRange(i, i + 1); }
  turn(go) {
    const { e } = this.edit, up = go === 'right' || go === 'up';
    if (e.tagName === 'SELECT') { const n = e.options.length, d = go === 'right' || go === 'down' ? 1 : -1; e.selectedIndex = (e.selectedIndex + d + n) % n; }
    else if (e.type === 'range') { if (up) e.stepUp(); else e.stepDown(); e.dispatchEvent(new Event('input', { bubbles: true })); }
    else { // tekst: op en neer kiest een letter, links en rechts schuift een plaats op
      const s = this.edit, max = e.maxLength > 0 ? e.maxLength : 20;
      if (go === 'left' || go === 'right') s.i = Math.max(0, Math.min(e.value.length, max - 1, s.i + (up ? 1 : -1)));
      else { const set = e.classList.contains('code') ? ABC : SIGNS, k = set.indexOf(e.value.toUpperCase()[s.i] || ' '); e.value = e.value.slice(0, s.i) + set[(k + (up ? 1 : -1) + set.length) % set.length] + e.value.slice(s.i + 1); e.dispatchEvent(new Event('input', { bubbles: true })); }
      this.caret();
    }
  }
  drop(keep) {
    const s = this.edit; if (!s) return; this.edit = null; const { e, was } = s; e.classList.remove('vast'); if (!e.isConnected) return;
    if (!keep && e.value !== was) { e.value = was; if (e.tagName !== 'SELECT') e.dispatchEvent(new Event('input', { bubbles: true })); }
    if (keep && e.value !== was) e.dispatchEvent(new Event('change', { bubbles: true }));
  }
}
