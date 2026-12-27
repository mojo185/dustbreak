// Controleert of alles wat het spel laadt ook offline wordt bewaard, en of het manifest klopt.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
const root = new URL('../', import.meta.url), read = (f) => readFileSync(new URL(f, root)), sw = read('sw.js').toString(); let bad = 0;
const fail = (t) => { bad++; console.log('app FOUT', t); };
const files = new Function(sw.match(/const FILES = [\s\S]*?;\n/)[0] + 'return FILES')();
const need = [...['src', 'vendor'].flatMap((d) => readdirSync(new URL(d, root)).filter((f) => /\.(js|woff2)$/.test(f)).map((f) => `${d}/${f}`)), 'style.css', 'manifest.webmanifest'];
for (const f of need) if (!files.includes(f)) fail(`${f} ontbreekt in FILES van sw.js, dus offline start het spel niet`);
for (const f of files) if (!existsSync(new URL(f, root))) fail(`${f} staat in sw.js maar bestaat niet`);
for (const i of JSON.parse(read('manifest.webmanifest')).icons) { const b = read(i.src), s = `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; if (s !== i.sizes) fail(`${i.src} is ${s}`); if (!files.includes(i.src)) fail(`${i.src} ontbreekt in sw.js`); }
console.log('app', files.length, 'bestanden offline', bad ? 'FOUT' : 'ok'); process.exit(bad ? 1 : 0);
