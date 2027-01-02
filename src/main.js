import * as THREE from 'three';
import { buildWorld, bakeLight, SIZE } from './world.js';
import { SPECS } from './vehicle.js';
import { Race } from './race.js';
import { TRACKS, LAPS, cleanLaps } from './tracks.js';
import { MAX_RACERS, CUP_BOTS, LEVELS, cleanLevel } from './driver.js';
import { Cup, RACES, ROUNDS, POINTS, CUP_LAPS } from './cup.js';
import { Garage, MODELS, modelOf, botModels, stats } from './garage.js';
import { photo } from './photo.js';
import { loadPhotos } from './textures.js';
import { loadScan } from './scan.js';
import { loadPlants } from './flora.js';
import { bakeBounce } from './bounce.js';
import { makeTextures, bakeTextures, bakeMix, makeSky, lightNow, setLook, setReal, sunDir, flushSoil, showState, upload, U } from './shading.js';
import { buildLandscape } from './landscape.js';
import { Fleet } from './carmodels.js';
import { shed } from './reduce.js';
import { Particles, DUST, MUD, FIRE, SPARK, SMOKE, WATER, SHEET, SILT, MIST, CLOUD, BLUE, SOFT } from './effects.js';
import { Tracks } from './treads.js';
import { Spectacle } from './spectacle.js';
import { Intro, INTRO, COUNT } from './intro.js';
import { Recorder, Replay, highlights } from './replay.js';
import { Blast } from './blast.js';
import { Weather } from './weather.js';
import { Sand } from './sand.js';
import { LIGHTS, cleanLight, lightName } from './light.js';
import { Lamps } from './lamps.js';
import { Rain, Thunder } from './rain.js';
import { Slip } from './slip.js';
import { Post } from './post.js';
import { Lens } from './lens.js';
import { HeatView, HOT } from './heatbar.js';
import { MUD as CLOD, WET, thrown } from './drops.js';
import { Sound } from './audio.js';
import { Input, padHelp } from './input.js';
import { Look, room } from './look.js';
import { PadMenu } from './padmenu.js';
import { Pace, Rhythm } from './pace.js';
import { FIELDS, MP4K, SettingsPanel, changes, complete, kept, live as heard, readOwn, withOwn } from './settings.js';
import { BotPanel, readBots, botTypes } from './bots.js';
import { Lobby } from './lobby.js';
import { cleanName } from './net.js';
import { installButton, keepOffline, refreshOnReturn } from './app.js';
import { warm } from './warm.js';
import { clamp, lerp, smooth } from './noise.js';

const $ = (i) => document.getElementById(i), params = new URLSearchParams(location.search), TEST = params.has('test');
const store = { get(k) { try { return localStorage.getItem('dustbreak.' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('dustbreak.' + k, v); } catch { /* privémodus */ } } };
const mobile = matchMedia('(pointer:coarse)').matches && !matchMedia('(pointer:fine)').matches;
const QUAL = {
  // mp = doel in miljoen beeldpunten, view = zichtafstand voor klein spul, lod = afstand waarop terrein grover wordt
  laag: { label: 'laag', mp: 0.33, msaa: 0, shadow: 512, box: 22, parts: 650, flakes: 260, tex: 256, sky: 1024, lod: 0.5, view: 0.6, high: false, lite: true, rate: 0.5 },
  midden: { label: 'midden', mp: 0.55, msaa: 0, shadow: 1024, box: 28, parts: 1200, flakes: 520, tex: 512, sky: 1536, lod: 0.8, view: 0.8, high: false, lite: true, rate: 0.75 },
  hoog: { label: 'hoog', mp: 2.1, msaa: 4, shadow: 2048, box: 42, parts: 2200, flakes: 1400, tex: 512, sky: 3072, lod: 1.5, view: 1.4, high: true, lite: false, rate: 1 },
};
// film: scherper beeld, bewegingsonscherpte per wagen, diepteschaduw en zonlicht in het stof. Op een telefoon lichter dan op een computer.
QUAL.film = { ...(mobile ? { ...QUAL.midden, mp: 1.3, shadow: 2048, lod: 1.2, fine: true } : QUAL.hoog), label: 'film', film: true };
const qName = QUAL[params.get('q')] ? params.get('q') : QUAL[store.get('q')] ? store.get('q') : 'film';
// eigen aanpassingen boven op de gekozen stand. q verandert mee als de speler iets kiest; ?q= in het adres laat de aanpassingen weg
let preset = qName, own = params.has('q') ? {} : readOwn(store.get('beeld')), stale = false; const q = withOwn(complete(QUAL[qName]), own);
const tick = () => new Promise((r) => setTimeout(r, 0)), prog = (p, m) => { $('bar').style.width = p * 100 + '%'; if (m) $('loadmsg').textContent = m; };

let renderer, scene, camera, post, world, race, weather, sand, fleet, parts, tracks, land, show, sun, blast = new Blast(), sound = new Sound(), input = new Input();
let mode = store.get('mode') === 'cup' || TRACKS[store.get('mode')] ? store.get('mode') : 'ravijn', cup = Cup.load(store.get('cup')), sky, lidUp = null, building = false, bots = clamp(parseInt(store.get('bots') ?? CUP_BOTS, 10) || 0, 0, MAX_RACERS - 1), botCars = readBots(store.get('botcars')), botPanel = null; // mode = een baan of 'cup'
let ownLaps = cleanLaps(store.get('ronden')); // zelf gekozen aantal ronden voor vrij rijden en de eigen kamer, 0 = nog niets gekozen: dan het aantal dat bij de baan hoort
const lapsOn = (id) => ownLaps || TRACKS[id].laps, laps = () => (online?.plan ? online.plan.laps : mode === 'cup' ? CUP_LAPS : lapsOn(mode)), rounds = (n) => `${n} ${n === 1 ? 'ronde' : 'ronden'}`;
function setLaps(n) { ownLaps = cleanLaps(n); store.set('ronden', ownLaps); }
let level = cleanLevel(store.get('niveau')); // hoe goed de bots rijden, voor vrij rijden, het toernooi en de eigen kamer
function setLevel(k) { level = cleanLevel(k); store.set('niveau', level); if (race && !race.net) race.level = level; }
// Het menu: thuis kies je een spelmodus. vrij = losse race in je eentje, samen = multiplayer (het scherm van lobby.js), cup = toernooi.
let part = 'home', lastPart = ['vrij', 'samen', 'cup'].includes(store.get('deel')) ? store.get('deel') : mode === 'cup' ? 'cup' : 'vrij', track = TRACKS[mode] ? mode : TRACKS[store.get('baan')] ? store.get('baan') : 'ravijn', from = 'vrij', turn = 0; // from = het deel waar het scherm met voertuigen ('wagen') vandaan openging, turn = hoe ver de speler de wagen daar heeft gedraaid; track = de baan voor vrij rijden, ook als mode op 'cup' staat
let rec = null, replay = null; // rec = opname van deze race, replay = de herhaling die nu speelt
let online = null, lobby = null, ranks = 0; // online = de kamer waar we in zitten, zie net.js
// garage = vrijgespeelde modellen. other = waarin je rijdt als de race van het kampioenschap jouw eigen keuze niet toelaat. botLook = modellen van de bots, vast zolang het spel open is.
const garage = Garage.load(store.get('garage')), stash = () => store.set('garage', garage.save()), botLook = botModels(MAX_RACERS); let other = '';
const rules = () => (mode === 'cup' && !online ? cup.types : null), ride = () => { const t = rules(); return !t || t.includes(type) ? type : t.includes(other) ? other : t[0]; }, mine = () => garage.model(ride());
const live = () => !!(race?.net && online && !online.closed); // een race met vrienden kan niet stilstaan
const trackId = () => (online ? online.track : mode === 'cup' ? cup.track : mode);
let ownLight = cleanLight(store.get('licht')), lamps, rain, thunder, slip; // eigen keuze voor licht en weer; in een kamer kiest de host, in het kampioenschap ligt het vast
const lightId = () => (online ? online.light : mode === 'cup' ? cup.light : ownLight), realId = (id) => (TRACKS[id].real ? `${TRACKS[id].look.peak || TRACKS[id].sky ? +q.air : ''}${+q.photo}${+q.bounce}${+(q.scan && !!TRACKS[id].real.rocks)}${+(q.flora && !!TRACKS[id].real.plants)}` : ''), current = () => world.id === trackId() && world.light === lightId() && world.real === realId(world.id), wet = () => LIGHTS[world.light].rain && !world.track.look.snow, aloft = () => !!(land?.lid?.full && land.lid.up), soaked = () => (wet() && !aloft()) || (weather?.gale && weather.here > 0.4); // aloft = boven een dicht wolkendek, daar schijnt de zon; soaked = het regent nu, door onweer of door de orkaan
let state = 'load', type = SPECS[store.get('car')] ? store.get('car') : 'pickup', camMode = 0, slow = 1, shake = 0, lens = null, flash = 0, menuT = 0, crashT = 0, bestLap = 0, lapStart = 0, lastLap = -1, msgT = 0, count = 9, carGroup, sat = 1, expo = 0.8, intro = null, film = null; // intro = filmische start, film = de camerastand ervan in dit beeld
const CRASH = 3.1, cam = { p: new THREE.Vector3(), t: new THREE.Vector3(), fov: 62, yaw: 0, near: 1 }, eyes = new Look(), v3 = new THREE.Vector3(), w3 = new THREE.Vector3(), mapCtx = $('map').getContext('2d'); let mapBg;

async function boot() {
  sound.load(); // rekent door in een worker terwijl de baan wordt gebouwd
  try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, depth: false, powerPreference: 'high-performance' }); } catch { return fail('Dit apparaat kan geen 3D tonen (WebGL 2 ontbreekt). Probeer een andere browser.'); }
  renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
  scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(60, 1, 0.15, 4000); scene.fog = new THREE.Fog(0xffffff, 1, 2);
  sun = new THREE.DirectionalLight(0xffffff, 1); sun.shadow.camera.near = 1; sun.shadow.camera.far = 220; setShadow(); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; scene.add(sun, sun.target); lamps = new Lamps(scene); rain = new Rain(scene); thunder = new Thunder(scene); slip = new Slip(scene);
  await document.fonts?.load('40px Anton').catch(() => {}); makeTextures(q.tex); await buildTrack(); post = new Post(renderer, q); lens = new Lens(); parts = new Particles(scene, PARTS * 0.6 | 0, false); parts.other = new Particles(post.softScene, PARTS, true); parts.limit(q.parts * 0.6 | 0, q.parts); sand = new Sand(scene, post.softScene, parts.other.mat); linkPost(); U.tRock.value.needsUpdate = true;
  prog(0.92, 'Motoren warmdraaien'); await tick(); newRace(); ui(); resize(); setState('menu'); heat(); frame(1 / 60); prog(1); await tick(); $('load').classList.add('off');
  input.pressed.clear(); if (!TEST) { requestAnimationFrame(loop); keepOffline(); refreshOnReturn(() => state === 'menu'); } else window.ready = true;
}
// Een baan opbouwen. Staat er al een, dan maakt die eerst plaats: vormen meteen, materialen pas na afloop, zodat de shaders blijven staan.
async function buildTrack() {
  const old = land, was = show; prog(0.05, 'Baan uithakken'); await tick(); if (old) { parts.clear(); if (carGroup) clearCars(); old.clear(); was.clear(); }
  const light = lightId(), L = LIGHTS[light]; world = buildWorld(trackId()); bestLap = +store.get(world.track.best) || 0; setLook(world.track, scene, light, q.air); sunAxes(); sun.color.setRGB(...(L.color ?? world.track.look.sun ?? [1.0, 0.70, 0.41])); prog(0.35, 'Zonlicht berekenen'); await tick();
  for (const p of bakeLight(world, light)) { prog(0.35 + p * 0.25); await tick(); }
  world.real = realId(world.id); let pair = null; // foto's en weerkaatst licht, op banen die daarvoor gemaakt zijn
  if (world.track.real) { if (q.bounce) for (const p of bakeBounce(world, world.track.look)) { prog(0.6 + p * 0.02); await tick(); } if (q.photo) { prog(0.62, 'Foto\'s van rots en grond laden'); pair = await loadPhotos(world.track.real.photos, q.tex * 2, q.high); } }
  let scan = null; if (q.scan && world.track.real?.rocks) { prog(0.62, 'Rotsen uitladen'); await tick(); scan = await loadScan(world.track.real.rocks, q.high ? 1024 : 512, q.high); }
  const plants = q.flora && world.track.real?.plants ? await loadPlants(world.track.real.plants, q.high || q.fine ? 2048 : 1024, q.high, q.label !== 'laag') : null;
  setReal(pair, world); prog(0.62, 'Zand en rots mengen'); await tick(); bakeTextures(world); upload(renderer); morphed = false; bakeMix(renderer); prog(0.75, 'Lucht schilderen'); await tick();
  sky?.dispose(); sky = makeSky(renderer, q.sky, light); lidUp = null; scene.environment = sky.env; scene.environmentIntensity = L.env; scene.add(sky.dome);
  prog(0.82, 'Stenen neerleggen'); await tick(); land = buildLandscape(world, scene, q, scan, plants); land.lid?.volume.puffs?.shoot(renderer, land.lid.volume.banks); if (post) linkPost(); show = new Spectacle(world, scene, q, land.culler); drawMap(); old?.dispose(); was?.dispose();
}
// Wisselen van baan met het laadscherm ervoor. go = daarna meteen starten.
async function toTrack(go = false) {
  // stale = andere beeldstand gekozen: texturen en stenen horen daar ook bij, dus opnieuw laden, maar niet midden in een kamer
  if (building) return; if (stale && !go && !online) return reload();
  if (!current()) { building = true; setState('load'); $('load').classList.remove('off'); try { await buildTrack(); } catch (e) { console.error(e); return fail('Laden mislukt: ' + e.message); } finally { building = false; } }
  newRace(); setState('menu'); menuUi(); heat(); frame(1 / 60); $('load').classList.add('off'); input.pressed.clear(); if (go) start(!TEST);
}
// Terug naar het menu zonder te laden: de baan die er staat blijft de achtergrond, `launch` laadt de juiste als dat nodig is
function toMenu() { if (building) return; if (part === 'wagen') part = from; if (stale) return reload(); newRace(); setState('menu'); menuUi(); input.pressed.clear(); }
function reload() { try { sessionStorage.setItem('dustbreak.deel', part); } catch { /* privémodus */ } location.reload(); } // daarna staat hetzelfde deel van het menu weer open
function openPart(p) {
  if (building) return; part = p; if (p !== 'home') { store.set('deel', lastPart = p); const m = p === 'cup' ? 'cup' : track; if (p === 'cup' && cup.done) newCup(); if (m !== mode) { mode = m; store.set('mode', m); newRace(); } }
  menuUi(); $('menu').scrollTop = 0; document.activeElement?.blur(); padMenu.seen.delete($('menu')); input.pressed.clear();
}
// Het voertuig kiezen: een eigen scherm met alleen jouw wagen, groot in beeld. In een kamer ligt het lobbyscherm eroverheen, dus dat gaat zolang dicht.
const showing = () => state === 'menu' && part === 'wagen'; // 's nachts staat de wagen dan lichter in beeld, met de lampen gedimd
function openGarage() { if (building || part === 'wagen') return; from = part; part = 'wagen'; turn = menuT = 0; if (online) lobby.hide(); sound.click(); showGarage(); }
function closeGarage() { if (building || part !== 'wagen') return; part = from; sound.click(); showGarage(); if (online) lobby.show(); else padMenu.seen.set($('menu'), $('auto')); }
function showGarage() { newRace(); menuUi(); $('menu').scrollTop = 0; document.activeElement?.blur(); padMenu.seen.delete($('menu')); input.pressed.clear(); }
function goBack() { if (part === 'wagen') closeGarage(); else if (part !== 'home') openPart('home'); }
function launch() { if (building) return; if (current()) return start(); sound.unlock(); goFull(); toTrack(true); } // volledig scherm mag alleen vlak na de tik, dus voor het laden
function fail(m) { $('loadmsg').textContent = m; document.querySelector('.bar').hidden = true; }

// Oude materialen gaan pas weg als de nieuwe wagens er staan, anders gooit three.js de shaders weg en moet hij ze meteen opnieuw vertalen
const worn = [], toss = () => { const live = new Set(); carGroup.traverse((o) => live.add(o.material)); for (const m of worn.splice(0)) if (!live.has(m)) m.dispose(); };
function scrap(group, f) { group.traverse((o) => { if (o.isMesh) worn.push(o.material); if (o.isInstancedMesh) o.dispose(); }); for (const o of [...f.w, f.jets.mesh]) o.geometry.dispose(); for (const v of f.views) v.free(); shed(f.ws.geometry); }
function clearCars() { scene.remove(carGroup); scrap(carGroup, fleet); tracks.g.dispose(); carGroup = null; }
function newRace() {
  if (replay) endReplay(false); document.body.classList.remove('cine'); shot = null; stopIntro(); if (carGroup) clearCars();
  carGroup = new THREE.Group(); scene.add(carGroup); const plan = online?.plan, alone = part === 'wagen'; /* dan hoeven er geen bots klaar te staan en wisselt het voertuig sneller */ race = plan ? new Race(world, type, plan.seed, plan.laps, null, plan.crew) : new Race(world, ride(), (Math.random() * 1e6) | 0, laps(), mode === 'cup' && !alone ? cup.grid() : null, null, alone ? 0 : mode === 'cup' ? CUP_BOTS : bots, mode === 'cup' ? cup.botTypes() : botTypes(botCars), { me: mine(), bots: botLook }); race.level = plan ? plan.level : level; $('field').textContent = `van ${race.cars.length}`; weather = new Weather(race); rec = new Recorder(race); blast.clear(); fleet = new Fleet(carGroup, race.cars, q); tracks = new Tracks(carGroup, race.cars, q.high ? 300 : 110);
  for (let i = 0; i < 90; i++) for (const c of race.cars) c.step(1 / 120); for (const c of race.cars) c.events.length = 0; slow = 1; crashT = 0; lens.clear(); count = 9; lapStart = 0; lastLap = -1; sat = 1; cam.yaw = Math.atan2(race.player.f[0], race.player.f[2]); cam.snap = true; if (plan) online.play.attach(race); drawTags(true); if (state !== 'load') { warm(renderer, post.main, scene, camera, sun, [carGroup], fleet.spare()); toss(); }
}
// Alles wat deze baan kan laten zien alvast naar de grafische chip, zodat er onderweg niets meer geladen wordt
function heat() { warm(renderer, post.main, scene, camera, sun, [scene], [...land.spare(), ...fleet.spare()]); if (world.track.storm) { warm(renderer, post.soft, post.softScene, camera, sun, [sand.veil]); warm(renderer, sand.raw, sand.low, camera, sun, [sand.low]); warm(renderer, sand.rt, sand.even, camera, sun, [sand.even]); } toss(); }
function setState(s) {
  state = s; const over = s === 'done'; $('preset').hidden = over; document.querySelector('#panel .vol').hidden = over; $('pagain').hidden = over || !!race?.net; $('preplay').hidden = !over; if (over) canReplay(); $('pmenu').textContent = race?.net ? 'Verlaat kamer' : 'Menu'; $('menu').hidden = s !== 'menu'; $('hud').hidden = !['race', 'pause', 'done', 'replay'].includes(s); $('replay').hidden = s !== 'replay'; $('panel').hidden = !(s === 'pause' || s === 'done'); $('touch').hidden = !(s === 'race' && (input.touch || mobile)); document.body.classList.toggle('touch', input.touch || mobile); document.body.classList.toggle('race', s === 'race');
  if (s === 'race') input.begin(mobile || input.touch);
}
// Filmische start. Overslaan kan met een tik of een toets, en wie minder beweging wil, krijgt meteen het aftellen.
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
function startIntro() { intro = new Intro(race); race.time = -INTRO; fleet.cine = true; $('ttrack').textContent = world.track.name; $('tinfo').textContent = (world.light === 'dag' ? '' : lightName(world.light, world.track) + ', ') + (mode === 'cup' && !online ? `Race ${cup.round + 1} van ${ROUNDS.length}: ${low(cup.race.name)}` : `${race.cars.length > 1 ? `${race.cars.length} rijders` : 'Alleen op de baan'}, ${rounds(race.laps)}`); $('skip').textContent = input.pad && input.last === 'pad' ? `${padBtn.boost}: overslaan` : mobile || input.touch ? 'Tik om over te slaan' : 'Spatie: overslaan'; $('title').hidden = false; $('title').className = ''; document.body.classList.add('cine', 'intro'); }
function stopIntro(cut = false) { if (!intro) return; intro = film = null; fleet.cine = false; const me = fleet.views[race.player.id]; me.crew.look = null; $('title').hidden = true; document.body.classList.remove('cine', 'intro'); if (cut && !live()) race.time = -COUNT; cam.snap = true; input.pressed.clear(); }
function start(long = !TEST) { sound.unlock(); if (race.time > -4 || race.player.type !== ride() || race.player.model !== mine() || race.laps !== laps()) newRace(); race.time = -COUNT; menuT = 0; cam.snap = true; if (long === true && !calm) startIntro(); setState('race'); goFull(); }
function goFull() { if (mobile && !TEST && !matchMedia('(display-mode:fullscreen)').matches) { const d = document.documentElement; d.requestFullscreen?.({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {}); } }
const low = (t) => t[0].toLowerCase() + t.slice(1);
const canReset = () => race.time > 0 && !(race.player.wrecked && crashT > CRASH - 0.5) && !race.player.finished;
function reset() { if (canReset()) { race.respawn(race.player); say('Terug op de baan', 0.9); } }
function pause() { if (state === 'race') { setState('pause'); $('ptitle').textContent = 'Pauze'; $('plist').replaceChildren(); $('preset').disabled = !canReset(); $('pnote').textContent = live() ? 'De race gaat door terwijl dit menu open is.' : ''; $('pgo').textContent = 'Verder'; } else if (state === 'pause') { sound.unlock(); setState('race'); } }
const fmt = (t) => { t = Math.max(0, t); const m = Math.floor(t / 60); return `${m}:${(t - m * 60).toFixed(1).padStart(4, '0')}`; };
function rows(list) { $('plist').replaceChildren(...list.map(([me, ...t]) => { const li = document.createElement('li'); li.className = me ? 'me' : ''; t.forEach((x, i) => { const e = document.createElement(i ? 'span' : 'i'); e.textContent = x; li.append(e); }); return li; })); }
const rankRows = () => { rows(race.order.map((c, i) => [c.isPlayer, i + 1, `${c.name}, ${c.spec.kind.toLowerCase()}`, c.finished ? fmt(c.finished) : 'onderweg'])); if (race.net) canReplay(); if (race.net) $('pgo').textContent = !live() ? 'Menu' : online.host && race.cars.some((c) => c.human && !c.finished) ? 'Stop voor iedereen' : 'Naar de kamer'; };
function results() {
  $('prize').hidden = true; clips = highlights(rec); setState('done'); const p = race.player, best = bestLap ? `Snelste ronde: ${fmt(bestLap)}` : ''; $('ptitle').textContent = p.pos === 1 ? 'Gewonnen' : `Plaats ${p.pos}`;
  if (mode !== 'cup' || race.net) { rankRows(); if (race.net) { ranks = 1; $('pnote').textContent = best; return; } $('pnote').textContent = best; $('pgo').textContent = 'Nog een race'; return; }
  // kampioenschap: punten van deze race en de nieuwe stand
  const goal = cup.prize(garage), won = cup.finish(race.order.map((c) => c.name), garage); store.set('cup', cup.save()); if (won.length) { stash(); reveal(won); } const st = cup.standings(), me = st.findIndex((x) => x.name === 'Jij') + 1; rows(st.map((x, i) => [x.name === 'Jij', i + 1, x.name, `+${x.won}`, `${x.points} ${x.points === 1 ? 'punt' : 'punten'}`]));
  if (cup.done) { $('ptitle').textContent = me === 1 ? 'Kampioen!' : `Plaats ${me} in de eindstand`; $('pnote').textContent = me === 1 ? `Je wint het kampioenschap met ${st[0].points} punten.` : `${st[0].name} wint het kampioenschap. Jij werd ${p.pos}e in de laatste race.`; $('pgo').textContent = 'Nieuw kampioenschap'; }
  else { $('pnote').textContent = `Race ${cup.round} van ${ROUNDS.length} gereden. Hierna: ${low(cup.race.name)}, ${TRACKS[cup.track].name}.`; $('pgo').textContent = 'Volgende race'; }
  if (goal && !won.length && goal.kind !== 'stil') $('pnote').textContent += goal.kind === 'bekend' ? ` De ${goal.item.name} blijft nog op slot.` : ' De verrassing is blijven liggen.';
}
// Nieuw in de garage: de uitslag staat er meteen, het portret komt een tel later
function reveal(won) {
  const box = $('prize'), pics = $('prizepic'); pics.replaceChildren(); $('prizename').textContent = won.map((m) => m.name).join(' en '); $('prizeinfo').textContent = won.length > 1 ? 'Twee nieuwe modellen in je garage' : `Nieuw model in je garage: ${low(SPECS[won[0].type].kind)}`; box.hidden = false;
  setTimeout(() => { for (const m of won) try { pics.append(photo(renderer, scene, world, q, m, (g, f) => scrap(g, f))); } catch (e) { console.error(e); } toss(); }, TEST ? 0 : 60);
}
// ---------- herhaling ----------
// Na een race met vrienden pas als iedereen binnen is, want zolang rekent dit toestel nog mee
let clips = [], fade = 0; const canReplay = () => { $('preplay').disabled = !clips.length || (live() && race.cars.some((c) => c.human && !c.finished)); };
function startReplay() {
  if (replay || !clips.length || $('preplay').disabled) return; for (const e of [parts, blast]) e.clear(); replay = new Replay(rec, clips); replay.views = fleet.views.map((v) => [v.mud, v.dust, v.wet.value]); race = replay.race; crashT = 0; flash = shake = 0; lens.clear(); shot = null; msgT = 0; $('msg').classList.remove('on');
  fleet.views.forEach((v, i) => { v.car = race.cars[i]; }); fleet.cine = true; tracks.follow(race.cars); $('rskip').textContent = input.pad && input.last === 'pad' ? `${padBtn.boost}: volgende, ${padBtn.handrem}: stop` : mobile || input.touch ? 'Tik voor de volgende' : 'Spatie: volgende'; document.body.classList.add('cine'); setState('replay'); nextClip(0);
}
// Volgend moment klaarzetten achter een zwart beeld: deuken van toen terug, en een seconde vooraf laten lopen zodat er al stof hangt
function nextClip(i) {
  if (i >= replay.clips.length) return endReplay(); const R = replay.load(i), c = R.clip, t0 = Math.max(rec.start, c.from - 1.2); race = R.race; sound.hold = true; sound.later.length = 0; parts.clear(); land.lid?.volume.reset(); blast.clear(); R.seek(t0);
  film = R.dir.view(c.from, camera.aspect); camera.position.set(...film.p); camera.lookAt(...film.t); camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert(); land.culler.update(camera, film);
  const near = (g) => Math.hypot(g.p[0] - race.player.p[0], g.p[2] - race.player.p[2]) < 160; race.cars.forEach((g, id) => { const l = near(g) ? R.scars(id, t0) : [], to = R.t; fleet.views[id].restore(l, (t) => { R.t = t; g.wreckAt = null; R.pose(g, 0); }, R.mud(id)); R.t = to; g.wreckAt = l.length && l[l.length - 1].e.t === 'wreck' ? l[l.length - 1].T : g.wreckAt; R.pose(g, 0); });
  weather.r = R.storm; if (weather.gale) world.gale = R.storm; const n = Math.ceil((c.from - t0) * 24); for (let k = 0; k < n; k++) { const dt = (c.from - t0) / n; U.uTime.value += dt; R.step(dt); spray(dt); land.lid?.volume.update(race.cars, race.player, camera.position, U.uTime.value, dt); blast.update(dt, parts, camera.position, q.blast ? q.rate * post.fx : 0, () => true); show.effects(dt, race, { parts, sound, fleet, say, bang }); } shake = flash = 0; sound.hold = false; sound.later.length = 0;
  $('rtitle').textContent = c.title; $('rsub').textContent = c.sub; $('rnr').textContent = `Herhaling ${i + 1} van ${R.clips.length}`; fade = 1;
}
function endReplay(back = true) {
  lens.clear();
  const R = replay; if (!R) return; replay = null; film = null; race = R.real; R.close(); fleet.cine = false; cam.snap = true; slow = 1; sound.hold = false; sound.later.length = 0; parts.clear(); land.lid?.volume.reset(); blast.clear(); $('fade').style.opacity = 0; document.body.classList.remove('cine'); input.pressed.clear();
  if (!back) return; R.t = rec.end; fleet.views.forEach((v, i) => { const g = R.cars[i], c = race.cars[i]; v.car = g; v.restore(R.scars(i, rec.end), (t) => { R.t = t; g.wreckAt = null; R.pose(g, 0); }, R.views[i]); v.car = c; }); tracks.follow(race.cars); if (race.net) { ranks = 1; rankRows(); } setState('done');
}
function runReplay(dt) {
  if (input.hit('Escape')) { endReplay(); return 0; } if (['Space', 'Enter', 'ArrowRight'].some((k) => input.hit(k))) replay.skip = true;
  const out = replay.skip || replay.done; fade = clamp(fade + (out ? dt / 0.22 : -dt / 0.35)); if (out && fade >= 1) { replay.skip = false; nextClip(replay.i + 1); if (!replay) return 0; } $('fade').style.opacity = fade.toFixed(3);
  slow = replay.speed(); const sd = replay.done ? 0 : dt * slow; U.uTime.value += sd; if (sd) replay.step(sd); film = replay.view(camera.aspect); weather.r = replay.storm; if (weather.gale) world.gale = replay.storm; spray(sd); blast.update(sd, parts, camera.position, q.blast ? q.rate * post.fx : 0, (x, y, z) => land.culler.inView(x, y, z, 14)); weather.gusts(sd, parts, camera.position, race.player, q.rate); shake = Math.min(0.6, Math.max(shake, show.effects(sd, race, { parts, sound, fleet, say, bang }))); tracks.update(world); return sd;
}
function newCup() { cup = Cup.fresh(); store.set('cup', cup.save()); }
// Keuzes in het hoofdmenu: waar je rijdt (een baan of het kampioenschap) en waarmee
function setBots(n) { if (building) return; bots = clamp(n, 0, MAX_RACERS - 1); store.set('bots', bots); sound.click(); newRace(); menuUi(); }
// ---------- samen racen ----------
async function syncTrack() { // de host koos een andere baan: laden en melden dat we klaar zijn
  if (!online || online.play || building) return; const r = online; if (!current()) { await toTrack(); if (online === r) syncTrack(); } else if (r.me.track !== world.id || r.me.light !== world.light) r.loaded(world.id, world.light);
}
async function startOnline() { const r = online; if (!current()) { await toTrack(); if (online !== r || !r.play) return; } if (part === 'wagen') part = from; menuUi(); lobby.hide(); newRace(); sound.unlock(); if (!calm && race.time < -COUNT - 2) { startIntro(); race.time = race.net.time(); } setState('race'); }
function toLobby() { newRace(); setState('menu'); lobby.show(); syncTrack(); }
function leaveOnline() { const r = online; online = null; r?.play?.detach(); if (r && !r.closed) r.leave(); lobby.room = null; lobby.hide(); toMenu(); }
function makeLobby() {
  lobby = new Lobby($('lobby'), {
    name: () => cleanName(store.get('naam') || 'Racer'), setName: (t) => store.set('naam', t), type: () => type, model: () => garage.model(type), garage: openGarage, bots: () => bots, botCars: () => botPanel.show(), track: () => (mode === 'cup' ? world.id : mode), light: () => ownLight, laps: lapsOn, setLaps: (n) => { setLaps(n); menuUi(); }, level: () => level, setLevel: (k) => { setLevel(k); menuUi(); }, lead: (INTRO + 1) * 1000,
    tap: () => { sound.unlock(); goFull(); }, opened: (r) => { online = r; r.types = () => botTypes(botCars); r.models = () => botLook; r.windy = () => q.gale !== false; }, left: () => { if (!online) return; online = null; toMenu(); },
    events: { change: () => { if (!online) return; if (!online.play && ['race', 'pause', 'done', 'replay'].includes(state)) toLobby(); else syncTrack(); }, start: () => startOnline(), left: (n) => { if (state === 'race') say(`${n} is weg`, 1.6); }, gone: () => { if (['race', 'pause', 'done'].includes(state)) { say('Host is weg', 2); if (state === 'done') rankRows(); } else lobby.fail('De host heeft de kamer gesloten.'); } },
  });
  let turned = false; botPanel = new BotPanel($('botpanel'), { list: () => botCars, count: () => (online ? online.seats : bots), set: (l) => { botCars = l; turned = true; store.set('botcars', JSON.stringify(l)); }, close: () => { input.pressed.clear(); if (turned && state === 'menu' && !online) newRace(); turned = false; } }); $('botcars').onclick = () => botPanel.show();
  $('samen').onclick = () => { if (building) return; store.set('deel', lastPart = 'samen'); menuUi(); sound.click(); lobby.show(); }; const code = params.get('kamer'); if (code) { history.replaceState(null, '', location.pathname); lobby.show(code); }
  // Staat het spel op de achtergrond, dan tekent de browser niets meer. De race met vrienden rekent dan zo goed mogelijk door.
  let t0 = 0; setInterval(() => { const t = performance.now(); if (document.hidden && live()) { const s = Math.min(1.5, (t - t0) / 1000), n = Math.ceil(s * 60); race.player.input.gas = 0; for (let i = 0; i < n; i++) race.step(s / n); for (const c of race.cars) c.events.length = Math.min(c.events.length, 8); } t0 = t; if (online && !race.net) online.tick(); if (state === 'done' && (race.net || mode !== 'cup') && ++ranks % 2 === 0) rankRows(); /* wie nog rijdt krijgt zijn tijd zodra hij binnen is */ }, 250);
}
// Namen boven de wagens van vrienden
let tags = []; const tagV = new THREE.Vector3();
function drawTags(fresh = false) {
  if (fresh) { tags = race.net ? race.cars.filter((c) => c.human && !c.isPlayer).map((c) => { const b = document.createElement('b'); b.textContent = c.name; b.hidden = true; return [c, b]; }) : []; $('tags').replaceChildren(...tags.map((x) => x[1])); return; }
  for (const [c, b] of tags) { tagV.set(c.p[0], c.p[1] + 1.9 * c.spec.view.big, c.p[2]); const d = tagV.distanceTo(camera.position), on = state === 'race' && d < 160 && land.culler.inView(...c.p, 4) && (d < 40 || land.culler.seesAt(c.p[0], c.p[2])); tagV.project(camera); b.hidden = !on || tagV.z > 1; if (!b.hidden) b.style.transform = `translate(${((tagV.x + 1) / 2) * innerWidth}px,${((1 - tagV.y) / 2) * innerHeight}px) translate(-50%,-100%)`; }
}
// Een rij knoppen waarvan er een gekozen is
const pick = (box, list, cur, on, shut = () => false) => $(box).replaceChildren(...list.map(([k, name, sub]) => { const b = document.createElement('button'), n = document.createElement('b'), t = document.createElement('span'); n.textContent = name; t.textContent = sub; b.append(n, t); b.disabled = shut(k); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', k === cur); b.onclick = () => { if ((k !== cur || (box === 'where' && !current())) && !building) { on(k); menuUi(); $(box).querySelector('[aria-checked=true]').focus(); } }; return b; }));
function garageUi() {
  const t = rules(), k = ride(), m = modelOf(k, mine()), fresh = (type) => MODELS[type].some((x) => garage.fresh.has(x.id)), drive = () => { online?.setType(ride(), mine()); newRace(); sound.rev(); };
  pick('cars', Object.entries(SPECS).map(([id, s]) => [id, s.name, fresh(id) ? 'Nieuw' : s.kind]), k, (id) => { if (t && !t.includes(type)) other = id; else { type = id; store.set('car', id); } drive(); }, (id) => !!t && !t.includes(id));
  pick('models', MODELS[k].map((x) => (garage.has(x) ? [x.model, x.name, garage.fresh.has(x.id) ? 'Nieuw' : x.model ? 'Vrijgespeeld' : 'Standaard'] : [x.model, '?', 'Op slot'])), m.model, (n) => { garage.choose(k, n); stash(); drive(); }, (n) => !garage.has(modelOf(k, n)));
  $('wnaam').textContent = m.name; $('wsoort').textContent = SPECS[k].kind; $('desc').textContent = m.desc; $('wnote').textContent = t ? `Deze race: ${low(cup.race.name)}.` : '';
  $('stats').replaceChildren(...stats(k).flatMap(([name, v]) => { const a = document.createElement('dt'), b = document.createElement('dd'), i = document.createElement('i'); a.textContent = name; i.style.width = `${Math.round(v * 100)}%`; b.setAttribute('aria-label', `${Math.round(v * 10)} van 10`); b.append(i); return [a, b]; }));
}
function menuUi() {
  const st = cup.standings(), me = st.findIndex((x) => x.name === 'Jij'), on = part === 'cup', home = part === 'home', box = part === 'wagen';
  $('home').hidden = !home; $('setup').hidden = home || box; $('terug').hidden = home; $('wagen').hidden = !box; $('mtitle').textContent = home ? 'Dustbreak' : box ? 'Voertuig' : on ? 'Toernooi' : 'Vrij rijden'; for (const k of ['vrij', 'samen', 'cup']) $(k).classList.toggle('last', k === lastPart);
  $('cupinfo').textContent = cup.round && !cup.done ? `Kampioenschap, race ${cup.round + 1} van ${ROUNDS.length}. Je staat ${me + 1}e.` : `Kampioenschap van ${ROUNDS.length} races, met prijzen.`; if (home) return; if (box) return garageUi();
  $('where').hidden = on; $('bots').classList.toggle('cup', on); $('rounds').hidden = !on; $('botn').textContent = bots; $('botmin').disabled = bots <= 0; $('botplus').disabled = bots >= MAX_RACERS - 1;
  if (!on) pick('where', Object.entries(TRACKS).map(([k, t]) => [k, t.name, rounds(lapsOn(k))]), mode, (k) => { mode = track = k; store.set('mode', k); store.set('baan', k); sound.click(); toTrack(); });
  else $('rounds').replaceChildren(...RACES.map((r, i) => { const l = document.createElement('li'), n = document.createElement('b'), t = document.createElement('span'), pos = cup.log[i] ? cup.log[i].indexOf('Jij') : -1; n.textContent = TRACKS[r.track].name; t.textContent = pos >= 0 ? `${pos + 1}e, ${POINTS[pos]} ${POINTS[pos] === 1 ? 'punt' : 'punten'}` : r.name; l.append(n, t); if (pos >= 0) l.className = 'af'; if (i === cup.round) l.setAttribute('aria-current', 'step'); return l; }));
  { const m = modelOf(ride(), mine()); $('autonaam').textContent = m.name; $('autosoort').textContent = garage.fresh.size ? 'Nieuw model' : SPECS[m.type].kind; }
  $('light').replaceChildren(...Object.keys(LIGHTS).map((k) => new Option(lightName(k, TRACKS[track]), k, false, k === ownLight)));
  $('niveau').replaceChildren(...Object.entries(LEVELS).map(([k, v]) => new Option(v.label, k, false, k === level)));
  $('laps').replaceChildren(...LAPS.map((n) => new Option(n, n, false, n === lapsOn(track))));
  const goal = on && cup.prize(garage), hint = !goal || goal.kind === 'stil' ? '' : goal.kind === 'bekend' ? ` Win en de ${goal.item.name} is van jou.` : ' Er is iets te winnen. Eindig bij de eerste drie.';
  $('wdesc').textContent = !on ? TRACKS[mode].desc : `${cup.race.name}, ${TRACKS[cup.track].name}, ${lightName(cup.light, TRACKS[cup.track]).toLowerCase()}.${cup.round ? ` Je staat ${me + 1}e met ${st[me].points} ${st[me].points === 1 ? 'punt' : 'punten'}.` : ''}${hint}`;
  $('start').textContent = on ? `Start race ${cup.round + 1}` : 'Start race'; $('cupnew').hidden = !on || !cup.round;
}
function ui() {
  let p = ''; try { p = sessionStorage.getItem('dustbreak.deel'); sessionStorage.removeItem('dustbreak.deel'); } catch { /* privémodus */ } if (p === (mode === 'cup' ? 'cup' : 'vrij')) part = p;
  store.set('cup', cup.save()); menuUi(); makeLobby(); // opslaan, zodat de prijzen niet wisselen bij herladen
  panel = new SettingsPanel($('opts'), { presets: Object.fromEntries(Object.entries(QUAL).map(([k, v]) => [k, v.label[0].toUpperCase() + v.label.slice(1)])), get: () => ({ q, own, preset }), onPreset: (k) => { preset = k; own = kept(own); store.set('q', k); stale = k !== qName; choose(); }, onPick: (k, n) => { own = { ...own, [k]: n }; choose(); }, onClose: () => { input.pressed.clear(); if (stale && state === 'menu' && !online) reload(); else if (state === 'menu' && !online && world.real !== realId(world.id)) toTrack(); } });
  for (const b of document.querySelectorAll('.beeld')) b.onclick = () => { speakers(); panel.show(); }; sound.stereo = q.stereo; navigator.mediaDevices?.addEventListener?.('devicechange', () => speakers()); qualLabel();
  installButton($('inst'), (t) => { $('hnote').textContent = t; });
  $('botmin').onclick = () => setBots(bots - 1); $('botplus').onclick = () => setBots(bots + 1);
  $('light').onchange = (e) => { if (building) return; ownLight = cleanLight(e.target.value); store.set('licht', ownLight); e.target.blur(); sound.click(); toTrack(); };
  $('laps').onchange = (e) => { setLaps(e.target.value); sound.click(); menuUi(); };
  $('niveau').onchange = (e) => { setLevel(e.target.value); sound.click(); menuUi(); };
  $('fpsb').onclick = showFps; if (store.get('fps')) showFps();
  // focus loslaten en toetsen wissen, anders drukt de spatiebalk (handrem) of Enter dezelfde knop nog eens in
  const on = (id, f) => { $(id).onclick = () => { $(id).blur(); f(); input.pressed.clear(); }; }, again = () => { newRace(); start(false); }, next = () => { if (race.net) { if (live()) online.back(); else leaveOnline(); } else if (mode === 'cup') { if (cup.done) newCup(); toTrack(true); } else again(); };
  on('preplay', startReplay); on('rstop', () => endReplay()); $('replay').addEventListener('pointerdown', (e) => { if (replay && !e.target.closest('button') && fade < 0.5) replay.skip = true; });
  on('cupnew', () => { newCup(); toMenu(); });
  $('vrij').onclick = () => { sound.click(); openPart('vrij'); }; $('cup').onclick = () => { sound.click(); openPart('cup'); }; on('terug', goBack); $('auto').onclick = openGarage; on('klaar', closeGarage); dragCar();
  on('start', launch); addEventListener('pointerdown', () => { if (intro && state === 'race' && race.time > 0.5 - INTRO) stopIntro(true); }); on('pause', pause); on('reset', reset); on('pgo', () => (state === 'pause' ? pause() : next())); on('pagain', again); on('preset', () => { pause(); reset(); }); on('pmenu', () => { if (race.net) return leaveOnline(); if (mode === 'cup' && cup.done) newCup(); toMenu(); }); on('pfps', showFps);
  sound.muted = !!store.get('stil'); const snd = document.querySelectorAll('.snd'); for (const b of snd) b.onclick = () => { b.blur(); mute(); input.pressed.clear(); }; soundLabel();
  const vols = document.querySelectorAll('[data-vol]'); for (const k of Object.keys(sound.vol)) { const v = store.get('vol.' + k); if (v !== null && v !== '' && v >= 0 && v <= 1) sound.vol[k] = +v; }
  for (const i of vols) { const k = i.dataset.vol; i.value = sound.vol[k] * 100; i.oninput = () => { if (sound.muted) mute(); for (const o of vols) if (o.dataset.vol === k) o.value = i.value; sound.volume(k, i.value / 100); store.set('vol.' + k, i.value / 100); }; i.onchange = () => { if (k === 'effecten') sound.play('klap0', { v: 0.6, ui: true }); }; }
  for (const n of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(n, () => sound.unlock(), { passive: true }); // geluid mag pas na een tik of toets
  addEventListener('resize', resize); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (state === 'race') pause(); sound.ctx?.suspend(); } else sound.unlock(); });
}
// Over het beeld vegen draait om de wagen heen
function dragCar() {
  const m = $('menu'); let id = null, x = 0; m.addEventListener('pointerdown', (e) => { if (part === 'wagen' && !e.target.closest('button')) { id = e.pointerId; x = e.clientX; } });
  addEventListener('pointermove', (e) => { if (e.pointerId === id) { turn -= (e.clientX - x) * 0.009; x = e.clientX; } }); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => { if (e.pointerId === id) id = null; });
}
function soundLabel() { for (const b of document.querySelectorAll('.snd')) b.textContent = `Geluid: ${sound.muted ? 'uit' : 'aan'}`; }
function mute() { sound.mute(!sound.muted); store.set('stil', sound.muted ? '1' : ''); soundLabel(); }
function showFps() { $('fps').hidden = !$('fps').hidden; store.set('fps', $('fps').hidden ? '' : '1'); for (const b of ['fpsb', 'pfps']) $(b).textContent = $('fps').hidden ? 'Toon fps' : 'Verberg fps'; }
// Het canvas houdt zijn maat; alleen het 3D-beeld wordt kleiner bij slim opschalen of als de tempobewaker ingrijpt.
function resize() { const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, Math.sqrt(((q.uhd ? MP4K : q.mp) * 1e6) / (w * h))); const c = renderer.domElement; if (c.width !== Math.floor(w * pr) || c.height !== Math.floor(h * pr)) { renderer.setPixelRatio(1); renderer.setSize(w * pr, h * pr, false); } /* zelfde maat opnieuw zetten wist het canvas */ post.size(w * pr, h * pr, q.up * pace.level.k); post.fx = pace.level.fx; lens.size(w * pr, h * pr, q.high); camera.aspect = w / h; camera.updateProjectionMatrix(); }
// ---------- beeldinstellingen, meteen toegepast ----------
const PARTS = 2200; let panel = null;
function setShadow() { const s = sun.shadow, S = s.camera, on = q.shadow > 0; if (sun.castShadow !== on) sun.castShadow = on; if (on && s.mapSize.x !== q.shadow) { s.mapSize.set(q.shadow, q.shadow); s.map?.dispose(); s.map = null; } S.left = S.bottom = -q.box; S.right = S.top = q.box; S.updateProjectionMatrix(); }
function linkPost() { post.look(world.track.look); post.softMats = [parts.other.mat, ...(land.lid?.mats || [])]; if (land.lid) post.softScene.add(land.lid.soft); post.sand = sand; post.softScene.add(SOFT.group); }
function qualLabel() { const t = `Beeld: ${QUAL[preset].label}${changes(own) ? ', aangepast' : ''}`; for (const b of document.querySelectorAll('.beeld')) b.textContent = t; }
function choose() {
  store.set('beeld', JSON.stringify(own)); const was = { ...q }, to = withOwn(complete(QUAL[preset]), own); for (const k of FIELDS) q[k] = to[k]; const diff = (...k) => k.some((x) => q[x] !== was[x]);
  if (diff('shadow', 'box')) setShadow(); if (diff('parts')) parts.limit(q.parts * 0.6 | 0, q.parts); if (diff('lod', 'fine', 'view', 'flakes', 'ash', 'fume', 'cloud', 'mist', 'steam')) land.detail(q);
  if (Post.kind(q) !== post.made) { const old = post; post = new Post(renderer, q); post.softScene.add(...old.softScene.children); linkPost(); old.dispose(); }
  speakers(); pace.reset(); rhythm.reset(); resize(); qualLabel();
}
// stereo of 5.1, en wat het nu is voor in het instellingenscherm
function speakers() { sound.stereo = q.stereo; if (sound.ctx) sound.route(); heard.sound = !sound.ctx ? '' : sound.six ? 'Nu: 5.1' : sound.wide ? 'Nu: stereo' : 'Nu: stereo, want dit apparaat biedt geen zes kanalen aan'; }
let morphed = false; // laten we het landschap van na de klap zien?
function drawMap() { const c = document.createElement('canvas'); c.width = c.height = 220; const x = c.getContext('2d'), m = (v) => (v / SIZE + 0.5) * 240 - 10; x.lineJoin = 'round'; const sh = world.shift; if (sh) { x.fillStyle = morphed ? '#d8d2c030' : '#1f8fa6b0'; x.beginPath(); x.ellipse(m(sh.x), m(sh.z), sh.rx * 0.235, sh.rz * 0.235, 0, 0, 7); x.fill(); } /* oude weg weg, nieuwe erbij na de klap */ if (world.coast) { x.fillStyle = '#1b5a6eb0'; x.beginPath(); x.moveTo(-9, 240); for (let i = -540; i <= 540; i += 30) x.lineTo(m(i), m(world.coast.shore(i))); x.lineTo(240, 240); x.fill(); } for (const [w, col] of [[9, '#150b06aa'], [4, '#f2e4c8']]) for (const R of [...world.branches.filter((R) => R !== sh?.neu || morphed), world.main]) { x.strokeStyle = col; x.lineWidth = w * (R === world.main ? 1 : R.path ? 0.5 : 0.7); x.beginPath(); for (let i = 0, up = true; i < R.n; i += 3) { if (morphed && R === sh.old && i >= sh.a && i <= sh.b) { up = true; continue; } x[up ? 'moveTo' : 'lineTo'](m(R.x[i]), m(R.z[i])); up = false; } if (R.closed && !morphed) x.closePath(); x.stroke(); } drawFinish(x, m); mapBg = c; }
function drawFinish(x, m) { // geblokte streep over de weg met een vlag ernaast, op de plek met de meeste ruimte; zit in de achtergrond, dus kost niets per beeld
  const M = world.main, a = m(M.x[0]), b = m(M.z[0]), dots = [...world.branches, M].flatMap((R) => Array.from({ length: Math.ceil(R.n / 4) }, (_, i) => [m(R.x[i * 4]), m(R.z[i * 4])])), blocks = (X, Y, nx, ny, s) => { for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { x.fillStyle = (i + j) % 2 ? '#150b06' : '#fff'; x.fillRect(X + i * s, Y + j * s, s, s); } };
  x.save(); x.translate(a, b); x.rotate(Math.atan2(M.tz[0], M.tx[0])); x.fillStyle = '#150b06'; x.fillRect(-6, -14, 12, 28); blocks(-4, -12, 2, 6, 4); x.restore();
  for (const e of [-12, 0, 12]) dots.push([a + M.tz[0] * e, b - M.tx[0] * e]); let best = -1e9, fx = a, fy = b;
  for (let d = 24; d <= 60; d += 6) for (let k = 0; k < 24; k++) { const t = k * Math.PI / 12, u = a + Math.cos(t) * d, v = b + Math.sin(t) * d; if (u < 19 || u > 201 || v < 20 || v > 199) continue; let room = 5, over = 0; for (const [p, q] of dots) { const g = Math.hypot(Math.max(0, Math.abs(p - u) - 17), Math.max(0, Math.abs(q - v) - 18)); if (g < 4) over += 4 - g; room = Math.min(room, g); } room -= over + d * 0.1; if (room > best) { best = room; fx = u; fy = v; } }
  x.fillStyle = '#150b06'; x.fillRect(fx - 17, fy - 18, 34, 25); x.fillRect(fx - 17, fy - 18, 7, 37); blocks(fx - 11, fy - 15, 4, 3, 6.3); x.fillStyle = '#fff'; x.fillRect(fx - 15, fy - 16, 3, 33);
}
const mapXY = (x, z) => [(x / SIZE + 0.5) * 240 - 10, (z / SIZE + 0.5) * 240 - 10];
function say(t, d = 1.2) { if (replay) return; $('msg').textContent = t; $('msg').classList.add('on'); msgT = d; }

// Laag groen gaat plat onder de vier wagens die het dichtst bij de camera rijden
function flatten() {
  if (!world.track.look.lush) return; const cp = camera.position, l = race.cars.map((c) => [Math.hypot(c.p[0] - cp.x, c.p[2] - cp.z), c]).sort((a, b) => a[0] - b[0]);
  U.uPush.value.forEach((v, i) => { if (!l[i]) return void v.set(1e5, 1e5, 1, 0); const c = l[i][1]; v.set(c.p[0], c.p[2], c.spec.box[2] * 0.75 + 0.9, clamp(1.4 - (c.p[1] - world.height(c.p[0], c.p[2])) * 0.5)); });
}
// Spatten op de camera als er dichtbij iets neerkomt of ontploft
function splat(c, kind, n, far, size = 1) { const d = Math.hypot(c.p[0] - camera.position.x, c.p[1] - camera.position.y, c.p[2] - camera.position.z); if (d < far) lens.burst(kind, Math.round(n * q.lens * (1 - (d / far) ** 2)), size); }
// Een klap met vuur: zwaar of gewoon, naar de instelling
function bang(c, k) { splat(c, CLOD, 16 * k, 20, 0.7); if (q.blast) blast.boom(parts, ...c.p, c.v, k, q.rate, world.height(c.p[0], c.p[2])); else parts.boom(...c.p, c.v, k); }
const under = () => (world.flight ? +(land.lid.full && (land.lid.up || land.lid.k > 0.3)) : world.cave ? world.cave.cover(camera.position.x, camera.position.z) : 0); // in de grot regent het niet
// Een wagen rijdt door een watergordijn: een klap water om hem heen, en op het glas als je zelf rijdt
function curtain(c, id, dist) {
  const on = world.sprayAt(c.p[0], c.p[2]) > 2, was = c.under; c.under = on; if (!on || was || was === undefined || Math.abs(c.speed) < 3 || dist > 90) return;
  sound.play('plons', { v: 0.8, at: [...c.p] }); fleet.views[id].wet.value = 1; if (c.isPlayer && q.lens && state !== 'menu') lens.burst(1, Math.round(22 * q.lens), 1.3);
  const R = () => Math.random() - 0.5, B = c.spec.box; for (let i = 0, n = 34 * q.rate; i < n; i++) { const a = Math.random() * 6.28; parts.add(i % 3 ? WATER : MIST, c.p[0] + Math.cos(a) * B[0], c.p[1] + 0.3 + Math.random() * 1.4, c.p[2] + Math.sin(a) * B[2], c.v[0] * 0.45 + Math.cos(a) * 4 + R() * 2, 1.5 + Math.random() * 4, c.v[2] * 0.45 + Math.sin(a) * 4 + R() * 2, 0.5 + Math.random() * 0.5, i % 3 ? 0.35 : 0.9, i % 3 ? 2.2 : 3); }
}
// Door het wolkendek: het licht, de nevel en de lucht horen bij de kant waar de camera is
function cross(l) { l.look(camera, land.culler); if (l.up !== lidUp) { lidUp = l.up; scene.environment = sky.side(l.up); } }
// Wie door een wolk vliegt, sleurt er een stuk van mee (de grote sleep staat in volume.js). Hier: hoeveel wolk er nog om de wagen hangt, en de losse deeltjes: plukken die over motorkap, dak en flanken likken en van de hoeken afwaaien.
function shroud(c, dt, dist, rate) {
  const inside = land.lid.at(c.p) > 0.35, was = c.cloud || 0; c.cloud = inside ? Math.min(1, was + dt * 9) : Math.max(0, was - dt / 3.0); if (c.leap) c.cloudy = c.leap; else if (c.cloud <= 0) c.cloudy = null; else if (inside && !c.cloudy) c.cloudy = world.flight.nearest(c.p[0], c.p[2]); // ook in de herhaling, waar niemand echt springt
  if (c.isPlayer && inside && !c.inCloud && c.cloudy && state !== 'menu') { sound.play('wolk', { v: 0.9 }); if (q.lens) lens.burst(1, Math.round(14 * q.lens), 0.6); } const out = c.inCloud && !inside; c.inCloud = inside; if (!rate || !c.cloudy || c.wrecked || (was <= 0 && !inside) || !q.cloud) return;
  const R = () => Math.random() - 0.5, B = c.spec.box, many = [0, 0.45, 0.75, 1][q.cloud] * (dist < 35 ? 1 : dist < 90 ? 0.5 : 0.2) * (inside ? 0.35 : 1), k = c.cloud, sp = c.v, at = (l, h, f) => [0, 1, 2].map((i) => c.p[i] + c.x[i] * l * B[0] + c.u[i] * (c.spec.cy + h * B[1]) + c.f[i] * f * B[2]), some = (n) => (n | 0) + (Math.random() < n % 1 ? 1 : 0), size = 0.75 + 0.3 * c.spec.view.big;
  for (let n = some(dt * 90 * rate * many * k); n > 0; n--) { if (inside && c.isPlayer && !film && Math.random() < 0.5) continue; const s = Math.random() < 0.5 ? -1 : 1, roof = Math.random() < 0.45, g = 0.84 + Math.random() * 0.12; parts.add(CLOUD, ...at(roof ? R() * 1.9 : s * 1.1, roof ? 1.1 : R() * 1.7, R() * 2.1), sp[0] * g + R() * 1.4, sp[1] * g + R(), sp[2] * g + R() * 1.4, 0.35 + Math.random() * 0.4, 0.28 * size, (0.9 + Math.random() * 0.7) * size); } // likt over de koets
  for (const s of [-1, 1]) for (let n = some(dt * 34 * rate * many * k ** 0.5); n > 0; n--) { const e = Math.random() * dt; parts.add(CLOUD, ...at(s * 1.05, 0.3, -1).map((v, i) => v - sp[i] * e), sp[0] * 0.30 + R() * 0.7, sp[1] * 0.30, sp[2] * 0.30 + R() * 0.7, 1.0 + Math.random() * 0.7, 0.28 * size, (1.0 + Math.random() * 0.5) * size); } // slierten van de hoeken
  for (const w of c.wheels) if (!w.twin) for (let n = some(dt * 14 * rate * many * k); n > 0; n--) parts.add(CLOUD, w.px + R() * 0.3, w.py + R() * 0.5, w.pz + R() * 0.3, sp[0] * 0.66 + R() * 2, sp[1] * 0.66 + R() * 2, sp[2] * 0.66 + R() * 2, 0.45 + Math.random() * 0.4, 0.22 * size, 0.9 * size); // wervels uit de wielkasten
  if (out) for (let i = 0, n = (c.isPlayer && !film ? 12 : 30) * rate * many; i < n; i++) { const a = i / n * 6.28, f = 5 + Math.random() * 5; parts.add(CLOUD, ...at(Math.cos(a) * 1.6, 0, Math.sin(a) * 1.1), sp[0] * 0.45 + Math.cos(a) * f, sp[1] * 0.55 + Math.random() * 3, sp[2] * 0.45 + Math.sin(a) * f, 1.0 + Math.random() * 0.8, 0.9 * size, (2.8 + Math.random() * 1.8) * size); } // de krater waar je doorheen kwam
}
function spray(dt) {
  const R = () => Math.random() - 0.5, cp = camera.position; flatten();
  if (world.spout) { const s = world.spout, d = Math.hypot(s.x - cp.x, s.z - cp.z); if (d < 130 && land.culler.inView(s.x, s.y, s.z, 12) && Math.random() < dt * 26 * q.rate) { const a = R() * 9; parts.add(WATER, s.x + s.tx * a, s.y + 0.3, s.z + s.tz * a, R() * 3, 2.5 + Math.random() * 3, R() * 3, 1.0 + Math.random() * 0.5, 0.6, 2.8); } }
  race.cars.forEach((c, id) => {
    const dist = Math.hypot(c.p[0] - cp.x, c.p[2] - cp.z); const s = Math.abs(c.speed), cu = land.culler, seen = dist < 25 || (dist < 190 && cu.seesAt(c.p[0], c.p[2]) && cu.inView(c.p[0], c.p[1], c.p[2], 14)), rate = seen ? q.rate * post.fx * (crashT > 0 ? 0.55 : 1) * (dist < 50 ? 1 : 0.4) : 0; if (world.sprayAt) curtain(c, id, dist); if (world.flight) shroud(c, dt, dist, dist < 25 || (dist < 200 && cu.inView(c.p[0], c.p[1], c.p[2], 14)) ? q.rate * post.fx : 0);
    // zwaar beschadigd: rook uit de motorkap
    if (!c.wrecked && c.damage > 0.55 && seen && Math.random() < dt * 16 * (c.damage - 0.3) * q.rate) parts.add(SMOKE, c.p[0] + c.f[0] * 1.3 + R() * 0.4, c.p[1] + 0.7, c.p[2] + c.f[2] * 1.3 + R() * 0.4, c.v[0] * 0.55, 1.1, c.v[2] * 0.55, 1.1, 0.22, 1.3);
    // brandende brokstukken trekken een rookspoor
    if (seen) for (const o of fleet.views[id].debris) if (o.hot && o.t < 1.7 && Math.random() < dt * 40 * q.rate) { parts.add(SMOKE, o.p.x, o.p.y, o.p.z, o.v[0] * 0.2 + R(), 0.8, o.v[2] * 0.2 + R(), 1.1, 0.18, 1.0); if (o.t < 1) parts.add(FIRE, o.p.x, o.p.y, o.p.z, o.v[0] * 0.4, 0.8, o.v[2] * 0.4, 0.28, 0.12, 0.3); }
    // even later klapt de tank: een tweede, kleinere explosie
    if (c.wrecked > 0.7 && !c.second) { c.second = true; if (seen && c.why !== 'geramd' && c.why !== 'val') { bang(c, 0.55); c.v[1] += 3.2; fleet.views[id].shards(Math.round(8 * q.rate), c.p[0], c.p[1] + 0.5, c.p[2]); sound.boom2(c); if (c.isPlayer) { flash = Math.max(flash, 0.3); shake = Math.max(shake, 0.5); } } }
    if (c.wrecked && q.blast && q.rate > 0) blast.burn(c, ...c.p, c.spec.open ? 0.6 : 1); if (c.wrecked) { if (Math.random() < dt * 34 * rate) parts.add(SMOKE, c.p[0] + R(), c.p[1] + 0.5, c.p[2] + R(), c.v[0] * 0.3 + R(), 2.2, c.v[2] * 0.3 + R(), 1.8, 0.5, 2.8); if (Math.random() < dt * 40 * rate) parts.add(FIRE, c.p[0] + R(), c.p[1] + 0.4, c.p[2] + R(), c.v[0] * 0.5, 1.5, c.v[2] * 0.5, 0.45, 0.4, 0.9); }
    if (c.wrecked < 0.02) c.wheels.forEach((w) => {
      if (!w.ground || w.twin) return;
      if (w.water > 0.04) { // opspattend water: vellen en druppels die opzij en naar achteren wegslaan, met een dunne nevel erachter. Van een modderige wagen komt het bruin af.
        const V = fleet.views[id], v = Math.min(1, s / 24), side = Math.sign(w.x) || (Math.random() < 0.5 ? 1 : -1), deep = Math.min(1, w.water * 5), n = dt * rate * deep * v, sz = 0.75 + 0.25 * c.spec.dust, kind = () => (Math.random() < V.silt * 0.85 ? SILT : SHEET);
        const jet = (out, up, back, size, life) => { const a = side * out; parts.add(kind(), w.px + c.x[0] * side * 0.12 + R() * 0.25, w.py + 0.10, w.pz + c.x[2] * side * 0.12 + R() * 0.25, c.v[0] * back + c.x[0] * a + R() * 1.6, up, c.v[2] * back + c.x[2] * a + R() * 1.6, life, size * 0.45 * sz, size * sz); };
        if (Math.random() < n * 58) jet((2.2 + Math.random() * 3.6) * v, 2.0 + Math.random() * 3.6 * v, 0.62, 0.18 + Math.random() * 0.36, 0.55 + Math.random() * 0.35); if (Math.random() < n * 80) jet((1.5 + Math.random() * 5.5) * v, 2.5 + Math.random() * 5.5 * v, 0.5, 0.02 + Math.random() ** 2 * 0.07, 0.8);
        if (!(w.splashed > race.time - 0.5) && s > 5) for (let i = 0, m = 12 * rate * v; i < m; i++) jet((1 + Math.random() * 6) * v, 2.5 + Math.random() * 5 * v, 0.55 + Math.random() * 0.45, 0.16 + Math.random() * 0.42, 0.6 + Math.random() * 0.35); w.splashed = race.time; // de klap bij het inrijden
        if (Math.random() < n * 22) { const a = side * (1.5 + Math.random() * 3) * v; parts.add(MIST, w.px, w.py + 0.2, w.pz, c.v[0] * 0.45 + c.x[0] * a + R() * 2, 1.6 + Math.random() * 3 * v, c.v[2] * 0.45 + c.x[2] * a + R() * 2, 0.7 + Math.random() * 0.4, 0.3, 1.4 + Math.random() * 1.2); } return;
      }
      const k = Math.min(1, s / 26) + w.slip * 0.10; if (k < 0.12) return; const dry = 1 - smooth(0.2, 0.6, w.mud), damp = world.coast && w.py < 0.8, soort = lerp(1.35, 0.3, smooth(0.2, 0.85, c.kind)); // los zand stuift, rots nauwelijks
      if (Math.random() < dt * rate * dry * soort * (world.track.land.dust ?? 1) * (soaked() || damp ? 0.05 : 1) * (1 - w.carry * 0.8) * (w.front ? 5 : 15) * Math.min(1.8, k)) { const z = 1.0 + Math.min(1, k) * 2.1; parts.add(DUST, w.px + R() * 0.4 - c.f[0] * 0.4, w.py + 0.18, w.pz + R() * 0.4 - c.f[2] * 0.4, c.v[0] * 0.34 + R() * 2.2 + Math.sign(w.x) * c.x[0] * 1.1, 0.6 + Math.random() * 1.9 * k, c.v[2] * 0.34 + R() * 2.2 + Math.sign(w.x) * c.x[2] * 1.1, 1.5 + Math.random() * 2.3, 0.4, z * c.spec.dust); }
      if ((soaked() || damp) && dist < 90 && Math.random() < dt * rate * (w.front ? 7 : 16) * Math.min(1, k)) parts.add(WATER, w.px + R() * 0.3 - c.f[0] * 0.4, w.py + 0.12, w.pz + R() * 0.3 - c.f[2] * 0.4, c.v[0] * 0.5 + R() * 1.6, 1.2 + Math.random() * 2.2 * k, c.v[2] * 0.5 + R() * 1.6, 0.5 + Math.random() * 0.4, 0.16, 0.9 + k * 0.8); // nevel achter de wielen op een natte baan
      if (dry > 0.5 && w.carry > 0.08 && Math.random() < dt * rate * 22 * k * w.carry) parts.add(MUD, w.px, w.py + 0.3, w.pz, c.v[0] * 0.6 + R() * 3 - c.f[0] * 2, 2 + Math.random() * 4.5, c.v[2] * 0.6 + R() * 3 - c.f[2] * 2, 0.9, 0.04 + Math.random() * 0.08, 0.05); // kluiten van de banden, ook na de modder
      if (Math.random() < dt * rate * (w.front ? 5 : 13) * (c.kind > 0.52 && c.kind < 0.8 ? 1.9 : 1) * k * dry) parts.add(MUD, w.px, w.py + 0.12, w.pz, c.v[0] * 0.45 + R() * 4 - c.f[0] * 3, 2 + Math.random() * 4 * Math.min(1, k), c.v[2] * 0.45 + R() * 4 - c.f[2] * 3, 0.7, 0.02 + Math.random() * 0.035, 0.015);
      if (w.mud > 0.25 && Math.random() < dt * rate * (55 + w.whirl * 4) * k * w.mud) { const a = Math.sign(w.x) * (1.5 + Math.random() * 3.6); parts.add(MUD, w.px, w.py + 0.15, w.pz, c.v[0] * 0.55 + c.x[0] * a + R() * 2, 2.2 + Math.random() * 5.2 * Math.min(1, k), c.v[2] * 0.55 + c.x[2] * a + R() * 2, 1.0, 0.04 + Math.random() ** 2 * 0.14, 0.06 + Math.random() ** 2 * 0.15); }
    });
    if (c.inLava > 0.02 && !c.wrecked) for (const w of c.wheels) if (w.ground && !w.twin && w.lava > 0.2 && Math.random() < dt * rate * 40) { parts.add(SPARK, w.px + R() * 0.5, w.py + 0.1, w.pz + R() * 0.5, c.v[0] * 0.5 + R() * 6, 2 + Math.random() * 5, c.v[2] * 0.5 + R() * 6, 0.5 + Math.random() * 0.5, 0.03, 0.01); if (Math.random() < 0.5) parts.add(FIRE, w.px, w.py + 0.15, w.pz, c.v[0] * 0.6 + R() * 2, 1.5 + Math.random() * 2, c.v[2] * 0.6 + R() * 2, 0.35, 0.25, 0.7); if (Math.random() < 0.3) parts.add(SMOKE, w.px, w.py + 0.4, w.pz, c.v[0] * 0.4, 1.6, c.v[2] * 0.4, 1.2, 0.3, 1.8); } // spetters en vlammen onder de wielen in de lava
    { const V = fleet.views[id]; if (V.drip > 0 && !c.wrecked && dist < 40) for (let m = dt * rate * 46 * Math.min(1, V.drip), i = 0; i < m; i++) if (Math.random() < m - i) { // straaltjes langs dorpels en bumpers
      const b = c.spec.box, end = Math.random() < 0.4, l = end ? R() * 1.7 * b[0] : (Math.random() < 0.5 ? 1 : -1) * b[0] * 0.92, f = end ? -b[2] * 0.98 : R() * 1.5 * b[2], h = c.spec.cy - b[1] * (0.35 + Math.random() * 0.4); parts.add(Math.random() < V.silt + 0.2 ? SILT : SHEET, c.p[0] + c.x[0] * l + c.u[0] * h + c.f[0] * f, c.p[1] + c.x[1] * l + c.u[1] * h + c.f[1] * f, c.p[2] + c.x[2] * l + c.u[2] * h + c.f[2] * f, c.v[0] * 0.93, Math.min(0, c.v[1]) - 0.2, c.v[2] * 0.93, 0.5, 0.012 + Math.random() * 0.016, 0.014); } } // nadruipen na een diepe plas
    if (c.boosting && dist < 60 && Math.random() < dt * (14 + 30 * fleet.views[id].hot) * rate) { const V = fleet.views[id]; V.mouth(Math.random() * V.exhaust.length | 0, v3, w3); parts.add(V.hot > 0.2 ? BLUE : SPARK, v3.x, v3.y, v3.z, c.v[0] * 0.9 + w3.x * 5 + R() * 2, c.v[1] * 0.9 + w3.y * 5 + R() * 2, c.v[2] * 0.9 + w3.z * 5 + R() * 2, 0.16 + Math.random() * 0.2, 0.012, 0); } // losse vonken uit de pijp; de steekvlam zelf staat in jets.js
    for (const e of c.events) {
      if (e.t === 'land') { const n = Math.min(26, 8 + e.a * 16) * q.rate * (soaked() ? 0.5 : 1); for (let i = 0; i < n; i++) { const w = c.wheels[i & 3], a = Math.random() * 6.28, f = 2 + Math.random() * 4; parts.add(w.mud > 0.4 ? MUD : soaked() ? WATER : DUST, w.px, w.py + 0.2, w.pz, c.v[0] * 0.5 + Math.cos(a) * f, 0.6 + Math.random() * (w.mud > 0.4 ? 5 : 1.6), c.v[2] * 0.5 + Math.sin(a) * f, 0.9 + Math.random() * 1.2, w.mud > 0.4 ? 0.1 : 0.4, w.mud > 0.4 ? 0.15 : soaked() ? 1.4 : 2.4); } const wm = c.wheels.reduce((m, w) => Math.max(m, w.mud), 0); if (c.inWater > 0.2) splat(c, WET, 10 + e.a * 14, 13); else if (wm > 0.4) splat(c, CLOD, 6 + e.a * 10, 13); if (dist < 40) { sound.land(c, e.a); if (c.isPlayer) shake = Math.max(shake, Math.min(0.4, e.a * 0.26)); } }
      if (e.t === 'hoos') { for (let i = 0, n = 26 * q.rate; i < n; i++) { const a = Math.random() * 6.28; parts.add(i & 1 ? MIST : WATER, c.p[0] + Math.cos(a) * 2, c.p[1] - 0.5 + Math.random() * 2, c.p[2] + Math.sin(a) * 2, c.v[0] - Math.sin(a) * 9, 3 + Math.random() * 7, c.v[2] + Math.cos(a) * 9, 0.7 + Math.random() * 0.6, 0.5, 2); } splat(c, WET, 30, 15); if (c.isPlayer) { say('Gegrepen door de waterhoos', 1.6); shake = Math.max(shake, 0.6); } } // opgetild
      if (e.t === 'geiser') { for (let i = 0, n = 30 * q.rate; i < n; i++) { const a = Math.random() * 6.28; parts.add(i % 3 ? SHEET : MIST, c.p[0] + Math.cos(a) * 1.6, c.p[1] - 0.6, c.p[2] + Math.sin(a) * 1.6, c.v[0] * 0.5 + Math.cos(a) * 5, 6 + Math.random() * 9, c.v[2] * 0.5 + Math.sin(a) * 5, 0.8 + Math.random() * 0.7, i % 3 ? 0.10 : 0.6, i % 3 ? 0.3 : 2.4); } splat(c, WET, 30, 15); sound.play('sis', { v: c.isPlayer ? 0.8 : 0.5, at: [...c.p] }); if (c.isPlayer) { say('Opgetild door een geiser', 1.4); shake = Math.max(shake, 0.5); if (q.lens) lens.burst(1, Math.round(16 * q.lens), 1.2); } }
      if (e.t === 'kook') { for (let i = 0, n = 26 * q.rate; i < n; i++) { const a = Math.random() * 6.28; parts.add(i & 1 ? SHEET : WATER, c.p[0] + Math.cos(a) * 2, c.p[1], c.p[2] + Math.sin(a) * 2, Math.cos(a) * 4, 3 + Math.random() * 6, Math.sin(a) * 4, 0.9 + Math.random(), 0.3, 2); } sound.play('sis', { v: 0.8, at: [...c.p] }); if (c.isPlayer) say(world.shift.open ? 'Deze weg is weg' : 'Te heet, terug naar de weg', 1.6); }
      if (e.t === 'hit') fleet.views[id].dent(e);
      if (e.t === 'roll') { if (c.isPlayer) say(e.n > 1 ? `${e.n}x barrelroll` : 'Barrelroll', 1.3); }
      if (e.t === 'hit' && dist < 70) { const n = Math.min(14, e.a * 1.4) * q.rate; for (let i = 0; i < n; i++) parts.add(SPARK, e.x, e.y, e.z, c.v[0] * 0.6 + R() * 9, 1 + Math.random() * 5, c.v[2] * 0.6 + R() * 9, 0.3 + Math.random() * 0.4, 0.022, 0); if (!(c.ht > U.uTime.value - 0.15)) { c.ht = U.uTime.value; sound.hit(c, e); if (c.isPlayer) shake = Math.max(shake, Math.min(0.7, e.a * 0.05)); } }
      if (e.t === 'wreck') { c.second = false; if (dist < 260) fleet.views[id].wreck(q.high ? 1 : 0.7); bang(c, (e.why === 'dak' || e.why === 'val' || e.why === 'geplet' ? 0.75 : 1) * (c.spec.open ? 0.6 : 1)); sound.wreck(c); if (dist < 26) shake = Math.max(shake, 0.8 * (1 - dist / 30)); if (c.isPlayer) { startCrash(c); flash = 0.5; say({ oververhit: 'Motor ontploft', geramd: 'Geramd', dak: c.spec.open ? 'Over de kop' : 'Op zijn dak', val: 'Gevallen', geplet: 'Geplet', steen: 'Geraakt door een rots', lava: 'Verbrand in de lava', container: 'Tegen een container', boot: 'Tegen een boot', boom: 'Tegen een boom' }[e.why] || 'Total loss', 1.8); } else if (e.why === 'door jou') say(`${c.name} uitgeschakeld`, 1.4); else if (e.why === 'geplet' && c.by?.isPlayer) say(`${c.name} geplet`, 1.4); }
      if (e.t === 'afgrond' && c.isPlayer) say('In de afgrond', 1.6);
      if (e.t === 'respawn') { blast.leave(c); fleet.views[id].repair(); if (c.isPlayer) { cam.snap = true; crashT = 0; lens.clear(); } }
      if (e.t === 'finish' && c.isPlayer) { say('Finish', 2); const end = () => { if (race.player !== c) return; if (state === 'race') results(); else if (state === 'pause') setTimeout(end, 300); }; setTimeout(end, TEST ? 0 : 2600); }
    } c.events.length = 0;
  });
}

// Filmische crash: kies een standpunt met vrij zicht op waar de wagen heen tolt.
let shot = null;
// Bij de knal van de vulkaan kijkt de camera even half opzij naar de krater, alleen op een breed stuk waar dat geen kwaad kan
function glance(c) { const f = world.life.fury; if (!f || calm || camMode === 2 || c.route.w[c.idx] < 15) return 0; const a = race.time - f.boom; if (a < -0.5 || a > 2.6) return 0; const [X, Z] = world.track.cone, d = Math.atan2(X - c.p[0], Z - c.p[2]) - cam.yaw; return clamp(Math.atan2(Math.sin(d), Math.cos(d)), -0.5, 0.5) * smooth(-0.5, 0.3, a) * (1 - smooth(1.5, 2.6, a)); }
function startCrash(c) {
  lens.clear(); // andere camera, schone lens
  crashT = CRASH; const s = Math.hypot(c.v[0], c.v[2]), dx = s > 3 ? c.v[0] / s : c.f[0], dz = s > 3 ? c.v[2] / s : c.f[2], big = c.spec.view.big > 1 ? c.spec.view.big - 0.1 : 1, L = Math.min(15, 6 + s * 0.24), o = [];
  for (const sd of Math.random() < 0.5 ? [1, -1] : [-1, 1]) o.push({ k: 'laag', x: c.p[0] + dx * L + dz * sd * 4.6 * big, z: c.p[2] + dz * L - dx * sd * 4.6 * big, h: 0.7, fov: 50 }, { k: 'zij', x: c.p[0] + dx * L * 0.55 + dz * sd * 8.5 * big, z: c.p[2] + dz * L * 0.55 - dx * sd * 8.5 * big, h: 1.5, fov: 42 });
  o.push({ k: 'baan', x: c.p[0] - dx * 7 * big, z: c.p[2] - dz * 7 * big, h: 2.6, fov: 54 }); if (Math.random() < 0.5) [o[0], o[1]] = [o[1], o[0]];
  const ok = (q) => { const y0 = world.height(q.x, q.z) + q.h; if (Math.abs(y0 - c.p[1]) > 5 || world.edgeAt(q.x, q.z) > (world.trees.length ? 0 : 5)) return false; for (const e of [0, 0.8]) { const X = c.p[0] + c.v[0] * e, Z = c.p[2] + c.v[2] * e, Y = Math.max(c.p[1], world.height(X, Z) + 0.8); for (let t = 0.1; t < 0.95; t += 0.1) if (world.height(q.x + (X - q.x) * t, q.z + (Z - q.z) * t) > y0 + (Y - y0) * t) return false; } return !world.rocksNear(q.x, q.z).some((r) => Math.hypot(r.x - q.x, r.z - q.z) < r.r + 0.8) && !world.life.crowd.some((r) => Math.hypot(r.x - q.x, r.z - q.z) < 1.8); };
  shot = o.find(ok) || o[o.length - 1]; shot.new = true; shot.a = Math.random() < 0.5 ? 1 : -1; document.body.classList.add('cine');
}
// Achter de wagen, hoger erachter of vanaf de motorkap
function nextView() { camMode = (camMode + 1) % 3; cam.snap = true; }
function moveCamera(dt) {
  fleet.nose = camMode === 2 && !film; if (crashT <= 0 && shot) { shot = null; document.body.classList.remove('cine'); }
  if (film || crashT > 0 || state === 'menu') eyes.clear(); else if (state !== 'pause') eyes.step(dt, ...(state === 'race' ? input.eye : [0, 0])); // op pauze blijft de blik staan
  const c = race.player, P = v3.set(...c.p), s = Math.abs(c.speed), { dist: L, big, eye } = c.spec.view; let fov = 60, tgt, pos;
  if (showing()) {
    // wagen midden in de vrije ruimte: rechts van de tekst en boven de knoppen, op een staand scherm daartussen
    menuT += dt; const wide = camera.aspect > 1, a = Math.atan2(c.f[0], c.f[2]) + 0.62 + Math.sin(menuT * 0.3) * 0.3 + turn, d = (L * 0.86 + 0.6) * (wide ? 1 : 2.1) * (c.spec.open || big > 1 ? 1.12 : 1), sd = wide ? 0.21 * d * Math.min(1.8, camera.aspect) / 1.8 : 0, y = P.y - (wide ? (c.spec.open ? 0.04 : big > 1 ? 0.06 : 0.1) : 0.02) * d;
    tgt = new THREE.Vector3(P.x - Math.cos(a) * sd, y, P.z + Math.sin(a) * sd); pos = new THREE.Vector3(P.x + Math.sin(a) * d - Math.cos(a) * sd, P.y + 0.12 * d, P.z + Math.cos(a) * d + Math.sin(a) * sd); fov = 44; cam.p.copy(pos); cam.t.copy(tgt);
  } else if (state === 'menu') {
    menuT += dt; const a = Math.atan2(c.f[0], c.f[2]) + 0.62 + Math.sin(menuT * 0.16) * 0.42, d = (L + 1.0) * (camera.aspect < 0.8 ? 1.75 : 1), sd = camera.aspect > 1.6 ? 2.0 * big : camera.aspect > 1 ? 1.5 * big : 0; tgt = new THREE.Vector3(P.x - Math.cos(a) * sd, P.y + (camera.aspect < 0.8 ? -0.6 : 0.42) * big, P.z + Math.sin(a) * sd); pos = new THREE.Vector3(P.x + Math.sin(a) * d, P.y + 0.45 * big, P.z + Math.cos(a) * d); fov = 44; cam.p.copy(pos); cam.t.copy(tgt);
  } else if (crashT > 0) {
    // de camera staat of rijdt langzaam mee op de grond en volgt de tollende wagen, met een snelle zoom bij de klap
    crashT -= dt; const e = CRASH - crashT, dx = shot.x - P.x, dz = shot.z - P.z, d = Math.hypot(dx, dz) || 1, near = 4.6 * big; if (d < near) { shot.x += (dx / d) * (near - d); shot.z += (dz / d) * (near - d); } else if (d > 12) { shot.x -= (dx / d) * (d - 12) * Math.min(1, dt * 3); shot.z -= (dz / d) * (d - 12) * Math.min(1, dt * 3); } shot.x += (-dz / d) * dt * 0.7 * shot.a; shot.z += (dx / d) * dt * 0.7 * shot.a;
    pos = new THREE.Vector3(shot.x, Math.max(world.height(shot.x, shot.z), Math.min(P.y - 1, world.height(shot.x, shot.z) + 3)) + shot.h, shot.z); if (shot.new) { cam.p.copy(pos); cam.t.copy(P); cam.fov = shot.fov + 16; shot.new = false; } else { cam.p.lerp(pos, 1 - Math.exp(-dt * 9)); cam.t.lerp(P, 1 - Math.exp(-dt * 16)); } fov = shot.fov - Math.min(8, e * 3.2);
  } else if (film) {
    pos = v3.set(...film.p); tgt = new THREE.Vector3(...film.t); if (film.cut) { cam.p.copy(pos); cam.t.copy(tgt); cam.fov = film.fov; } else { cam.p.copy(pos); cam.t.copy(tgt); } fov = film.fov; cam.snap = true;
  } else {
    const swing = race.time < -0.6 ? smooth(-0.6, -COUNT, race.time) : 0, sp = Math.hypot(c.v[0], c.v[2]), hy = Math.atan2(c.f[0], c.f[2]), vy = sp > 5 && c.speed > 0 ? Math.atan2(c.v[0], c.v[2]) : hy; let dy = Math.atan2(Math.sin(vy - hy), Math.cos(vy - hy)); const want = hy + clamp(dy, -0.7, 0.7) * 0.55; let e = Math.atan2(Math.sin(want - cam.yaw), Math.cos(want - cam.yaw)); cam.yaw += e * (cam.snap ? 1 : 1 - Math.exp(-dt * (camMode === 2 ? 30 : 6.5)));
    const turned = eyes.a || eyes.up, look = glance(c) * (1 - smooth(0, 0.4, Math.abs(eyes.a))) - eyes.a, sy = Math.sin(cam.yaw + swing * 2.5 + look), cy = Math.cos(cam.yaw + swing * 2.5 + look), por = camera.aspect < 0.9 ? 1.35 : 1;
    if (camMode === 2) { pos = new THREE.Vector3(...c.p).addScaledVector(v3.set(...c.f), c.spec.box[2] * (Math.cos(eyes.a) < 0 ? 1 : 0.62) * Math.cos(eyes.a)).addScaledVector(w3.set(...c.x), -c.spec.box[0] * 0.9 * Math.sin(eyes.a)).addScaledVector(v3.set(...c.u), eye); tgt = pos.clone().addScaledVector(v3.set(...c.f), 10 * Math.cos(eyes.a)).addScaledVector(w3, -10 * Math.sin(eyes.a)).addScaledVector(v3.set(...c.u), eyes.up * 3); cam.p.copy(pos); cam.t.copy(tgt); fov = 74; }
    else { const d = (camMode ? L * 1.45 : L) * por * (1 + 0.10 * (s / 45) + (c.boosting ? 0.08 : 0)), h = (camMode ? 3.1 : 1.75) * big; P.set(...c.p); pos = new THREE.Vector3(P.x - sy * d, P.y + h, P.z - cy * d); tgt = new THREE.Vector3(P.x + sy * 5, P.y + 1.05 * big + eyes.up * 3.2, P.z + cy * 5);
      // Opzij en achterom: niet door een wand heen, en de camera blijft niet achter bij de wagen. Recht achter de wagen hoort dat wel, maar naar achteren kijkend zou hij de wagen in schuiven
      const free = turned ? room(world, P.x, P.y + 1.05 * big, P.z, pos.x, pos.y, pos.z) : 1; cam.near += (free - cam.near) * (1 - Math.exp(-dt * (free < cam.near ? 18 : 4))); if (turned) { pos.x = P.x + (pos.x - P.x) * cam.near; pos.z = P.z + (pos.z - P.z) * cam.near; const a = smooth(0, 1.2, Math.abs(eyes.a)) * lastSd; cam.p.x += c.v[0] * a; cam.p.z += c.v[2] * a; cam.t.x += c.v[0] * a; cam.t.z += c.v[2] * a; }
      const k = cam.snap || swing ? 1 : 1 - Math.exp(-dt * 16), ky = cam.snap || swing ? 1 : 1 - Math.exp(-dt * 8); cam.p.x += (pos.x - cam.p.x) * k; cam.p.z += (pos.z - cam.p.z) * k; cam.p.y += (pos.y - cam.p.y) * ky; cam.t.x += (tgt.x - cam.t.x) * k; cam.t.z += (tgt.z - cam.t.z) * k; cam.t.y += (tgt.y - cam.t.y) * ky; fov = 60 + smooth(8, 50, s) * 16 + (c.boosting ? 9 : 0) + c.tow * 3; }
    cam.snap = false;
  }
  if (camMode !== 2 || film || crashT > 0 || state === 'menu') { const g = world.floor(cam.p.x, cam.p.z, cam.p.y) + 0.55; if (cam.p.y < g) cam.p.y = g; if (world.cave) { const top = world.cave.roof(cam.p.x, cam.p.z) - 0.8; if (cam.p.y > top && cam.p.y < top + 7) cam.p.y = top; } }
  cam.fov += (fov - cam.fov) * (state === 'menu' ? 1 : 1 - Math.exp(-dt * 5)); shake *= Math.exp(-dt * 4.5); const t = U.uTime.value, rumble = state === 'race' && c.ground ? smooth(12, 48, s) * 0.012 + (c.boosting ? 0.02 : 0) : 0, k = shake * 0.32 + rumble;
  camera.position.copy(cam.p); camera.position.x += Math.sin(t * 47) * k; camera.position.y += Math.sin(t * 59 + 1) * k; if (camMode === 2 && !film && crashT <= 0 && state !== 'menu') camera.up.set(...c.u); else camera.up.set(0, 1, 0); /* vanaf de motorkap kantelt de wereld mee, ook ondersteboven */ camera.lookAt(cam.t.x + Math.sin(t * 41) * k, cam.t.y + Math.sin(t * 53) * k, cam.t.z); if (film) camera.rotateZ(film.roll || 0); else if (state === 'race' && !crashT) camera.rotateZ((c.spec.bike ? -c.bank * (camMode === 2 ? 0.4 : 0.05) : -((c.steer || 0) + c.tug * 1.6) * smooth(5, 40, s) * 0.12) * Math.cos(eyes.a)); camera.fov = clamp(cam.fov, 20, 100); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}

let warnT = 0, warns = 0, hudT = 0, lastSd = 0, wasHeat = 0, wasTow = false; const heatView = new HeatView($('heat').parentNode);
function hud(dt) {
  if (msgT > 0) { msgT -= dt; if (msgT <= 0) $('msg').classList.remove('on'); } const c = race.player, n = Math.ceil(-race.time);
  if (race.time < 0.8 && n !== count && n <= 3) { count = n; say(n > 0 ? String(n) : 'Gaan', 0.85); sound.count(n); }
  if (c.lap > lastLap) { if (c.lap > 0) { const t = race.time - lapStart; if (!bestLap || t < bestLap) { bestLap = t; store.set(world.track.best, t); } if (c.lap < race.laps) say(c.lap === race.laps - 1 ? 'Laatste ronde' : fmt(t), 1.6); } lastLap = c.lap; lapStart = Math.max(0, race.time); }
  if (race.news) { if (msgT <= 0 && !c.finished) say(race.news.revenge ? `${race.news.who} neemt wraak` : `${race.news.who} valt aan`, 1.1); race.news = null; }
  // motor bijna oververhit: piepjes die sneller en hoger worden tot hij ontploft
  if (c.boosting && c.heat > HOT) { if ((warnT -= dt) <= 0) { const k = (c.heat - HOT) / (1 - HOT); sound.alarm(k); warnT = lerp(0.48, 0.285, k); /* op het laatst sluiten de stoten aaneen */ warns++; } } else warnT = 0;
  heatView.update(dt, c, q.heat); { const on = c.tow > 0.04 && !c.finished, e = $('tow'); if (on !== wasTow) e.classList.toggle('on', (wasTow = on)); if (on) { e.firstElementChild.style.setProperty('--k', `${Math.round(c.tow * 100)}%`); e.classList.toggle('topvaart', c.tow > 0.85); } }
  if ((hudT -= dt) > 0) return; hudT = 0.07; $('pos').textContent = c.pos; $('lap').textContent = `Ronde ${clamp(c.lap + 1, 1, race.laps)} van ${race.laps}`; $('time').textContent = fmt(c.finished || race.time); $('spd').textContent = Math.round(Math.abs(c.speed) * 3.6); $('heat').style.width = c.heat * 100 + '%'; { const k = $('heat').parentNode.classList; k.toggle('hot', c.heat > HOT && c.heat >= wasHeat); k.toggle('cold', c.heat < wasHeat); wasHeat = c.heat; } $('heat').parentNode.classList.toggle('lava', c.near > 0.35); if (c.wrong && race.time > 4 && msgT <= 0) say('Keer om', 0.4);
  const x = mapCtx; x.clearRect(0, 0, 220, 220); x.drawImage(mapBg, 0, 0); for (const s of world.life.fury?.sites || []) if (s.done) { const [a, b] = mapXY(s.x, s.z); x.fillStyle = '#8a2a10'; x.beginPath(); x.arc(a, b, 4, 0, 7); x.fill(); } /* kraters op de kaart, pas na de inslag */ for (const s of world.life.cargo?.items || []) if (s.hit !== null && race.time > s.hit) { const [a, b] = mapXY(s.x, s.z); x.fillStyle = '#c7762a'; x.strokeStyle = '#150b06'; x.lineWidth = 1.5; x.beginPath(); x.rect(a - 3.5, b - 3.5, 7, 7); x.fill(); x.stroke(); } /* en wat de orkaan op het strand gooide */ for (const o of [...race.cars].sort((a, b) => a.isPlayer - b.isPlayer)) { const [a, b] = mapXY(o.p[0], o.p[2]); x.fillStyle = o.isPlayer ? '#ff3a14' : race.net && o.human ? '#3fc4e8' : '#150b06'; x.strokeStyle = o.isPlayer ? '#fff' : '#f0a21a'; x.lineWidth = 2; x.beginPath(); x.arc(a, b, o.isPlayer ? 8 : 4.5, 0, 7); x.fill(); x.stroke(); }
}

// Controller: elk beeld kijken, zodat hij ook in het menu al bekend is, en de knopnamen erbij zetten zodra hij er is
let padId = null, padBtn = {};
const screenNow = () => (state === 'menu' || state === 'pause' || state === 'done' ? [botPanel, panel, lobby].find((s) => s.open)?.root || $(state === 'menu' ? 'menu' : 'panel') : null);
const padMenu = new PadMenu({
  first: (s) => (s.id === 'menu' ? (part === 'wagen' ? $('cars').querySelector('[aria-checked=true]') : $(part === 'home' ? lastPart : 'start')) : s.id === 'panel' ? $('pgo') : s.querySelector('.rows button, .rows select')),
  // In een kamer springt rondje eerst naar Sluiten, want sluiten is daar de kamer verlaten
  back: (s) => { const shut = s.querySelector('.dicht'); if (shut) { if (s.id === 'lobby' && lobby.room && document.activeElement !== shut) padMenu.focus(shut); else shut.click(); } else if (state === 'pause') pause(); else if (state === 'menu') goBack(); },
  hint: (edit) => { const s = padMenu.scope, t = edit ? `Richting: aanpassen, ${padBtn.boost}: klaar, ${padBtn.handrem}: annuleren` : `${padBtn.boost}: kiezen${(s.id === 'menu' && part === 'home') || state === 'done' ? '' : `, ${padBtn.handrem}: terug`}${showing() ? ', rechterstick: draaien' : ''}`, h = $('padhint'), u = t[0].toUpperCase() + t.slice(1); if (h.textContent !== u) h.textContent = u; },
});
function gamepad(dt) {
  const gp = input.poll(), id = gp ? gp.id : null; if (id && id !== padId) { padId = id; const l = padHelp(id), p = $('keys'); padBtn = Object.fromEntries(l); p.replaceChildren('Controller: '); l.forEach(([a, b], i) => { const e = document.createElement('b'); e.textContent = b; p.append((i ? ', ' : '') + a.toLowerCase() + ' ', e); }); p.classList.add('pad'); }
  const ok = input.hit('Kruisje'), back = input.hit('Rondje'), reset3 = input.hit('Driehoek'), view2 = input.hit('Vierkant'), scope = screenNow();
  if (input.hit('Start')) { if (state === 'race' && !intro) pause(); else if (scope?.id === 'menu' && part === 'home') $(lastPart).click(); else if (!scope || scope.id === 'menu' || scope.id === 'panel') input.pressed.add('Enter'); } // niet starten achter een open scherm
  else if (state === 'race') { if (intro) { if (ok) input.pressed.add('Space'); } else { if (reset3) reset(); if (view2) nextView(); } }
  else if (state === 'replay') { if (ok) input.pressed.add('Space'); if (back) input.pressed.add('Escape'); }
  if (showing()) turn += input.nav.spin * dt * 2.4;
  if (scope) input.rest(); padMenu.update(dt, screenNow(), { ...input.nav, ok, back });
}
function update(dt) {
  gamepad(dt);
  if (state !== 'replay' && (input.hit('KeyP') || input.hit('Escape'))) { if (state === 'menu') { if (!lobby.open) goBack(); } else pause(); } if (input.hit('KeyC')) nextView(); if (input.hit('KeyF')) showFps(); if (input.hit('KeyM')) mute(); if (state !== 'replay' && input.hit('Enter')) { if (state === 'menu') { if (part === 'wagen') closeGarage(); else if (part !== 'home' && !lobby.open && !botPanel.open) launch(); } else if (state === 'done') $('pgo').click(); else if (state === 'pause') pause(); }
  if (state === 'pause' && !live()) return 0; const sd = state === 'replay' ? runReplay(dt) : runRace(dt), p = race.player;
  if (state !== 'replay' && !race.net) race.windy = q.gale !== false; // in een kamer beslist de host
  weather.update(sd, q.storm !== false && !wet(), scene, say); // in de regen stuift er niets
  const gale = weather.gale ? weather.here : 0; // hoe diep je in de orkaan zit
  { const L = lightNow(world.light, weather.gale ? smooth(0.05, 0.85, weather.r) : 0), storm = L.rain || gale > 0.4, f = storm ? thunder.update(world.track.look.snow ? 0 : q.bolt, world.light, race.seed, state === 'menu' ? U.uTime.value : race.time + 60, camera.position, sound, state === 'menu' ? 0.35 : 0.9) : 0; if (!storm) thunder.off(); U.uRain.value = Math.max(L.rain, gale);
    sun.intensity = L.power * (1 - 0.55 * weather.here); scene.environmentIntensity = L.env * (1 - 0.35 * weather.here) * (1 + f * 2.5); sound.rain = Math.max(wet() && !aloft() ? 1 : 0, gale) * Math.min(1, 0.35 + q.rain / 2400) * (q.rain ? 1 : 0); }
  if (world.life.fury) { const f = world.life.fury; f.on = q.erupt !== false; U.uFury.value = state === 'menu' || (!f.on && !race.net) ? 0 : f.power(race.time); }
  if (world.shift) { const s = world.shift, t = U.uShift.value = s.t; if (morphed !== t > 2.2) { morphed = t > 2.2; showState(morphed); drawMap(); } }
  sound.storm = weather.power * 0.35 + weather.here * 0.65 + weather.near(camera.position) * 0.6 + gale * (0.1 + 0.6 * weather.gust);
  if (film?.cut) lens.clear(); // telkens een andere camera
  { const on = q.lens > 0 && state !== 'menu', [mud, water] = on ? thrown(race.cars, camera.position) : [0, 0], s = world.spout, fall = s && Math.hypot(s.x - camera.position.x, s.z - camera.position.z) < 11 ? 30 : world.sprayAt ? 9 * Math.max(0, world.sprayAt(camera.position.x, camera.position.z) - 0.3) : 0; if (!on && lens.l.length) lens.clear();
    lens.step(sd, { mud, wet: water + fall + (1 - under()) * (on ? Math.max(wet() ? 1 : 0, gale) * Math.min(9, q.rain / 320) : 0), level: q.lens, speed: Math.abs(p.speed), melt: !!world.track.look.snow }); }
  flash *= Math.exp(-dt * 7); sat += ((crashT > 0.5 ? 0.66 : 0.94) - sat) * (1 - Math.exp(-dt * 6)); return sd;
}
function runRace(dt) {
  { const e = CRASH - crashT, w = crashT <= 0 || race.net ? 1 : e < 1.15 ? 0.2 : e < 2.0 ? 0.42 : 0.9; slow += (w - slow) * (1 - Math.exp(-dt * (w < slow ? 14 : 4))); } const sd = dt * slow, p = race.player; U.uTime.value += sd;
  if (intro && state === 'race') { // overslaan met een toets of knop, en opwaaiend stof tussen de wachtende wagens
    if (race.time > 0.5 - INTRO && ['Space', 'Enter', 'KeyR'].some((k) => input.hit(k))) stopIntro(true); else { film = intro.view(camera.aspect); if (!film) stopIntro(); else { fleet.views[p.id].crew.look = film.look || null; $('title').className = film.n === 0 && race.time + INTRO > 0.5 && race.time + INTRO < 3.1 ? 'on' : ''; for (const c of race.cars) if (Math.random() < dt * 5 * q.rate) { const V = fleet.views[c.id]; V.mouth(Math.random() * V.exhaust.length | 0, v3, w3); parts.add(SMOKE, v3.x, v3.y, v3.z, w3.x * 0.8, 0.5 + w3.y * 0.4, w3.z * 0.8, 0.8, 0.06, 0.5); } if (!wet() && Math.random() < dt * 9 * q.rate) { const g = intro.at(-45 + Math.random() * 42, (Math.random() - 0.5) * 18, 0.3); parts.add(DUST, ...g, 1.5 + Math.random() * 2, 0.3, 0.8, 3.5, 0.8, 3.4); } } }
  }
  if (state === 'race' && race.time > -0.75 && race.time < 0.25 && !wet()) for (const c of race.cars) if (Math.random() < dt * 34 * q.rate) { const w = c.wheels[2 + (Math.random() * 2 | 0)]; parts.add(DUST, w.px, w.py + 0.2, w.pz, -c.f[0] * (3 + Math.random() * 4) + Math.random() - 0.5, 0.8 + Math.random() * 1.4, -c.f[2] * (3 + Math.random() * 4) + Math.random() - 0.5, 1.4 + Math.random(), 0.4, 2.6); } // doorslaande wielen vlak voor de start
  if (state !== 'menu') { if (!p.finished && !race.demo) { input.read(p.input, dt, !!p.spec.bike); if (state === 'pause') { p.input.gas = p.input.steer = 0; p.input.boost = false; } } if (input.hit('KeyR')) reset(); const n = Math.max(1, Math.ceil(sd / (1 / 100))); for (let i = 0; i < n; i++) race.step(sd / n); if (state === 'race') rec.step(fleet.views, weather.r); spray(sd); blast.update(sd, parts, camera.position, q.blast ? q.rate * post.fx : 0, (x, y, z) => land.culler.inView(x, y, z, 14)); weather.gusts(sd, parts, camera.position, p, q.rate); shake = Math.max(shake, show.effects(sd, race, { parts, sound, fleet, say, bang })); tracks.update(world); hud(dt); if (world.gap && state === 'race' && !p.wrecked && race.time - (race.warned ?? -99) > 20) { const { a, s } = world.gap.local(p.p[0], p.p[2]); if (a > -215 && a < -160 && Math.abs(s) < 30 && p.v[0] * world.gap.tx + p.v[2] * world.gap.tz > 8) { race.warned = race.time; say('Ravijn: vol gas, of links eromheen', 2); } }
    if (world.flight && state === 'race' && !p.wrecked && race.time - (race.warned ?? -99) > 8) for (const f of [world.flight.up, world.flight.down]) { const { a, s } = world.flight.local(f, p.p[0], p.p[2]); if (a > -170 && a < -110 && Math.abs(s) < 30 && Math.abs(p.p[1] - f.y) < 25 && p.v[0] * f.tx + p.v[2] * f.tz > 8) { race.warned = race.time; say(f === world.flight.up ? 'Vol gas, recht de wolken in' : 'Vol gas, terug omlaag', 2); } } }
  else if (Math.random() < dt * 5 && !wet()) { const a = Math.random() * 6.28; parts.add(DUST, p.p[0] + Math.cos(a) * 9, p.p[1] - 0.3, p.p[2] + Math.sin(a) * 9, -1.5, 0.3, 0.6, 5, 1.2, 4.5); }
  return sd;
}
// Schaduwkaart steeds een heel aantal beeldpunten verschuiven, anders trillen de randen tijdens het rijden.
const sunR = new THREE.Vector3(), sunU = new THREE.Vector3(), sunAxes = () => { sunR.set(0, 1, 0).cross(sunDir).normalize(); sunU.copy(sunDir).cross(sunR); };
function aimSun(x, y, z) { const t = sun.target.position.set(x, y, z), px = (2 * q.box) / (q.shadow || 1024); for (const a of [sunR, sunU]) { const d = t.dot(a); t.addScaledVector(a, Math.round(d / px) * px - d); } sun.position.copy(t).addScaledVector(sunDir, 110); }
// belichting: het beeld went aan zon, schaduw en de kant van het wolkendek
function expose(dt) { const p = race.player; const lx = camera.position.x + p.f[0] * 12, lz = camera.position.z + p.f[2] * 12, want = lerp(...lightNow(world.light, weather.gale ? smooth(0.05, 0.85, weather.r) : 0).expo, (world.sunAt(lx, lz) + world.sunAt(p.p[0], p.p[2])) / 2) * world.track.look.expo * (showing() ? 1 + U.uNight.value * 1.6 : 1); expo += (want - expo) * (state === 'menu' || film?.cut ? 1 : 1 - Math.exp(-dt * (race.player.leap ? 3 : 1.6))); }
function frame(dt) {
  lastSd = update(dt); if (state !== 'replay') world.clock = state === 'menu' ? U.uTime.value : race.time; U.uSea.value.x = world.clock; U.uSea.value.y = q.surf ? 1 : 0; if (state !== 'pause' || live()) moveCamera(dt * (crashT > 0 ? 0.8 : 1)); camera.matrixWorldInverse.copy(camera.matrixWorld).invert(); if (land.lid) cross(land.lid); drawTags(); land.update(camera, film || race.player); show.update(lastSd, race, camera); fleet.update(lastSd, race, land.culler, state === 'menu'); lamps.update(lightNow(world.light).lamps * (showing() ? 0.3 : 1), q, fleet, show, race, camera, state === 'menu'); rain.update(Math.round(q.rain * (1 - under()) * Math.max(wet() ? 1 : 0, weather.gale ? weather.here : 0)), camera.position, weather.wind, weather.off); sand.update(weather.gale ? 0 : weather.here, weather.run, weather.speed, q, post.fx, camera.position); slip.update(lastSd, race.player, q.slip && state === 'race' && !film && crashT <= 0); land.lid?.volume.update(race.cars, race.player, camera.position, U.uTime.value, lastSd, Math.max(0.5, post.fx)); parts.flush(); const p = race.player; sound.touch = input.last === 'touch'; sound.update(race, camera, dt, slow, state === 'replay' ? 'done' : state, show);
  const f = state === 'menu' ? 0 : 18, ea = Math.cos(eyes.a), eb = Math.sin(eyes.a), tx = film ? film.t[0] : p.p[0] + (p.f[0] * ea - p.f[2] * eb) * f, tz = film ? film.t[2] : p.p[2] + (p.f[2] * ea + p.f[0] * eb) * f; /* scherpe schaduwen waar je kijkt */ aimSun(tx, film ? film.t[1] - 0.6 : p.p[1], tz);
  renderer.info.reset(); const s = Math.abs(p.speed); flushSoil(renderer, world.soil, camera.position.x, camera.position.z, q.high ? 24 : 10);
  // het oog went aan licht en donker: in de schaduw van de wanden gaat de belichting langzaam omhoog
  expose(dt); post.film?.track(camera, race.cars, dt, !!film?.cut); if (q.light) post.film?.air(sun, race.cars, soaked() || state === 'menu' ? 0 : world.track.land.dust ?? 1, dt); lens.draw(renderer); post.render(scene, camera, sunDir, { time: (U.uTime.value * 7) % 10, blur: (q.blur === 1 || (q.blur === 2 && !post.film)) && post.fx === 1 && (state === 'race' || state === 'done') ? (smooth(16, 60, s) * 0.10 + (p.boosting ? 0.07 : 0)) * Math.abs(ea) : 0, lens: lens.on, tL: lens.rt.texture, lpx: lens.px, flash, sat, expo, boost: p.boosting ? 1 : 0, storm: weather.gale ? 0 : weather.here });
}
let last = 0, fpsT = 0, fpsN = 0, smooth_ = 1 / 60, pace = new Pace(), rhythm = new Rhythm();
function loop(t) {
  requestAnimationFrame(loop); if (!q.fps ? q.even && rhythm.skip(t) : t - last < 1000 / q.fps - 2.5) return; // grens aan het aantal beelden: deze keer niets tekenen
  const raw = t - last; last = t; if (raw <= 0 || state === 'load') return;
  // tijdstap afvlakken: losse uitschieters geven anders zichtbare schokjes
  smooth_ += (Math.min(0.05, raw / 1000) - smooth_) * (raw > 100 ? 1 : 0.25); frame(smooth_);
  fpsN++; if (t - fpsT > 500) {
    const n = Math.round((fpsN * 1000) / (t - fpsT)), c = renderer.domElement; fpsT = t; fpsN = 0; if (panel.open) panel.fps.textContent = `Nu ${n} beelden per seconde`;
    if (!$('fps').hidden) $('fps').textContent = `${n} fps, ${c.width}x${c.height}${post.k < 0.99 ? ` (3D op ${Math.round(post.k * 100)}%)` : ''}, ${renderer.info.render.calls} tekenopdrachten, ${Math.round(renderer.info.render.triangles / 1000)}k driehoeken`;
  }
  const even = q.even && !q.fps; if (even) rhythm.step(raw, t, !q.auto || pace.stuck(t), pace.i > 0); if (q.auto && pace.step(raw, t, q.fps || (even ? rhythm.goal : 0))) resize();
}
addEventListener('error', (e) => { if (state === 'load') fail('Laden mislukt: ' + e.message); });
if (TEST) window.game = { get online() { return online; }, get lobby() { return lobby; }, frame, update, sound, get slow() { return slow; }, sim(n, dt = 1 / 60) { for (let i = 0; i < n; i++) { lastSd = update(dt); moveCamera(dt); camera.matrixWorldInverse.copy(camera.matrixWorld).invert(); if (land.lid) { cross(land.lid); land.lid.volume.update(race.cars, race.player, camera.position, U.uTime.value, lastSd); } expose(dt); land.culler.update(camera, film || race.player); fleet.update(lastSd, race, land.culler, state === 'menu'); } }, get race() { return race; }, get rec() { return rec; }, get replay() { return replay; }, get clips() { return clips; }, startReplay, endReplay, get renderer() { return renderer; }, get camera() { return camera; }, start, setState, setType(t) { type = t; newRace(); }, openPart, openGarage, closeGarage, get part() { return part; }, spin(v) { turn = v; menuT = 0; }, async setMode(m, l = ownLight) { mode = m; part = m === 'cup' ? 'cup' : 'vrij'; if (m !== 'cup') track = m; ownLight = l; await toTrack(); }, get lamps() { return lamps; }, thunder: () => thunder, get cup() { return cup; }, set cup(c) { cup = c; }, garage, photo: (m) => photo(renderer, scene, world, q, m, scrap), menuUi, newRace, get scene() { return scene; }, get world() { return world; }, results, cam, get state() { return state; }, get warns() { return warns; }, get land() { return land; }, get show() { return show; }, eyes, get fleet() { return fleet; }, get post() { return post; }, get lens() { return lens; }, get slip() { return slip; }, get weather() { return weather; }, get pace() { return pace; }, get panel() { return panel; }, q, choose, input, set mode(m) { camMode = m; }, set crash(v) { crashT = v; }, parts: () => parts, U };
boot().catch((e) => { console.error(e); fail('Laden mislukt: ' + e.message); });
