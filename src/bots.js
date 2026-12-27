// Waarin de bots rijden: per bot een vast voertuig, zijn eigen keuze of elke race iets anders.
import { DRIVERS } from './driver.js';
import { SPECS } from './vehicle.js';

export const RANDOM = 'wissel', ok = (k) => k === RANDOM || Object.hasOwn(SPECS, k);
// Bewaard als lijst in de volgorde van DRIVERS. Leeg = het voertuig dat bij de rijder hoort.
export function readBots(text) { let l; try { l = JSON.parse(text || '[]'); } catch { /* kapot */ } return DRIVERS.map((_, i) => (Array.isArray(l) && ok(l[i]) ? l[i] : '')); }
export function botTypes(list, r = Math.random) { const all = Object.keys(SPECS); return DRIVERS.map((d, i) => (list[i] === RANDOM ? all[Math.floor(r() * all.length)] : list[i] || d.type)); }

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
export class BotPanel {
  // api: { list(), count(), set(lijst), close() }
  constructor(root, api) {
    this.root = root; this.api = api; this.body = root.querySelector('.rows'); root.querySelector('.dicht').onclick = () => this.close();
    root.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.code === 'Escape') { e.preventDefault(); this.close(); } });
  }
  get open() { return !this.root.hidden; }
  show() { this.back = document.activeElement; this.root.hidden = false; this.draw(); this.root.scrollTop = 0; this.root.querySelector('.dicht').focus(); }
  close() { this.root.hidden = true; this.api.close(); this.back?.focus?.(); }
  pick(name, hint, cur, options, on) {
    const r = el('div', 'row'), t = el('div', 'naam', name), s = el('select'); if (hint) t.append(el('small', '', hint)); s.setAttribute('aria-label', `Voertuig van ${name}`); for (const [k, label] of options) { const o = el('option', '', label); o.value = k; s.append(o); } s.value = cur;
    s.onchange = () => { on(s.value); const i = [...this.body.querySelectorAll('select')].indexOf(s); this.draw(); this.body.querySelectorAll('select')[i]?.focus(); }; r.append(t, s); return r;
  }
  draw() {
    const list = this.api.list(), n = this.api.count(), top = this.root.scrollTop, cars = Object.entries(SPECS).map(([k, s]) => [k, `${s.name}, ${s.kind.toLowerCase()}`]), same = list.slice(0, n).every((k) => k === list[0]);
    const all = this.pick('Alle bots', 'Zet iedereen in een keer', same ? list[0] : 'eigen', [['', 'Eigen voertuig'], [RANDOM, 'Elke race anders'], ...cars, ...(same ? [] : [['eigen', 'Gemengd']])], (k) => { if (k !== 'eigen') this.api.set(DRIVERS.map(() => k)); });
    this.body.replaceChildren(...(n ? [all, ...DRIVERS.slice(0, n).map((d, i) => this.pick(d.name, d.aard, list[i], [['', `Eigen: ${SPECS[d.type].name}, ${SPECS[d.type].kind.toLowerCase()}`], [RANDOM, 'Elke race anders'], ...cars], (k) => this.api.set(list.map((o, j) => (j === i ? k : o)))))] : [el('p', 'uitleg', 'Je hebt nu geen bots gekozen.')]), el('p', 'uitleg', 'In het kampioenschap rijdt iedereen in zijn eigen voertuig.')); this.root.scrollTop = top;
  }
}
