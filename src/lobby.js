// Het scherm voor samen racen: een kamer maken, meedoen met een code, en de kamer zelf. De race staat in net.js, de verbinding in link.js.
import { Room, newCode, cleanCode, cleanName, CODE } from './net.js';
import { openLine } from './link.js';
import { TRACKS, LAPS } from './tracks.js';
import { LIGHTS, lightName } from './light.js';
import { SPECS } from './vehicle.js';
import { modelOf } from './garage.js';
import { LEVELS } from './driver.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const WAIT = 40000; // zo lang zoeken we naar de kamer

export class Lobby {
  // api: { name, type, model, garage() (scherm om een voertuig te kiezen), bots, botCars(), track, setName(t), events (voor Room), lead (ms), opened(room), left(), tap() }
  constructor(root, api, connect = openLine) {
    this.root = root; this.api = api; this.connect = connect; this.room = null; this.code = ''; this.note = ''; this.busy = false; this.try = 0; this.body = root.querySelector('.rows');
    root.querySelector('.dicht').onclick = () => this.leave();
    // toetsen horen hier bij de velden en niet bij het spel erachter
    root.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.code === 'Escape') this.leave(); });
  }
  get open() { return !this.root.hidden; }
  show(code = '') { if (code) this.code = cleanCode(code); this.root.hidden = false; this.draw(); }
  hide() { this.root.hidden = true; }
  leave() { this.try++; clearTimeout(this.timer); const r = this.room; this.room = null; this.busy = false; this.note = ''; r?.leave(); this.hide(); this.api.left(); }
  fail(text) { this.try++; clearTimeout(this.timer); const r = this.room; this.room = null; this.busy = false; this.note = text; r?.leave(); this.api.left(true); this.show(); }

  async join(host) {
    if (this.busy) return; const code = host ? newCode() : cleanCode(this.code); if (code.length !== CODE) { this.note = `Een code heeft ${CODE} letters.`; this.draw(); return; }
    this.api.tap(); this.code = code; this.busy = true; this.note = host ? 'Kamer openen' : 'Kamer zoeken'; const me = ++this.try; this.draw(); let line;
    if (navigator.onLine === false) return this.fail('Je hebt geen internetverbinding.');
    try { line = await this.connect(code, host, (why) => { if (me !== this.try || why !== 'peer-connect-failed') return; const t = 'Jullie netwerken laten geen verbinding toe. Probeer een ander netwerk, bijvoorbeeld wifi in plaats van mobiel internet.'; if (host) { this.note = `Een vriend probeerde mee te doen. ${t}`; this.draw(); } else if (this.room?.hostId === null) this.fail(t); }, () => { if (me !== this.try) return; this.note = 'Rechtstreeks verbinden lukt niet. We proberen het via het tussenstation.'; this.draw(); }); } catch (e) { console.error(e); if (me === this.try) this.fail('Verbinden lukt niet. Controleer je internet en probeer het opnieuw.'); return; }
    if (me !== this.try) { line.close(); return; }
    const ev = this.api.events; this.room = new Room(line, { name: this.api.name(), type: this.api.type(), model: this.api.model() }, { ...ev, change: () => { if (this.room && this.busy && (host || this.room.me.id)) { this.busy = false; this.note = ''; clearTimeout(this.timer); this.api.opened(this.room); } ev.change?.(); if (this.open) this.draw(); }, error: (t) => this.fail(t) });
    if (host) { this.room.bots = this.api.bots(); this.room.light = this.api.light(); this.room.level = this.api.level(); { const k = this.api.track(); this.room.setTrack(k, this.api.laps(k)); } } else this.timer = setTimeout(() => this.fail('Geen kamer gevonden. Klopt de code, en heeft je vriend de kamer nog open?'), WAIT);
  }
  async share() {
    const url = `${location.origin}${location.pathname}?kamer=${this.code}`, text = 'Race met me mee in Dustbreak';
    try { if (navigator.share) await navigator.share({ title: 'Dustbreak', text, url }); else { await navigator.clipboard.writeText(url); this.note = 'Link gekopieerd. Stuur hem naar je vrienden.'; this.draw(); } } catch (e) { if (e.name !== 'AbortError') { this.note = `Stuur deze link: ${url}`; this.draw(); } }
  }

  row(name, hint, ...right) { const r = el('div', 'row'), t = el('div', 'naam', name), k = el('div', 'keus'); if (hint) t.append(el('small', '', hint)); k.append(...right); r.append(t, k); return r; }
  button(text, on, cls = '') { const b = el('button', cls, text); b.onclick = on; return b; }
  pick(label, list, cur, on, off = false) { const s = el('select'); s.setAttribute('aria-label', label); for (const [k, t] of list) { const o = el('option', '', t); o.value = k; s.append(o); } s.value = cur; s.disabled = off; s.onchange = () => on(s.value); return s; }
  draw() {
    const keep = document.activeElement?.dataset?.k, top = this.root.scrollTop, note = el('p', 'melding', this.note); note.setAttribute('role', 'status'); this.body.replaceChildren(...(this.room && !this.busy ? this.inside() : this.door()), note);
    this.root.scrollTop = top; if (keep) this.body.querySelector(`[data-k=${keep}]`)?.focus();
  }
  door() {
    const name = el('input'), code = el('input'); name.value = this.api.name(); name.maxLength = 12; name.dataset.k = 'naam'; name.setAttribute('aria-label', 'Je naam'); name.autocomplete = 'off'; name.onchange = () => { this.api.setName(cleanName(name.value)); name.value = this.api.name(); };
    code.value = this.code; code.maxLength = CODE + 4; code.dataset.k = 'code'; code.className = 'code'; code.setAttribute('aria-label', 'Code van de kamer'); code.autocapitalize = 'characters'; code.autocomplete = 'off'; code.spellcheck = false; code.placeholder = 'CODE'; code.oninput = () => { this.code = cleanCode(code.value); if (code.value !== this.code) code.value = this.code; };
    const make = this.button('Kamer maken', () => this.join(true), 'groot'), go = this.button('Meedoen', () => this.join(false), 'groot'); code.onkeydown = (e) => { if (e.key === 'Enter') go.click(); }; make.disabled = go.disabled = name.disabled = code.disabled = this.busy;
    const l = [this.row('Je naam', 'Zo zien je vrienden je op de baan', name), this.row('Nieuwe kamer', 'Je krijgt een code om te delen', make), this.row('Meedoen', 'Met de code of link van een vriend', code, go)];
    if (this.busy) l.push(this.button('Annuleren', () => { this.leave(); this.show(); }, 'plain')); else l.push(el('p', 'uitleg', 'Jullie toestellen verbinden zo mogelijk rechtstreeks met elkaar. Spelers in je kamer kunnen daardoor je internetadres achterhalen, dus deel de code alleen met mensen die je vertrouwt.')); return l;
  }
  inside() {
    const r = this.room, host = r.host, code = el('output', 'code', this.code), wait = r.players.filter((p) => !r.isReady(p)).length, alone = r.players.length < 2; code.setAttribute('aria-label', 'Code van de kamer');
    const l = [this.row('Code', 'Deel hem alleen met vrienden', code, this.button(navigator.share ? 'Delen' : 'Kopieer link', () => this.share()))], who = el('ul', 'spelers');
    for (const p of r.players) { const i = el('li', p.id === r.me.id ? 'me' : ''); i.append(el('b', '', p.name), el('span', '', p.model ? modelOf(p.type, p.model).name : SPECS[p.type].kind), el('span', '', r.isReady(p) ? 'klaar' : 'laadt de baan')); who.append(i); } l.push(who);
    const mine = this.button('Kiezen', () => this.api.garage(), 'groot'); mine.dataset.k = 'auto'; l.push(this.row('Je voertuig', `${modelOf(r.me.type, r.me.model).name}, ${SPECS[r.me.type].kind.toLowerCase()}`, mine));
    const track = this.pick('Baan', Object.entries(TRACKS).map(([k, t]) => [k, t.name]), r.track, (k) => r.setTrack(k, this.api.laps(k)), !host); track.dataset.k = 'baan';
    const laps = this.pick('Ronden', LAPS.map((n) => [n, `${n}`]), r.laps, (n) => { this.api.setLaps(+n); r.setTrack(r.track, +n); }, !host); laps.dataset.k = 'ronden';
    const light = this.pick('Licht en weer', Object.keys(LIGHTS).map((k) => [k, lightName(k, TRACKS[r.track])]), r.light, (k) => r.setLight(k), !host); light.dataset.k = 'licht';
    const seats = 12 - r.players.length, bots = this.pick('Bots', Array.from({ length: seats + 1 }, (_, n) => [n, `${n}`]), Math.min(r.bots, seats), (n) => r.setBots(+n), !host); bots.dataset.k = 'bots';
    const level = this.pick('Niveau van de bots', Object.entries(LEVELS).map(([k, v]) => [k, v.label]), r.level, (k) => { this.api.setLevel(k); r.setLevel(k); }, !host); level.dataset.k = 'niveau';
    l.push(this.row('Baan', host ? '' : 'De host kiest', track), this.row('Licht en weer', '', light), this.row('Ronden', '', laps), this.row('Bots', 'Samen met jullie hooguit 12 racers', ...(host ? [this.button('Voertuigen', () => this.api.botCars())] : []), bots), this.row('Niveau van de bots', '', level));
    if (host) { const s = this.button('Start race', () => { this.api.tap(); r.start(this.api.lead); }, 'big'); s.disabled = alone || wait > 0; s.dataset.k = 'start'; l.push(s, el('p', 'uitleg', alone ? 'Wacht tot er een vriend in de kamer is.' : wait ? 'Nog niet iedereen heeft de baan geladen.' : 'Iedereen is klaar.')); } else l.push(el('p', 'uitleg', r.busy ? 'De race is bezig.' : 'De host start de race.'));
    return l;
  }
}
