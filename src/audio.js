// Al het geluid: motoren, ondergrond, klappen en muziek. De klanken zelf komen uit synth.js en music.js,
// die in een worker worden uitgerekend. Hier worden ze afgespeeld, geplaatst en gemengd.
import { SR, ENGINES } from './synth.js';
import { PARTS, BAR } from './music.js';
import { clamp, lerp, smooth } from './noise.js';

const pick = (n) => (Math.random() * n) | 0;
// Parameter vloeiend bijsturen; kleine wijzigingen overslaan scheelt werk op een telefoon
function to(p, v, t, tc = 0.05) { if (p.goal !== undefined && Math.abs(p.goal - v) < 0.0015 + Math.abs(v) * 0.004) return; p.goal = v; p.setTargetAtTime(v, t, tc); }

// Plek van een klank. In stereo is dat links-rechts. Met 5.1 gaat een deel (back, 0 tot 1) naar de achterste luidsprekers, samen altijd even hard.
// swap: achter links en rechts omgewisseld, zodat breed geruis voor en achter niet hetzelfde is.
class Spot {
  constructor(S, pan = 0, back = 0, swap = false) {
    const c = S.ctx; this.in = c.createGain(); this.p = S.panner(pan); this.swap = swap; this.in.connect(this.p);
    if (S.six) { this.f = c.createGain(); this.b = c.createGain(); this.p.connect(this.f); this.f.connect(S.world); const q = swap ? (this.q = S.panner(-pan)) : this.p; if (swap) this.in.connect(q); q.connect(this.b); this.b.connect(S.back); this.f.gain.value = Math.cos(back * 1.571); this.b.gain.value = Math.sin(back * 1.571); } else this.p.connect(S.world);
  }
  set(pan, back, t) { if (this.p.pan) to(this.p.pan, pan, t); if (!this.f) return; if (this.q?.pan) to(this.q.pan, -pan, t); to(this.f.gain, Math.cos(back * 1.571), t); to(this.b.gain, Math.sin(back * 1.571), t); }
  off() { this.in.disconnect(); this.p.disconnect(); this.q?.disconnect(); this.f?.disconnect(); this.b?.disconnect(); }
}

// Eén motor: lussen op verschillende toeren, met en zonder gas, die op dezelfde tel starten en dus gelijk blijven lopen
class Voice {
  constructor(S, type, near) {
    const c = S.ctx, E = ENGINES[type], t = c.currentTime + 0.01; this.type = type; this.E = E; this.f = c.createBiquadFilter(); this.f.type = 'lowpass'; this.f.frequency.value = 9000; this.g = c.createGain(); this.g.gain.value = 0; this.at = new Spot(S); this.f.connect(this.g); this.g.connect(this.at.in); this.src = []; this.last = 0;
    for (const r of E.rpm) for (const l of near ? [1, 0] : [1]) { const s = c.createBufferSource(), g = c.createGain(); s.buffer = S.buf[`${type}${r}${l}`]; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(this.f); s.start(t); this.src.push({ s, g, r, l }); }
    if (near && E.side) { const s = c.createBufferSource(); s.buffer = S.buf[E.side[0]]; s.loop = true; this.tg = c.createGain(); this.tg.gain.value = 0; s.connect(this.tg); this.tg.connect(this.g); s.start(t); this.ts = s; }
    if (near && S.six) { this.low = c.createGain(); this.low.gain.value = 0.35; this.g.connect(this.low); this.low.connect(S.mid); } // je eigen motor ook uit de middelste luidspreker
    this.near = near;
  }
  set(e, vol, pan, back, dop, cut, t) {
    const R = this.E.rpm, rpm = Math.max(e.rpm, 200); let i = 0; while (i < R.length - 2 && rpm > R[i + 1]) i++; const w = clamp(Math.log(rpm / R[i]) / Math.log(R[i + 1] / R[i])), rate = rpm * dop, move = Math.abs(rate - this.last) > this.last * 0.002; if (move) this.last = rate;
    for (const o of this.src) { const a = o.r === R[i] ? 1 - w : o.r === R[i + 1] ? w : 0, b = this.near ? (o.l ? e.load : 1 - e.load) : 1; to(o.g.gain, a * b, t, 0.025); if (move) o.s.playbackRate.setTargetAtTime(rate / o.r, t, 0.02); }
    if (this.ts) { const [, k, by] = this.E.side, x = by === 'spool' ? e.spool : by === 'rpm' ? e.rpm / this.E.red : e.pace; to(this.tg.gain, k * (by === 'spool' ? x * x : Math.min(1, x * 1.3) * (0.4 + 0.6 * e.load)), t); to(this.ts.playbackRate, (by === 'spool' ? 0.35 + 0.85 * x : Math.max(0.08, x)) * dop, t); }
    to(this.g.gain, vol, t, 0.04); to(this.f.frequency, cut, t); this.at.set(pan, back, t);
  }
  stop(t) { this.g.gain.setTargetAtTime(0, t, 0.05); for (const o of this.src) o.s.stop(t + 0.4); this.ts?.stop(t + 0.4); setTimeout(() => { this.at.off(); this.low?.disconnect(); }, 600); }
}

// Doorlopende klank. wide: hetzelfde geruis speelt links en rechts vanaf een ander punt, dus echt stereo zonder extra geheugen. back: hoeveel ervan achter je klinkt bij 5.1.
const LOOP = {
  grind: { wide: 0.6, back: 0.3 }, schuif: { wide: 0.5, back: 0.35 }, modder: { wide: 0.7, back: 0.3 }, water: { wide: 0.8, back: 0.35 }, wind: { wide: 0.9, back: 0.5 }, regen: { wide: 1, back: 0.5 }, oerwoud: { wide: 1, back: 0.5 }, publiek: { wide: 0.5 }, branding: { wide: 0.7, back: 0.25 },
  boost: { wide: 0.55, back: 0.2 }, brander: { wide: 0.4, back: 0.2 }, stoom: { wide: 0.7, back: 0.3 }, geiser: { buf: 'stoom', wide: 0.5 }, vlam: { buf: 'boost' }, waterval: { buf: 'water', wide: 0.6 }, schraap: {}, vuur: { wide: 0.3 }, rotor: {},
};
class Loop {
  constructor(S, k, t) {
    const o = LOOP[k], c = S.ctx, b = S.buf[o.buf || k]; this.w = o.wide || 0; this.back = o.back || 0; this.idle = 0;
    this.parts = (this.w ? [-1, 1] : [0]).map((side, i) => { const n = c.createBufferSource(), at = new Spot(S, side * this.w, this.back, !!this.w); n.buffer = b; n.loop = true; n.connect(at.in); at.in.gain.value = 0; n.start(t, (i * 0.47 + Math.random() * 0.3) * b.duration); return { n, at, side }; });
  }
  set(v, rate, pan, back, t) { const m = this.w ? 0.76 : 1; for (const { n, at, side } of this.parts) { to(at.in.gain, v * m, t); if (v > 0.002) { to(n.playbackRate, rate, t); at.set(clamp(pan + side * this.w * (1 - 0.6 * Math.abs(pan)), -1, 1), back ?? this.back, t); } } }
  stop(t) { for (const { n, at } of this.parts) { at.in.gain.setTargetAtTime(0, t, 0.03); n.onended = () => at.off(); n.stop(t + 0.3); } }
}

export class Sound {
  constructor() { this.buf = {}; this.muted = false; this.vol = { muziek: 0.7, effecten: 0.9 }; this.on = false; this.ready = false; this.state = new WeakMap(); this.rivals = new Map(); this.later = []; this.live = 0; this.tp = 1; this.part = null; this.list = []; this.scene = 'menu'; this.loops = {}; this.six = false; this.stereo = false; }
  // Klanken laten uitrekenen; lukt een worker niet, dan in kleine stapjes tussen de beelden door
  load() {
    const put = ([name, ch]) => { if (name === 'geluid-klaar') this.ready = true; if (!ch) return; const b = new AudioBuffer({ length: ch[0].length, numberOfChannels: ch.length, sampleRate: SR }); ch.forEach((d, i) => b.copyToChannel(d, i)); this.buf[name] = b; };
    if (typeof AudioBuffer === 'undefined') return Promise.resolve();
    return new Promise((ok) => {
      let slow = false; const local = async () => { if (slow) return; slow = true; const { renderAll } = await import('./audioworker.js'); for (const x of renderAll()) { put(x); await new Promise((r) => setTimeout(r, 30)); } ok(); };
      try { const w = new Worker(new URL('./audioworker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => { if (e.data[0] === 'klaar') { w.terminate(); ok(); } else put(e.data); }; w.onerror = () => { w.terminate(); local(); }; } catch { local(); }
    });
  }
  // Browsers staan geluid pas toe na een tik of toets
  unlock(ctx) {
    if (this.ctx) { this.route(); if (!this.muted && !document.hidden && this.ctx.state !== 'running') this.ctx.resume?.(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!ctx && !A) return; const c = (this.ctx = ctx || new A({ latencyHint: 'balanced' })), G = (v, to_) => { const g = c.createGain(); g.gain.value = v; if (to_) g.connect(to_); return g; }; this.on = true;
    // twee groepen (effecten en muziek), samen door een begrenzer zodat een explosie niet overstuurt
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = 0.002; lim.release.value = 0.16; this.lim = lim; this.master = G(this.muted ? 0 : 0.8, c.destination);
    this.fx = G(this.vol.effecten ** 2, lim); this.mus = G(this.vol.muziek ** 2, lim); this.ui = G(1, this.fx);
    const lp = (o) => { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 18000; f.Q.value = 0.6; f.connect(o); return f; }; this.gate = G(1, this.fx); this.world = lp(this.gate); this.route(); this.musDuck = G(1, this.mus); this.musLp = lp(this.musDuck);
    // echo tegen de canyonwanden: twee vertragingen die links en rechts heen en weer kaatsen
    this.echo = G(0.5); const a = c.createDelay(1), b = c.createDelay(1), f = c.createBiquadFilter(), pa = this.panner(-0.7), pb = this.panner(0.7), fb = G(0.42); a.delayTime.value = 0.21; b.delayTime.value = 0.29; f.type = 'lowpass'; f.frequency.value = 1500; this.echo.connect(f); f.connect(a); a.connect(b); b.connect(fb); fb.connect(a); a.connect(pa); b.connect(pb); pa.connect(this.world); pb.connect(this.world);
  }
  // 5.1 zodra het apparaat zes kanalen aanbiedt (kabel naar een versterker of tv), anders stereo. Volgorde van de kanalen: links, rechts, midden, laag, linksachter, rechtsachter.
  // Apparaten met vier kanalen, zoals de luidspreker van een PS5-controller, blijven stereo.
  get wide() { return !!this.ctx && this.ctx.destination.maxChannelCount >= 6; }
  route() {
    const c = this.ctx, D = c.destination, six = !this.stereo && this.wide; if (this.end && six === this.six) return; const t = c.currentTime;
    if (this.end) { this.own?.stop(t); this.own = null; for (const v of this.rivals.values()) v.stop(t); this.rivals.clear(); for (const k in this.loops) this.loops[k].stop(t); this.loops = {}; this.lim.disconnect(); this.master.disconnect(); for (const n of this.end) n.disconnect(); }
    this.six = six; this.end = []; try { const n = six ? 6 : Math.min(2, D.maxChannelCount || 2); if (D.channelCount !== n) D.channelCount = n; } catch { /* vast aantal kanalen */ }
    if (!six) { this.back = this.mid = null; this.lim.connect(this.master); this.master.connect(D); return; }
    const add = (n) => { this.end.push(n); return n; }, gain = (v) => { const g = add(c.createGain()); g.gain.value = v; return g; }, limiter = () => { const l = add(c.createDynamicsCompressor()); for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) l[k].value = this.lim[k].value; return l; };
    const M = add(c.createChannelMerger(6)), split = (from, a, b) => { const s = add(c.createChannelSplitter(2)); from.connect(s); s.connect(M, 0, a); s.connect(M, 1, b); }, filter = (f) => { const q = add(c.createBiquadFilter()); q.type = 'lowpass'; q.frequency.value = f; return q; };
    // achter loopt dezelfde weg als voor: dof bij slow motion, dicht bij pauze, en met een eigen begrenzer
    this.back = filter(18000); this.backGate = gain(1); this.backFx = gain(this.vol.effecten ** 2); this.back.connect(this.backGate); this.backGate.connect(this.backFx); const rear = limiter(); this.backFx.connect(rear);
    const around = add(c.createDelay(0.1)), amb = gain(0.25); around.delayTime.value = 0.022; this.mus.connect(amb); amb.connect(around); around.connect(rear); // een beetje muziek van achteren, net iets later
    const one = (g) => { g.channelCount = 1; g.channelCountMode = 'explicit'; return g; }, center = limiter(), cin = one(gain(this.vol.effecten ** 2)), cout = one(gain(1)); this.mid = gain(1); this.mid.connect(cin); cin.connect(center); center.connect(cout); this.midFx = cin; cout.connect(M, 0, 2);
    const low = filter(95), lfe = one(gain(0.5)); this.lim.connect(low); rear.connect(low); low.connect(lfe); lfe.connect(M, 0, 3); // dreunen en motoren ook door de subwoofer
    split(this.lim, 0, 1); split(rear, 4, 5); M.connect(this.master); this.master.connect(D);
  }
  panner(v = 0) { const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : this.ctx.createGain(); if (p.pan) p.pan.value = v; return p; }
  get ok() { return this.on && this.ready && !this.muted && !this.hold; } // hold: even geen losse klanken, bij het klaarzetten van een herhaling
  mute(m) { this.muted = m; if (!this.on) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(m ? 0 : 0.8, t, 0.03); if (m) setTimeout(() => this.muted && this.ctx.suspend?.(), 200); else this.ctx.resume?.(); }
  volume(k, v) { this.vol[k] = v; if (this.on) for (const g of k === 'muziek' ? [this.mus] : this.six ? [this.fx, this.backFx, this.midFx] : [this.fx]) g.gain.setTargetAtTime(v * v, this.ctx.currentTime, 0.03); }

  // ---- losse klanken ----
  // Waar hoor je iets? Afstand maakt zachter en doffer, de camera bepaalt links, rechts en achter. In stereo klinkt wat achter je zit iets zachter.
  spot(x, y, z) {
    const C = this.cam; if (!C) return { v: 1, pan: 0, d: 0, back: 0 }; const m = C.matrixWorld.elements, dx = x - m[12], dy = y - m[13], dz = z - m[14], d = Math.hypot(dx, dy, dz) || 1, near = Math.min(1, d / 5), side = ((dx * m[0] + dy * m[1] + dz * m[2]) / d) * near, ahead = -((dx * m[8] + dy * m[9] + dz * m[10]) / d) * near, v = 1 / (1 + (d / 14) ** 1.7);
    return this.six ? { d, v, pan: clamp(side * 1.25, -1, 1), back: smooth(0.85, -0.35, ahead) } : { d, v: v * (1 - 0.18 * smooth(0, -0.8, ahead)), pan: clamp(side * 0.95, -0.9, 0.9), back: 0 };
  }
  play(name, { v = 1, rate = 1, at = null, echo = 0, ui = false, wait = 0 } = {}) {
    if (this.hall && !ui) echo = Math.max(echo, this.hall * 0.75); // in de grot kaatst alles terug
    if (!this.ok || !this.buf[name]) return; const s = at ? this.spot(...at) : null; if (s) v *= s.v; if (v < 0.012 || (this.live > 26 && v < 0.5 && !ui)) return;
    const c = this.ctx, n = c.createBufferSource(), g = c.createGain(), t = c.currentTime + wait; n.buffer = this.buf[name]; n.playbackRate.value = rate * (ui ? 1 : this.tp) * (ui ? 1 : 0.94 + Math.random() * 0.12); g.gain.value = v; let out = n;
    if (s && s.d > 25) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.max(700, 14000 * Math.exp(-(s.d - 25) / 45)); n.connect(f); out = f; } out.connect(g); let off = () => g.disconnect(); if (s) { const p = new Spot(this, s.pan, s.back); g.connect(p.in); off = () => { g.disconnect(); p.off(); }; } else g.connect(ui ? this.ui : this.world);
    if (echo) { const e = c.createGain(); e.gain.value = echo; g.connect(e); e.connect(this.echo); n.onended = () => { this.live--; off(); e.disconnect(); }; } else n.onended = () => { this.live--; off(); }; this.live++; n.start(t);
  }
  alarm(k) { this.play(k > 0.5 ? 'alarm1' : 'alarm0', { v: 0.4 + 0.18 * k, ui: true }); } // boost te heet, k = 0 tot 1: hoe dicht bij ontploffen
  land(c, air) { const v = Math.min(1, air * 0.75) * (c.isPlayer ? 0.95 : 0.6), at = [...c.p]; this.play('land' + pick(2), { v, at, rate: c.spec.thud }); if (air > 1) this.play('tik' + pick(3), { v: v * 0.3, at, rate: 0.8 }); }
  hit(c, e) { const at = [e.x, e.y, e.z], k = clamp(e.a / 14), r = c.spec.tone; if (e.a < 6) this.play('tik' + pick(3), { v: 0.25 + k * 0.7, at, rate: r }); else { this.play('klap' + pick(3), { v: 0.45 + k * 0.55, at, rate: r * (1.15 - k * 0.2), echo: k * 0.4 }); if (e.a > 11) this.play('glas', { v: 0.4 * k, at, wait: 0.03 }); } }
  // total loss: knal, glas, en daarna plaatwerk dat om je heen neerkomt (in speltijd, dus traag in slow motion)
  wreck(c) { const at = [...c.p], big = Math.min(1, c.spec.tone); this.play('knal' + pick(2), { v: 1.15, at, rate: big, echo: 0.8 }); this.play('klap' + pick(3), { v: 0.8, at, rate: big }); this.play('glas', { v: 0.5, at }); for (let i = 0; i < 6; i++) this.later.push({ t: 0.35 + Math.random() * 1.7, n: 'kletter' + pick(3), o: { v: 0.25 + Math.random() * 0.45, at: [at[0] + c.v[0] * 0.6 + (Math.random() - 0.5) * 12, at[1], at[2] + c.v[2] * 0.6 + (Math.random() - 0.5) * 12], rate: 0.75 + Math.random() * 0.6 } }); if (c.isPlayer) this.play('zak', { v: 0.7, ui: true, wait: 0.05 }); }
  boom2(c) { this.play('knalklein', { v: 1, at: [...c.p], echo: 0.6 }); }
  count(n) { this.play(n > 0 ? 'aftel' : 'start', { v: 0.36, ui: true, echo: n > 0 ? 0.2 : 0.6 }); }
  click() { this.play('klik', { v: 0.5, ui: true }); }
  rev() { this.revT = 0.75; this.click(); } // even gas geven bij het kiezen van een voertuig

  // ---- motormodel: versnellingen, toerental en gas, alleen voor het oor ----
  engine(c, dt, scene, race, quiet) {
    const E = ENGINES[c.type]; let e = this.state.get(c); if (!e) this.state.set(c, (e = { rpm: E.idle, load: 0, gear: 0, cut: 0, spool: 0, t: Math.random() * 9, comp: null, wet: 0, was: 0, pace: 0 })); e.t += dt;
    const sp = Math.abs(c.speed), T = E.tops, grid = race.time < 0 || scene === 'menu'; let gas = c.input.gas, want;
    if (grid) { // op de startlijn: ongeduldige gasstoten, of je eigen gas
      if (scene === 'menu') { gas = c.isPlayer && (this.revT = Math.max(0, (this.revT || 0) - dt)) > 0.2 ? 1 : 0; } else gas = c.isPlayer && c.rev > 0 && !this.touch ? c.rev : Math.sin(e.t * 2.3 + (c.id || 0) * 1.7) + Math.sin(e.t * 3.7 + (c.id || 0)) > 0.75 ? 1 : 0; e.gear = 0; want = E.idle + gas * E.red * 0.62;
    } else {
      if (e.gear < T.length - 1 && sp > T[e.gear] * 0.97 && c.air < 0.1) { e.gear++; e.cut = E.diesel ? 0.24 : 0.11; if (!quiet) { this.play('schakel', { v: 0.3, rate: (E.diesel ? 0.65 : 1) * c.spec.thud ** 0.5 }); if (E.diesel) this.play('blaas', { v: 0.28 * e.spool, rate: 0.9 }); } } else if (e.gear > 0 && sp < T[e.gear - 1] * 0.72) e.gear--;
      want = Math.max(E.idle, (sp / T[e.gear]) * E.red * 0.98); if (e.gear === 0) want = Math.max(want, E.idle + gas * E.red * 0.45); want += gas * E.red * Math.min(0.12, Math.max(...c.wheels.map((w) => w.slip)) * 0.012); if (c.boosting) want *= 1.05; if (c.air > 0.12 && gas) want = E.red * 1.04; if (c.wrecked) { want = E.idle; gas = 0; }
    }
    if (e.cut > 0) { e.cut -= dt; gas = 0; } const k = (E.diesel ? 5 : 9) * (want < e.rpm ? 0.8 : 1); e.rpm += (want - e.rpm) * (1 - Math.exp(-dt * k)); if (e.rpm > E.red) { e.rpm = E.red; if (Math.sin(e.t * 82) < 0) gas = 0; } // toerenbegrenzer: stotteren in de lucht
    if (c.damage > 0.55 && Math.sin(e.t * 31) * Math.sin(e.t * 12.7) > 0.45) gas = 0; // zwaar beschadigd: de motor slaat over
    if (e.rpm < E.idle * 1.25) e.rpm += E.idle * E.lope * (Math.sin(e.t * 19) + Math.sin(e.t * 31.7)) * dt * 12; // stationair hinkt de een meer dan de ander
    const load = gas ? 0.35 + 0.65 * gas : 0; e.load += (load - e.load) * (1 - Math.exp(-dt * 26)); e.spool += (((gas * e.rpm) / E.red) - e.spool) * (1 - Math.exp(-dt * (gas ? 1.8 : 3.5)));
    // gas los bij hoge toeren: knalpot ploft, of de turbo blaast af
    if (e.was > 0.7 && !gas && !(e.pop > e.t) && e.cut <= 0 && !c.wrecked && !(c.air > 0.12) && c.damage <= 0.55 && e.rpm > E.red * 0.55) { e.pop = e.t + 0.9; const at = c.isPlayer ? null : [...c.p]; if (E.diesel) { if (e.spool > 0.35) this.play('blaas', { v: 0.45 * e.spool, at }); } else for (let i = 0, n = 1 + pick(3); i < n; i++) this.later.push({ t: 0.06 + i * 0.13 + Math.random() * 0.1, n: 'plof' + pick(3), o: { v: 0.16 + Math.random() * 0.2, at, echo: 0.25, rate: 1.1 * c.spec.thud } }); } e.was = gas; e.pace = Math.min(1.3, sp / c.spec.vmax);
    return e;
  }

  // ---- elk beeld ----
  update(race, cam, dt, slow, scene, show) {
    if (scene !== this.scene) { this.was = this.scene; this.scene = scene; } if (!this.on || this.muted) return; const t = this.ctx.currentTime, p = race.player, play = scene === 'race' || scene === 'done', still = scene === 'pause', s = Math.hypot(...p.v); this.cam = cam; this.music(race, t);
    this.tp = lerp(0.6, 1, slow); to(this.world.frequency, still ? 300 : 700 * 26 ** clamp(slow * 1.1), t, 0.08); to(this.gate.gain, still || this.hold ? 0 : 1, t, 0.06); if (this.six) { to(this.back.frequency, still ? 300 : 700 * 26 ** clamp(slow * 1.1), t, 0.08); to(this.backGate.gain, still || this.hold ? 0 : 1, t, 0.06); to(this.mid.gain, still || this.hold ? 0 : 1, t, 0.06); } if (!this.ready || still) return;
    // een lus loopt alleen als hij te horen is, en stopt na twee stille seconden
    const loop = (k, v, rate = 1, pan = 0, back) => { if (!play) v = 0; let L = this.loops[k]; if (v > 0.002) { if (!L) L = this.loops[k] = new Loop(this, k, t); L.idle = 0; } else if (!L) return; else if ((L.idle += dt) > 2) { L.stop(t); delete this.loops[k]; return; } L.set(v, rate * this.tp, pan, back, t); };
    for (let i = this.later.length; i--; ) { const o = this.later[i]; if ((o.t -= dt * slow) <= 0) { this.later.splice(i, 1); this.play(o.n, o.o); } }

    // eigen motor
    const e = this.engine(p, dt, scene, race, false); if (!this.own || this.own.type !== p.type) { this.own?.stop(t); this.own = new Voice(this, p.type, true); }
    const me = race.replay ? this.spot(...p.p) : null, by = me ? Math.min(1, me.v * 1.3) : 1; // in de herhaling staat de camera langs de baan en hoor je de wagen van daar
    this.own.set(e, p.wrecked ? 0 : by * (scene === 'menu' ? 0.10 : 0.27 * (0.62 + 0.38 * e.load) * (p.boosting ? 1.12 : 1)), me ? me.pan : 0, me ? me.back : 0.12, this.tp, 3800 + 9000 * e.load, t);
    // de drie dichtstbijzijnde tegenstanders, met dopplereffect
    const near = []; for (const c of race.cars) if (c !== p) { const d = Math.hypot(c.p[0] - cam.position.x, c.p[1] - cam.position.y, c.p[2] - cam.position.z); if (play && !c.wrecked && d < 95) near.push([d * (this.rivals.has(c) ? 0.85 : 1), c]); } near.sort((a, b) => a[0] - b[0]); near.length = Math.min(3, near.length); const keep = new Set(near.map((n) => n[1])); for (const [c, v] of this.rivals) if (!keep.has(c)) { v.stop(t); this.rivals.delete(c); }
    let flame = null; for (const c of keep) { let v = this.rivals.get(c); if (!v) this.rivals.set(c, (v = new Voice(this, c.type, false))); const q = this.spot(...c.p), m = cam.position, lv = p.wrecked ? [0, 0, 0] : p.v, vr = ((c.v[0] - lv[0]) * (c.p[0] - m.x) + (c.v[1] - lv[1]) * (c.p[1] - m.y) + (c.v[2] - lv[2]) * (c.p[2] - m.z)) / q.d, n = this.engine(c, dt, scene, race, true); if (c.boosting && !flame) flame = q; v.set(n, 0.32 * q.v * (0.5 + 0.5 * n.load), q.pan, q.back, clamp(340 / (340 + vr * 1.5), 0.75, 1.35) * this.tp, Math.max(900, 9000 * Math.exp(-q.d / 38)), t); }

    loop('vlam', flame ? 0.3 * flame.v : 0, 1, flame ? flame.pan : 0, flame ? flame.back : 0); // de brander van een tegenstander die vlakbij boost

    // ondergrond, wind en water
    const gr = (p.ground / 4) * by, slip = Math.max(...p.wheels.map((w) => w.slip)), wet = Math.min(1, p.inWater * 2), snow = race.world.track.look.snow, dry = clamp(1 - p.inMud * (snow ? 0.4 : 1.3) - wet), big = p.spec.tone, k = clamp(s / 42) * by;
    loop('grind', gr * dry * (0.04 * clamp(s / 3) + 0.21 * k ** 1.2) * (0.75 + 0.55 * p.kind) * (snow ? 0.75 : 1), (snow ? 0.72 : 1) * (0.62 + 0.5 * k) * big * (0.86 + 0.3 * p.kind)); loop('schuif', gr * dry * smooth(2.2, 9, slip) * 0.26 * clamp(s / 8), 0.75 + 0.35 * k); loop('modder', gr * smooth(0.12, 0.7, p.inMud) * (race.world.track.look.snow ? 0.16 : 0.38) * clamp(s / 14 + slip * 0.05), (0.7 + 0.5 * k + Math.min(0.25, slip * 0.03)) * big); loop('water', gr * wet * 0.42 * clamp(s / 12), 0.8 + 0.35 * k);
    { const w = race.world, m = cam.position; let f = w.spout, q = f && this.spot(f.x, f.y + 3, f.z), big = 1;
      // meer watervallen: hoor de dichtstbijzijnde plek van de luidste
      for (const o of w.spouts || []) { const u = clamp((m.x - o.x) * o.lx + (m.z - o.z) * o.lz, -o.half, o.half), a = this.spot(o.x + o.lx * u, o.y + 3, o.z + o.lz * u); if (!f || a.v * o.big > q.v * big) { f = o; q = a; big = o.big; } } this.hall = w.cave ? w.cave.cover(m.x, m.z) : 0; loop('oerwoud', w.track.look.lush ? 0.34 * (1 - 0.5 * k) : 0); loop('waterval', f && q.d < 90 * big ? 0.5 * big * q.v ** 0.7 : 0, 0.62 - 0.06 * (big - 1), f ? q.pan : 0, f ? q.back : 0); } // sfeer van het bos, en de waterval als je in de buurt bent
    { // branding: een laag geruis dat aanzwelt met elke golf die breekt, vanaf de kant van de zee
      const w = race.world, d = w.coast ? w.coast.d(cam.position.x, cam.position.z) : 999, q = d < 220 && this.spot(cam.position.x, 0, w.coast.shore(cam.position.x) + 14), up = d < 220 ? clamp(0.55 + w.coast.water(cam.position.x, cam.position.z + d, w.clock) * 1.1, 0.35, 1.1) : 0; loop('branding', d < 220 ? 0.5 * up * (1 - 0.45 * k) / (1 + (Math.max(0, d) / 45) ** 1.7) : 0, 0.85 + 0.2 * up, q ? q.pan * 0.7 : 0, q ? Math.max(0.15, q.back * 0.8) : 0); }
    { // publiek: zachter geroezemoes, gejuich als je hard voorbij komt of springt; helikopter: de dichtstbijzijnde
      const c = show?.cheer(cam.position), m = c && this.spot(c.s.x, c.s.y + 1.5, c.s.z), up = clamp(0.3 + s / 40 + (p.air > 0.3 ? 0.5 : 0)); this.joy = lerp(this.joy ?? 0, up, 1 - Math.exp(-dt * 3)); loop('publiek', c ? (0.34 * (0.35 + 0.65 * this.joy)) / (1 + (c.d / 22) ** 1.6) : 0, 0.94 + 0.1 * this.joy, m ? m.pan : 0, m ? m.back : 0);
      let h = null, hd = 1e9; for (const o of show?.heli || []) { const a = this.spot(...o.h.p); if (a.d < hd) { hd = a.d; h = [a, o.h]; } } if (h) { const [a, o] = h, vr = ((o.v[0] - p.v[0]) * (o.p[0] - cam.position.x) + (o.v[2] - p.v[2]) * (o.p[2] - cam.position.z)) / a.d; loop('rotor', 0.42 / (1 + (a.d / 26) ** 1.8), clamp(340 / (340 + vr), 0.85, 1.18), a.pan, a.back); } else loop('rotor', 0); }
    { const st = this.storm || 0; const calm = (race.replay ? 0 : p.wake) * 0.65; /* in iemands slipstream valt de rijwind weg, en hij komt terug zodra je uitwijkt */ loop('wind', (snow ? 0.07 : 0) + 0.22 * k ** 2 * (1 - calm) * (gr ? 0.75 : 1.25) + 0.30 * st + 0.05 * (this.rain || 0), 0.7 + 0.6 * k * (1 - st * 0.5) * (1 - calm * 0.4) + 0.12 * st * Math.sin(t * 0.7)); } loop('regen', 0.34 * (this.rain || 0) * (scene === 'menu' ? 0.6 : 1), 0.94 + 0.12 * k); /* in de storm waait het ook als je stilstaat */ 
    { // boost: een gasbrander. Bij te veel hitte slaat hij over in een strakke blauwe vlam, met een vloeiende overgang
      const hot = smooth(0.72, 0.95, p.heat); loop('boost', p.boosting ? (0.25 + 0.09 * p.heat) * by * (1 - 0.2 * hot) : 0, 0.86 + 0.34 * p.heat, /* hitte perst de vlam hoger en harder: zo loopt de spanning op */ me ? me.pan : 0); loop('brander', p.boosting ? 0.19 * hot * by : 0, 0.85 + 0.25 * p.heat, me ? me.pan : 0);
      if (p.boosting && !this.boosted) this.play('ontsteek', { v: 0.55 * by, echo: 0.15 }); if (!p.boosting && this.boosted && !p.wrecked) this.play('doof', { v: 0.4 * by }); this.boosted = p.boosting; }
    { // afkoelen: stoom van heet metaal. Water op een hete motor sist fel, rijwind geeft alleen een zacht gesis na
      const sd = dt * slow, fall = sd > 0.001 ? clamp(((this.heat ?? p.heat) - p.heat) / sd, 0, 2) : 0; if (sd > 0.001) { this.heat = p.heat; this.fall = lerp(this.fall || 0, fall, 1 - Math.exp(-sd * 10)); } const douse = Math.max(wet, smooth(0.15, 0.6, this.fall || 0), p.boosting ? 0 : clamp(p.inMud) * 0.35), glow = p.wrecked ? 0 : smooth(0.03, 0.5, p.heat);
      if (douse > 0.3 && !this.doused && glow > 0.1 && !((this.sisT || 0) > t)) { this.sisT = t + 1.2; this.play('sis', { v: (0.25 + 0.55 * glow) * by * Math.min(1, douse * 1.5) }); } this.doused = douse > 0.2; { /* de dichtstbijzijnde geiser die spuit */ let v = 0, q = null; for (const g of race.world.geysers?.list || []) { const d = Math.hypot(g.x - cam.position.x, g.z - cam.position.z); if (d > 190) continue; const a = this.spot(g.x, g.y + 3, g.z), w = (0.25 + 0.75 * race.world.geysers.power(g, race.time)) * a.v * (d < 190 ? 1 - d / 200 : 0) * (race.world.geysers.power(g, race.time) > 0.02 ? 1 : 0.25); if (w > v) { v = w; q = a; } } loop('geiser', v * 0.55, 0.72, q ? q.pan : 0, q ? q.back : 0); } loop('stoom', by * glow * (0.42 * douse + (p.boosting ? 0 : 0.045)), 0.86 + 0.2 * p.heat); }
    // tikken en dreunen van de vering over losse hobbels
    this.bumpT = (this.bumpT || 0) - dt * slow; if (e.comp && dt > 0) { let b = 0; p.wheels.forEach((w, i) => { if (w.ground) b = Math.max(b, (w.comp - e.comp[i]) / Math.max(dt * slow, 0.004)); }); if (play && b > 1.5 && this.bumpT <= 0 && !p.wrecked) { this.play('land' + pick(2), { v: Math.min(0.3, (b - 1.5) * 0.11), rate: 1.45 * big }); this.bumpT = 0.11; } } e.comp = p.wheels.map((w) => w.comp);
    // een wagen die het water in duikt; brand en schurend staal van het dichtstbijzijnde wrak
    let wr = null, wd = 70; for (const c of race.cars) { const st = this.state.get(c), d = c === p && !me ? 6 : Math.hypot(c.p[0] - cam.position.x, c.p[2] - cam.position.z); if (st) { const w = c.inWater > 0.06; if (w && !st.wet && Math.abs(c.speed) > 5) this.play('plons', { v: clamp(Math.abs(c.speed) / 26) * 0.9, at: [...c.p] }); st.wet = w; } if ((c.wrecked || c.u[1] < 0.2) && d < wd) { wd = d; wr = c; } }
    if (wr) { const q = this.spot(...wr.p), ws = Math.hypot(...wr.v), low = wr.p[1] - race.world.height(wr.p[0], wr.p[2]) < 1.5; loop('vuur', wr.wrecked ? 0.75 * q.v : 0, 1, q.pan, q.back); loop('schraap', low ? 0.5 * q.v * clamp((ws - 2) / 16) : 0, 0.7 + 0.4 * clamp(ws / 30), q.pan, q.back); } else { loop('vuur', p.near > 0.02 ? 0.30 * p.near : 0, 0.55); /* dof gebrom van lava in de buurt */ loop('schraap', 0); }
  }

  // ---- muziek ----
  // Delen worden op de tel aan elkaar geplakt. De laatste ronde schakelt op de maat door naar de finale.
  cue(name, at, loop = false) { const b = this.buf[name]; if (!b) return null; const c = this.ctx, n = c.createBufferSource(), g = c.createGain(); n.buffer = b; n.connect(g); g.connect(this.musLp); n.onended = () => g.disconnect(); n.start(at); const o = { name, n, g, at, end: at + PARTS[name].len, loop }; this.list = this.list.filter((x) => x.end + 2 > c.currentTime); this.list.push(o); return (this.part = o); }
  hush(at, tc = 0.02) { for (const o of this.list) if (o.end > at - 0.05) { o.g.gain.cancelScheduledValues(at); o.g.gain.setTargetAtTime(0, at, tc); try { o.n.stop(at + tc * 8); } catch { /* al gestopt */ } } this.list = []; this.part = null; }
  music(race, t) {
    const sc = this.scene, p = race.player, last = race.laps - 1, now = t + 0.04; to(this.musLp.frequency, sc === 'pause' ? 650 : p.wrecked && sc === 'race' ? 480 : 18000, t, p.wrecked ? 0.12 : 0.3); to(this.musDuck.gain, sc === 'pause' ? 0.45 : sc === 'menu' || sc === 'done' ? 0.62 : p.wrecked ? 0.32 : 0.42, t, 0.08); if (sc === 'pause') { if (this.part && t > this.part.end - 0.7) this.next(race); return; }
    if (sc === 'race' && race !== this.race && this.buf.opbouw) { this.race = race; this.step = 0; this.fin = false; this.end_ = false; this.hush(now, 0.05); if (race.time < 0) { const at = Math.max(now, t - race.time - PARTS.opbouw.len); this.cue('opbouw', at); } }
    if (sc === 'race' && p.finished && !this.end_) { this.end_ = true; const q = BAR / 4, at = this.part ? this.part.at + Math.ceil((now - this.part.at) / q) * q : now; this.hush(at); this.cue(p.pos === 1 ? 'winst' : 'verlies', at); }
    if (sc === 'race' && !this.end_ && !this.fin && p.lap >= last && this.part && this.buf.finale) { this.fin = true; this.step = 0; const o = this.part, at = o.at + Math.ceil((now + 0.05 - o.at) / (2 * BAR)) * 2 * BAR; if (at < o.end - 0.1) { this.hush(at); this.cue('finale', at); } }
    if (sc === 'menu' && this.part?.name !== 'menu' && this.buf.menu) { this.hush(now, 0.12); this.race = null; this.end_ = false; this.cue('menu', now + 0.25); }
    if (!this.part || t > this.part.end - 0.7) this.next(race);
  }
  next(race) {
    const t = this.ctx.currentTime, at = Math.max(t + 0.04, this.part ? this.part.end : 0); if (this.scene === 'menu' || this.end_) { this.cue('menu', at + (this.end_ && this.part?.name !== 'menu' ? 1 : 0)); return; } if (race !== this.race) return;
    const L = this.fin ? ['finale', 'refrein'] : ['couplet', 'refrein', 'couplet2', 'tussen', 'refrein', 'couplet2']; for (let i = 0; i < L.length; i++) { const n = L[this.step++ % L.length]; if (this.buf[n]) { this.cue(n, at); return; } }
  }
}
