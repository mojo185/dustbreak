// Licht en weer van een race: dag, zonsondergang, nacht en onweer. Alleen getallen, zodat Node en de kamer (net.js) dit ook kunnen lezen.
// Alles is een verhouding tot de dag: sunC en amb vermenigvuldigen het zonlicht en het hemellicht dat in de shaders staat.
//   sun, lift   waar de zon of maan staat, en hoeveel korter de schaduw van de wanden is dan echt (anders ligt de hele canyon in het donker)
//   color, power, env   het licht op de wagens; de kleur per baan geldt alleen overdag
//   haze   nevel naar de zon toe, van de zon af, brede en smalle gloed, dichtheid, en hoe licht een zandstorm is
//   expo   belichting in de schaduw en in de zon. soft = hoeveel de schaduw vervaagt onder een dicht wolkendek
//   lamps  hoe fel de koplampen de weg verlichten, rain = regen (op een sneeuwbaan een sneeuwstorm)
const DAY = [0.80, 0.37, 0.30];
export const LIGHTS = {
  dag: { name: 'Dag', sun: DAY, lift: 1.25, color: null, power: 8.6, env: 0.8, sunC: [1, 1, 1], amb: [1, 1, 1], expo: [1.95, 0.78], soft: 0, night: 0, lamps: 0, rain: 0,
    haze: [[0.74, 0.55, 0.41], [0.50, 0.50, 0.54], [0.72, 0.432, 0.2016], [1.1, 0.858, 0.55], 1, 1] },
  avond: { name: 'Zonsondergang', sun: [0.80, 0.215, 0.30], lift: 1.75, color: [1.0, 0.43, 0.15], power: 8.2, env: 0.8, sunC: [0.95, 0.58, 0.34], amb: [0.66, 0.54, 0.66], expo: [2.0, 0.74], soft: 0, night: 0, lamps: 0, rain: 0,
    haze: [[0.80, 0.36, 0.23], [0.30, 0.24, 0.40], [1.05, 0.36, 0.09], [1.5, 0.75, 0.30], 1.15, 0.7] },
  nacht: { name: 'Nacht', sun: [0.80, 0.62, 0.30], lift: 1.3, color: [0.42, 0.58, 1.0], power: 0.62, env: 0.8, sunC: [0.036, 0.062, 0.150], amb: [0.058, 0.080, 0.132], expo: [2.6, 2.2], soft: 0.1, night: 1, lamps: 1, rain: 0,
    haze: [[0.030, 0.045, 0.090], [0.018, 0.030, 0.062], [0.016, 0.026, 0.050], [0.03, 0.045, 0.075], 1, 0.09] },
  onweer: { name: 'Onweer', sun: DAY, lift: 1.25, color: [0.66, 0.78, 0.95], power: 1.5, env: 0.8, sunC: [0.13, 0.18, 0.32], amb: [0.38, 0.45, 0.55], expo: [1.75, 1.5], soft: 0.55, night: 0.35, lamps: 0.55, rain: 1,
    haze: [[0.235, 0.262, 0.285], [0.165, 0.190, 0.215], [0.03, 0.035, 0.04], [0, 0, 0], 2.3, 0.4] },
};
export const cleanLight = (k) => (typeof k === 'string' && Object.hasOwn(LIGHTS, k) ? k : 'dag');
export const lightName = (k, track) => (k === 'onweer' && track?.look.snow ? 'Sneeuwstorm' : LIGHTS[k].name);
export const covered = (k) => k === 'onweer' || k === 'nacht'; // op Hemelvlucht hangt dan een dicht wolkendek; bij mooi weer alleen losse wolken
export const sunOf = (k, track) => { const v = (k === 'nacht' && track?.sky?.moon) || LIGHTS[k].sun, l = Math.hypot(...v), a = track?.zon || 0, c = Math.cos(a), s = Math.sin(a); return [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c].map((x) => x / l); }; // zon = zoveel draait de zon op deze baan om je heen
