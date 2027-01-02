// De banen: route, schansen, modder, water en het soort landschap. Alleen gegevens, world.js maakt er een wereld van.
// Routepunten: x, z, hoogte, halve breedte, canyonheid (0 = open vlakte, 1 = hoge wanden)
export const LAPS = [1, 2, 3, 4, 5], cleanLaps = (n) => (LAPS.includes(+n) ? +n : 0); // zoveel ronden kan de speler kiezen; 0 = geen (geldige) keuze
export const TRACKS = {
  ravijn: {
    name: 'Rood Ravijn', desc: 'Diepe canyon met hoge wanden, een hoge en een lage route.', best: 'best', laps: 3,
    main: [
      [0, -335, 0, 11, 0.35], [140, -335, 0, 11, 0.6], [265, -290, 3, 10, 0.9], [335, -175, 11, 9, 1],
      [300, -55, 19, 9, 0.8], [200, 10, 15, 10, 0.3], [172, 110, 7, 10, 0.7], [250, 205, 2, 9, 1],
      [225, 325, 5, 10, 0.8], [90, 362, 14, 10, 0.2], [-50, 300, 18, 11, 0.3], [-145, 215, 14, 9, 0.8],
      [-265, 215, 8, 9, 1], [-372, 120, 2, 10, 0.8], [-350, -30, 1, 10, 0.5], [-245, -100, 3, 11, 0.6],
      [-245, -200, 6, 9, 1], [-255, -290, 5, 9, 0.8], [-150, -338, 1, 11, 0.4],
    ],
    branch: [[-30, 215, 20, 7, 0.5], [35, 120, 25, 7, 0.4], [-30, 35, 25, 7, 0.2], [-130, 30, 18, 7, 0.6], [-205, -25, 9, 8, 0.8]],
    fork: 10, merge: 15, // indexen in main waar de tweede route begint en eindigt
    // paths: droge paden naast een modderstuk. mud = welk stuk, side = 1 rechts of -1 links van de baan; pre en post = meters voor en na de modder,
    // off = afstand tot de baan, rise = hoogte erboven, w = halve breedte
    // schans: route (0 = main, 1 = branch), plek, hoogte, oploop, afloop, kant met een scheve schouder
    jumps: [
      [0, [70, -337], 2.6], [0, [322, -112], 2.4], [0, [186, 60], 3.2, 26, 7, 1], [0, [20, 338], 3.4, 30, 8, -1],
      [0, [-330, 175], 2.6, 26, 7, 1], [0, [-246, -150], 2.2], [1, [35, 120], 2.2, 20, 6], [1, [-90, 28], 3.0, 22, 7, -1],
    ],
    mud: [[[215, 160], [245, 285]], [[-368, 95], [-330, -52]], [[-262, -285], [-190, -325]]],
    paths: [{ mud: 0, side: -1, pre: 52, post: 52, off: 19 }, { mud: 2, side: 1, pre: 64, post: 52, off: 23, ease: 66 }],
    fords: [[[-95, -337]], [[248, 228], 15], [[-357, 5], 15]],
    arch: [318, -230],
    land: { mesa: 0, tall: 1, dune: 1, step: 11, rocks: 1250, bush: 1,
      wild: [['droog', 7000, { from: -0.2, reach: 40, patch: 0.40 }], ['rooi', 1300, { from: 1.2, patch: 0.44 }], ['rooi2', 1500, { from: 0.8, patch: 0.40, seed: 9 }], ['vetblad', 420, { from: 1, patch: 0.52 }], ['koker', 120, { from: 15, reach: 60, pow: 1, patch: 0.44 }], ['koker2', 150, { from: 5, patch: 0.50 }]] },
    // toon: kleur van de grond (rgb) en hoe sterk (a); nevel, stof en belichting horen erbij
    look: { tone: [1, 1, 1, 0], haze: [1, 1, 1], dust: [1, 1, 1], expo: 1 },
    storm: [0.30, 0.74],
    // fototexturen (wand, rots, zand, aarde, grind, modder) en de kleur waarmee wand, grond en modder licht weerkaatsen, zie textures.js en bounce.js; rocks = gescande rotsen, zie scan.js
    real: { photos: ['wand', 'rots', 'zand', 'aarde', 'grind', 'modder'], rocks: 'keien', plants: 'wild', rock: [0.46, 0.200, 0.110], ground: [0.50, 0.300, 0.185], mud: [0.17, 0.090, 0.052] },
  },
  zout: {
    name: 'Zoutgroeve', desc: 'Razendsnelle zoutvlakte, afgegraven terrassen en pekelplassen.', best: 'best.zout', laps: 2,
    main: [
      [60, 335, 0, 15, 0.05], [-90, 338, 0, 15, 0.05], [-240, 312, 1, 13, 0.25], [-345, 215, 4, 11, 0.7],
      [-325, 85, 9, 10, 0.9], [-215, 38, 14, 10, 1], [-125, 108, 12, 10, 0.9], [-20, 145, 6, 11, 0.7],
      [62, 62, 4, 10, 0.8], [10, -58, 9, 10, 1], [-110, -108, 15, 9, 1], [-235, -98, 20, 9, 0.9],
      [-345, -170, 22, 10, 0.5], [-330, -295, 18, 11, 0.4], [-200, -350, 12, 11, 0.5], [-55, -300, 8, 10, 0.9],
      [90, -335, 5, 11, 0.7], [235, -325, 3, 12, 0.5], [345, -220, 1, 13, 0.3], [335, -80, 0, 14, 0.1],
      [262, 25, 0, 14, 0.1], [255, 140, 0, 14, 0.1], [310, 235, 0, 13, 0.15], [230, 330, 0, 14, 0.1],
    ],
    branch: [[165, -262, 10, 7, 0.8], [148, -165, 17, 7, 0.6], [158, -72, 15, 7, 0.5], [212, -20, 7, 8, 0.4]],
    fork: 16, merge: 20,
    jumps: [
      [0, [-150, 333], 2.4, 28, 8], [0, [-342, 150], 2.8], [0, [-160, 62], 2.4, 24, 7, 1], [0, [40, 5], 3.0, 26, 7, -1],
      [0, [-175, -108], 2.4], [0, [-265, -335], 3.4, 30, 8, 1], [0, [345, -150], 3.6, 32, 9, -1], [0, [255, 90], 2.6, 28, 8],
      [1, [148, -165], 2.4, 20, 6], [1, [180, -45], 2.6, 22, 7, 1],
    ],
    mud: [[[-70, 135], [45, 100]], [[-85, -302], [0, -312]], [[325, -60], [268, 10]]],
    paths: [{ mud: 0, side: -1, ease: 66 }, { mud: 1, side: -1, pre: 52, post: 44 }],
    fords: [[[-300, 60], 13], [[15, 142], 14], [[290, 205], 16]],
    arch: null, belt: [-300, 268], // lopende band over de baan
    land: { mesa: 0.06, tall: 0.62, dune: 0.55, step: 7, rocks: 620, bush: 0.3,
      wild: [['droog', 2400, { from: 0, reach: 30, patch: 0.50 }], ['rooi2', 620, { from: 1.2, patch: 0.50 }], ['sears2', 130, { from: 5, patch: 0.55 }]] },
    look: { tone: [1.0, 1.0, 0.98, 0.9], haze: [0.96, 1.18, 1.45], dust: [1.15, 1.62, 2.3], expo: 0.74 },
    real: { photos: ['zoutwand', 'rots', 'zout', 'zoutweg', 'grind', 'modder'], rocks: 'keien', plants: 'wild', rock: [0.42, 0.40, 0.37], ground: [0.50, 0.49, 0.46], mud: [0.15, 0.13, 0.11] },
    storm: [0.36, 0.80],
  },
  jungle: {
    name: 'Lianenkloof', desc: 'Dicht oerwoud met diepe modder, rivieren en bomen vlak langs de baan.', best: 'best.jungle2', laps: 2,
    main: [
      [-60, 330, 2, 12, 0.2], [80, 338, 2, 12, 0.2], [220, 318, 4, 11, 0.4], [330, 240, 9, 10, 0.8], [335, 120, 15, 10, 0.9], [250, 50, 19, 10, 0.6],
      [150, 80, 14, 10, 0.5], [80, 165, 8, 10, 0.6], [-20, 190, 5, 10, 0.5], [-90, 115, 8, 9, 0.9], [-60, 10, 13, 9, 1], [40, -50, 14, 10, 0.7],
      [160, -60, 12, 10, 0.5], [285, -60, 8, 10, 0.7], [350, -160, 5, 10, 0.8], [300, -280, 2, 11, 0.6], [180, -330, 1, 11, 0.3], [50, -290, 3, 10, 0.6],
      [-40, -200, 8, 10, 0.8], [-150, -150, 12, 9, 0.9], [-210, -240, 9, 10, 0.7], [-310, -310, 5, 10, 0.4], [-375, -210, 3, 10, 0.6], [-340, -80, 6, 10, 0.8],
      [-250, 0, 10, 10, 0.7], [-240, 110, 7, 10, 0.8], [-330, 190, 3, 10, 0.6], [-310, 300, 1, 11, 0.4], [-190, 335, 1, 12, 0.2],
    ],
    branch: [[225, -115, 17, 7, 0.6], [250, -190, 21, 7, 0.5], [224, -240, 24, 7, 0.4], [172, -223, 24, 7, 0.5], [118, -242, 23, 7, 0.4], [74, -200, 19, 7, 0.5], [36, -150, 14, 7, 0.7]],
    fork: 12, merge: 18,
    jumps: [
      [0, [150, 333], 2.6, 28, 8], [0, [338, 180], 2.6, 26, 7, -1], [0, [195, 58], 3.0, 26, 7], [0, [-80, 60], 2.4], [0, [105, -58], 2.6, 24, 7, 1],
      [0, [330, -225], 2.6, 26, 7], [0, [-95, -172], 2.6, 24, 7], [0, [-345, -265], 2.6, 26, 7, 1], [0, [-245, 55], 2.4], [1, [246, -160], 2.2, 20, 6], [1, [90, -216], 2.2, 20, 7, -1],
    ],
    mud: [[[125, 105], [70, 175]], [[-42, -3], [50, -52]], [[355, -130], [345, -190]], [[90, -312], [20, -262]], [[-366, -156], [-335, -75]], [[-290, 160], [-335, 230]]],
    paths: [{ mud: 0, side: 1, pre: 42, post: 42, off: 23, ease: 66 }, { mud: 1, side: 1, pre: 65, post: 45, off: 18, ease: 90 }, { mud: 4, side: -1, pre: 48, post: 62, ease: 72 }, { mud: 5, side: -1, off: 23, ease: 66 }],
    fords: [[[15, 187], 17], [[245, -312], 16], [[-262, -285], 16], [[-262, 330], 17]],
    arch: null, log: [-78, 30], ruin: [302, 82], falls: true, // omgevallen woudreus en tempelpoort over de baan, waterval bij de plas met de hoogste oever
    // plants: aantal bomen; erode: hoe diep regen de hellingen uitslijt; kinds: hoe sterk de ondergrond wisselt; dust: hoeveel er stuift; lush: 1 = begroeid, met groene grond en bemoste rots
    land: { mesa: 0.02, tall: 0.6, dune: 1.25, step: 17, rocks: 520, bush: 0, plants: 2100, kinds: 0.4, dust: 0.3 },
    look: { tone: [1, 1, 1, 0], haze: [0.66, 1.06, 1.12], dust: [0.72, 0.80, 0.82], expo: 0.92, lush: 1 },
    real: { photos: ['mosrots', 'rots', 'bladeren', 'bosgrond', 'grind', 'modder'], rocks: 'keien', plants: 'planten', rock: [0.17, 0.18, 0.10], ground: [0.12, 0.14, 0.05], mud: [0.12, 0.070, 0.040] },
  },
  strand: {
    name: 'Schuimkust', desc: 'Breed strand waar de golven over de baan spoelen, daarna duinen, slik en kliffen. Rijden door de branding koelt je boost.', best: 'best.strand', laps: 2,
    // sea: de zee ligt aan de kant van de grote z, zie coast.js. De punten op het strand liggen zo'n 23 m van de waterlijn; hun hoogte volgt het strand
    sea: true,
    gale: [0.30, 0.86], // orkaan, zie gale.js: over de tweede keer langs het strand
    main: [
      [-230, 315, 1, 15, 0], [-120, 316, 1, 19, 0], [0, 334, 1, 24, 0], [110, 333, 1, 24, 0], [215, 335, 1, 22, 0], [303, 328, 1, 16, 0], [378, 278, 4, 12, 0.1], [405, 180, 9, 11, 0.4],
      [345, 85, 13, 10, 0.6], [240, 90, 10, 10, 0.4], [150, 165, 7, 11, 0.3], [40, 160, 8, 10, 0.5], [10, 50, 13, 10, 0.7], [100, -40, 10, 10, 0.6], [230, -55, 6, 11, 0.4], [345, -125, 5, 11, 0.5],
      [352, -255, 8, 10, 0.8], [240, -335, 14, 10, 0.9], [100, -300, 20, 10, 0.7], [0, -200, 24, 10, 0.5], [-110, -155, 22, 10, 0.6], [-160, -265, 18, 10, 0.8], [-270, -340, 12, 11, 0.7], [-385, -270, 8, 10, 0.8],
      [-380, -140, 6, 10, 0.7], [-270, -60, 5, 10, 0.5], [-160, 10, 8, 10, 0.6], [-175, 120, 12, 10, 0.7], [-290, 150, 10, 10, 0.5], [-400, 205, 5, 11, 0.3], [-375, 285, 2, 13, 0.1], [-310, 316, 1, 15, 0],
    ],
    branch: [[-376, -62, 12, 7, 0.5], [-318, -8, 21, 7, 0.4], [-293, 52, 26, 7, 0.4], [-346, 82, 27, 7, 0.4], [-398, 60, 26, 7, 0.4], [-425, 82, 22, 7, 0.4], [-414, 130, 16, 7, 0.4], [-396, 162, 11, 7, 0.5]],
    fork: 24, merge: 29,
    // half: 1 = alleen de helft aan de landkant, zodat je kunt kiezen tussen de schans en het water
    jumps: [
      [0, [52, 334], 2.6, 30, 9, 0, 1], [0, [404, 215], 2.6, 26, 7], [0, [290, 84], 2.8, 26, 7, 1], [0, [14, 100], 2.6, 24, 7], [0, [170, -52], 2.4], [0, [172, -318], 3.2, 28, 8, -1],
      [0, [52, -250], 2.6, 26, 7], [0, [-136, -205], 2.4], [0, [-325, -100], 2.8, 26, 7, 1], [0, [-164, 70], 2.6, 26, 7], [1, [-328, 82], 2.0, 20, 6],
    ],
    mud: [[[196, 128], [92, 168]], [[300, -88], [356, -190]], [[-330, -320], [-388, -205]], [[-196, 132], [-272, 147]]], // langs de laatste modder loopt de hoge route
    paths: [{ mud: 0, side: 1, off: 22, ease: 66 }, { mud: 1, side: -1, off: 22, ease: 66 }, { mud: 2, side: -1, off: 22, ease: 66 }],
    fords: [[[-60, -170], 14], [[-215, -27], 15]],
    arch: [298, -304], pier: [165, 334], tower: [432, 262], wreck: [-62, 356], // natuurlijke boog, pier over het strand, vuurtoren en een gestrand schip
    land: { mesa: 0.02, tall: 0.5, dune: 1.35, step: 8, rocks: 420, bush: 0.7, palms: 190, kinds: 0.5, dust: 0.8,
      wild: [['helm', 6500, { from: -0.2, reach: 45, patch: 0.36 }], ['droog', 1500, { from: 0.2, patch: 0.52 }], ['sears', 330, { from: 6, patch: 0.50 }], ['sears2', 620, { from: 2.5, patch: 0.46 }], ['vetblad', 380, { from: 1.2, patch: 0.50 }]] },
    look: { tone: [1.0, 0.90, 0.72, 0.9], haze: [0.72, 1.12, 1.62], dust: [1.2, 1.62, 2.1], expo: 0.74, sea: 1 },
    real: { photos: ['zoutwand', 'rots', 'strand', 'strand', 'grind', 'modder'], rocks: 'keien', plants: 'wild', rock: [0.42, 0.37, 0.29], ground: [0.55, 0.47, 0.35], mud: [0.15, 0.12, 0.09] },
  },
  sneeuw: {
    name: 'Vorstpas', desc: 'Besneeuwde bergpas met diepe sneeuw, ijsplekken en een bevroren meer.', best: 'best.sneeuw2', laps: 2,
    main: [
      [-250, 332, 6, 12, 0.2], [-110, 338, 6, 12, 0.2], [30, 332, 8, 12, 0.3], [170, 335, 12, 11, 0.5], [300, 300, 18, 10, 0.8], [355, 190, 26, 10, 0.9],
      [300, 85, 33, 10, 0.8], [345, -20, 40, 10, 0.6], [330, -140, 44, 10, 0.5], [278, -232, 42, 10, 0.6], [318, -322, 36, 11, 0.6], [240, -375, 30, 11, 0.5],
      [105, -325, 22, 10, 0.8], [40, -205, 14, 10, 0.9], [110, -110, 7, 11, 0.5], [130, 0, 2, 15, 0.05], [90, 110, 2, 16, 0.05], [-10, 178, 3, 14, 0.1],
      [-105, 120, 6, 11, 0.6], [-90, 0, 11, 10, 0.9], [-100, -120, 15, 10, 0.9], [-90, -245, 17, 10, 0.6], [-190, -350, 16, 11, 0.4], [-320, -340, 13, 11, 0.5],
      [-385, -230, 10, 10, 0.8], [-370, -110, 9, 10, 0.7], [-265, -60, 8, 10, 0.6], [-210, 45, 6, 10, 0.7], [-310, 125, 5, 10, 0.8], [-370, 235, 5, 11, 0.5],
    ],
    // de hoge route slingert over de kam: korter dan de baan eromheen, maar met krappe bochten waar een zware truck tijd verliest
    branch: [[-150, -188, 20, 7, 0.6], [-158, -262, 24, 7, 0.4], [-186, -292, 26, 7, 0.3], [-228, -241, 24, 7, 0.4], [-268, -288, 25, 7, 0.3], [-300, -256, 23, 7, 0.4], [-303, -175, 15, 7, 0.6]],
    // ruggen naast de hoge route, anders snijd je de bochten af over open sneeuw
    ridges: [{ line: [[-228, -272], [-228, -318]], wide: 20, high: 11 }, { line: [[-128, -288], [-165, -318], [-228, -322], [-285, -316], [-328, -286]], wide: 15, high: 10 }, { line: [[-184, -258], [-190, -215], [-268, -215], [-272, -256]], wide: 17, high: 11 }],
    fork: 20, merge: 26,
    jumps: [
      [0, [235, 325], 2.6, 28, 8], [0, [322, 125], 2.6, 26, 7], [0, [343, -85], 3.0, 28, 8, 1], [0, [190, -360], 3.2, 28, 8], [0, [66, -158], 2.8, 26, 7, -1],
      [0, [-103, 75], 2.4], [0, [-140, -315], 2.6, 26, 7], [0, [-385, -175], 2.6, 26, 7, 1], [0, [-335, 160], 2.4], [1, [-149, -196], 2.0, 20, 6], [1, [-304, -196], 2.0, 22, 9, -1],
    ],
    mud: [[[338, 260], [345, 160]], [[308, -188], [288, -272]], [[78, -306], [40, -196]], [[-95, -150], [-85, -235]], [[-345, -320], [-385, -245]], [[-220, 0], [-235, 85]]],
    paths: [{ mud: 0, side: -1, post: 116 }, { mud: 1, side: 1, pre: 65, post: 65, off: 22, ease: 56 }, { mud: 2, side: -1, pre: 44, post: 104, off: 20, ease: 84 }, { mud: 5, side: 1, pre: 48, post: 52, ease: 66 }],
    fords: [[[125, -334], 14], [[-255, -352], 16], [[-352, 195], 15]],
    arch: [-91, -20], lift: [95, 334], // boog van ijs en een stoeltjeslift over de baan
    lake: [85, 62, 132, 104], // bevroren meer: midden en halve maten
    huts: [[-190, 336], [-40, 336], [60, 332], [-20, 190], [250, -260], [-365, 260]], // berghutten in de buurt van deze punten
    // wood: sparren in plaats van oerwoud; slick: gripverlies op ijs; grip en suck: hoeveel sneeuw grijpt en zuigt ten opzichte van aarde en modder
    land: { mesa: 0.03, tall: 0.78, dune: 1.1, step: 23, rocks: 640, bush: 0, plants: 1500, wood: 'spar', kinds: 0.85, dust: 1.2, slick: 0.42, grip: 0.95, suck: 0.8,
      wild: [['rooi2', 900, { from: 0.8, patch: 0.44 }], ['droog', 1500, { from: 0, patch: 0.50, size: 0.85 }]] },
    look: { tone: [1, 1, 1, 0], haze: [0.90, 1.20, 1.55], dust: [1.45, 2.2, 3.45], sun: [1.0, 0.77, 0.53], lens: [0.42, 0.47, 0.54], expo: 0.62, snow: 1 },
    real: { photos: ['bergwand', 'rots', 'sneeuw', 'sneeuw', 'grind', 'sneeuw'], rocks: 'keien', plants: 'wild', rock: [0.17, 0.17, 0.18], ground: [0.80, 0.85, 0.92], mud: [0.80, 0.86, 0.93] },
  },
  vulkaan: {
    name: 'Vuureiland', desc: 'Zwart vulkaaneiland met lavastromen, een brede asvlakte en warme bronnen om af te koelen.', best: 'best.vulkaan', laps: 2,
    main: [
      [-70, 372, 6, 13, 0.15], [70, 378, 6, 13, 0.15], [200, 350, 8, 11, 0.5], [300, 285, 13, 10, 0.8], [290, 185, 19, 10, 0.8], [368, 105, 22, 10, 0.6],
      [392, -5, 17, 10, 0.5], [335, -100, 13, 10, 0.8], [385, -205, 9, 11, 0.6], [335, -315, 6, 14, 0.2], [225, -378, 5, 21, 0.02], [95, -388, 5, 27, 0],
      [-50, -380, 5, 27, 0], [-180, -350, 6, 20, 0.05], [-300, -335, 8, 12, 0.5], [-392, -255, 11, 10, 0.8], [-345, -155, 15, 10, 0.8], [-398, -55, 14, 10, 0.5],
      [-340, 40, 13, 10, 0.8], [-392, 145, 11, 10, 0.7], [-315, 232, 9, 10, 0.8], [-320, 325, 7, 11, 0.5], [-205, 358, 6, 12, 0.2],
    ],
    // de hoge route klimt over de flank van de vulkaan
    branch: [[-308, -202, 20, 7, 0.6], [-250, -160, 27, 7, 0.3], [-254, -75, 32, 7, 0.3], [-240, -8, 34, 7, 0.2], [-260, 45, 31, 7, 0.3], [-235, 98, 27, 7, 0.3], [-262, 152, 20, 7, 0.5]],
    fork: 15, merge: 20,
    jumps: [
      [0, [135, 368], 2.6, 28, 8], [0, [330, 142], 2.6, 26, 7, 1], [0, [372, -260], 2.6, 26, 7, -1],
      [0, [20, -386], 2.8, 30, 9], [0, [-345, -302], 2.6, 26, 7], [0, [-365, 95], 2.6, 26, 7, 1], [1, [-240, 74], 2.2, 20, 6],
    ],
    mud: [[[225, 338], [303, 262]], [[347, -128], [388, -190]], [[-322, 306], [-262, 350]]],
    paths: [{ mud: 0, side: -1, off: 21 }, { mud: 1, side: 1 }, { mud: 2, side: -1, pre: 50, ease: 60 }],
    // warme bronnen: hier koelt de motor af, steeds kort na een stuk met lava
    fords: [[[332, -88], 15], [[-255, -345], 16], [[-347, 25], 15], [[-185, 360], 16]],
    // bruggen over de lavastromen: route en plek
    bridges: [[0, [373, -57]], [0, [-397, -61]], [1, [-247, -28]]],
    arch: [292, 225],
    // vulkaan in het midden: x, z, straal van de voet, hoogte, straal van de krater
    cone: [10, -15, 235, 128, 34], isle: -1.5,
    // lava: line = stroom (halve breedte w, up = hoeveel breder boven op de berg), at = meer. De weg zelf blijft vrij, een stroom gaat onder een brug door. Wie ernaast rijdt koelt slechter af, wie van de weg raakt en erin belandt verhit snel
    lava: [
      { at: [10, -15], w: 27, crater: true }, { line: [[36, -12], [120, -30], [215, -8], [300, -36], [372, -57], [440, -58], [500, -80]], w: 4.6, up: 5 }, { line: [[-16, -15], [-100, -40], [-170, -20], [-262, -30], [-330, -62], [-398, -61], [-500, -70]], w: 4.6, up: 5 },
      { line: [[12, -42], [35, -130], [10, -215], [45, -290], [28, -322]], w: 4.2, up: 5 }, { at: [25, -334], w: 15 }, { line: [[16, 12], [60, 110], [25, 205], [40, 300]], w: 4, up: 5 }, { at: [35, 322], w: 13 }, { at: [335, 200], w: 11 },
      // langs de weg: gloeiende geulen naast de berm, zodat je de lava ziet zonder erdoorheen te rijden
      { line: [[338, 118], [352, 75], [366, 35], [372, -5], [356, -42]], w: 5, ditch: true }, { line: [[-358, -103], [-374, -80], [-377, -48], [-352, -12]], w: 5, ditch: true },
      { at: [150, -336], w: 12 }, { at: [-112, -416], w: 11 },
    ],
    land: { mesa: 0.0, tall: 0.62, dune: 0.8, step: 9, rocks: 900, bush: 0.22, stumps: 170, dust: 1.1,
      wild: [['droog', 1500, { from: 0.4, patch: 0.50 }], ['rooi2', 380, { from: 1.5, patch: 0.52 }]] },
    look: { tone: [0.066, 0.065, 0.071, 0.96], haze: [0.80, 0.84, 0.92], dust: [0.25, 0.375, 0.56], expo: 1.12, sun: [1.0, 0.77, 0.52], lava: 1 },
    real: { photos: ['lavawand', 'rots', 'zand', 'aarde', 'grind', 'modder'], rocks: 'keien', plants: 'wild', rock: [0.085, 0.078, 0.075], ground: [0.10, 0.092, 0.088], mud: [0.05, 0.045, 0.042] },
  },
  nevel: {
    name: 'Nevelwoud', desc: 'Dichte jungle vol watervallen. Je rijdt door een brede rivierbedding op de grootste af, dan erachterlangs door een grot en onder het water door naar buiten.', best: 'best.nevel', laps: 2,
    main: [
      [-60, 345, 4, 12, 0.2], [80, 350, 4, 12, 0.2], [215, 325, 6, 11, 0.4], [320, 255, 10, 10, 0.7], [345, 145, 15, 10, 0.8], [392, 40, 19, 10, 0.6], [350, -60, 22, 10, 0.7],
      [390, -170, 23, 10, 0.7], [330, -285, 20, 10, 0.6], [215, -335, 17, 10, 0.7], [112, -290, 14, 10, 0.8], [98, -185, 11, 10, 0.8], [180, -120, 10, 10, 0.5], [265, -72, 7, 11, 0.5], [290, -8, 4, 12, 0.3],
      [238, 24, 2.6, 17, 0.1], [150, 12, 2.6, 23, 0], [60, 2, 3.0, 26, 0], [-15, -14, 3.8, 20, 0.05], [-54, -72, 7, 11, 0.5], [-57, -140, 9, 10, 0.7], [-82, -194, 9.5, 10, 0.7], [-124, -204, 9.5, 11, 0.7], [-156, -168, 9, 11, 0.9],
      [-166, -100, 8.8, 9, 1], [-166, -35, 8.4, 9, 1], [-166, 35, 8, 9, 1], [-163, 100, 7.4, 9, 1], [-142, 172, 7, 11, 0.6], [-158, 240, 8, 11, 0.4], [-212, 278, 10, 11, 0.4], [-266, 232, 12, 10, 0.7],
      [-284, 130, 14, 10, 0.8], [-296, 20, 17, 10, 0.7], [-284, -90, 19, 10, 0.6], [-320, -182, 20, 10, 0.6], [-392, -140, 18, 10, 0.7], [-400, -20, 15, 10, 0.8], [-388, 100, 12, 10, 0.6], [-402, 215, 8, 10, 0.5], [-352, 318, 5, 11, 0.4], [-210, 350, 4, 12, 0.2],
    ],
    // buitenom: door het water en de nevel voor de grote waterval langs, terwijl de grot erachter loopt
    branch: [[-134, -164, 8.8, 9, 0.8], [-122, -122, 7.2, 9, 0.8], [-111, -78, 5.4, 9, 0.4], [-102, -36, 3.8, 10, 0.1], [-99, 6, 3.35, 10, 0], [-103, 54, 3.8, 10, 0], [-120, 112, 5.6, 8, 0.5]],
    fork: 22, merge: 28,
    jumps: [
      [0, [150, 340], 2.6, 28, 8], [0, [343, 170], 2.6, 26, 7, -1], [0, [366, -30], 2.8, 26, 7], [0, [275, -318], 2.4, 28, 8], [0, [150, 12], 2.4, 30, 9, 0, 1],
      [0, [-292, 66], 2.6, 26, 7], [0, [-296, -140], 2.4], [0, [-392, 62], 2.3, 26, 7], [0, [-285, 342], 2.6, 26, 7],
    ],
    mud: [[[260, 305], [335, 215]], [[368, -100], [368, -234]], [[-272, 215], [-286, 105]], [[-393, 126], [-388, 252]]],
    paths: [{ mud: 0, side: -1, off: 21, ease: 66 }, { mud: 1, side: 1, off: 21, ease: 66 }, { mud: 2, side: -1, off: 21, ease: 66, pre: 48, post: 50 }, { mud: 3, side: 1, off: 18, ease: 50 }],
    fords: [[[100, -232], 14], [[-164, 88], 10], [[-399, -18], 14]],
    arch: null,
    // grot langs de hoofdbaan, met een open raam achter de grote waterval. side: kant van het raam, zie cave.js
    cave: { from: [-166, -76], to: [-164, 78], at: [-166, 0], open: 31, high: 38, side: -1 },
    // watervallen. raam = voor het open raam van de grot, uitgang = over de weg heen, waar je de grot verlaat; anders naast de weg: plek langs de baan, kant, halve breedte en hoogte
    cascades: [{ raam: true, half: 21 }, { uitgang: true, half: 10 }, { at: [100, -232], side: 1, half: 6, high: 27 }, { at: [-399, -18], side: -1, half: 4, high: 30 }, { at: [-62, -118], side: 1, half: 3, high: 22, off: 9 }],
    river: { stream: [[-134, 2, 3.2, 12], [-112, -2, 3.2, 9], [-92, -6, 3.2, 8], [-60, 4, 3.15, 7], [-20, 6, 3.1, 6], [20, 14, 2.95, 7], [62, -14, 2.75, 7], [105, 6, 2.55, 6], [150, 26, 2.42, 7], [200, 30, 2.36, 7], [242, 48, 2.28, 9], [262, 72, 2.2, 11]], pools: [[-132, 0, 3.2, 21, 30], [266, 78, 2.2, 20, 17]] },
    land: { mesa: 0.05, tall: 0.72, dune: 1.25, step: 17, rocks: 640, bush: 0, plants: 2600, erode: 1, kinds: 0.4, dust: 0.22 },
    look: { tone: [1, 1, 1, 0], haze: [0.72, 1.05, 1.06], dust: [0.72, 0.80, 0.82], expo: 0.95, lush: 1 },
    real: { photos: ['zoutwand', 'rots', 'bladeren', 'bosgrond', 'grind', 'modder'], rocks: 'keien', plants: 'planten', rock: [0.17, 0.18, 0.10], ground: [0.12, 0.14, 0.05], mud: [0.12, 0.070, 0.040] },
  },
  hemel: {
    name: 'Hemelkam', desc: 'Smalle bergkam hoog boven de wolken. Spring over het ravijn, of rijd eromheen over de richel.', best: 'best.hemel', laps: 2,
    main: [
      [0, 352, 20, 13, 0.2], [120, 350, 20, 13, 0.2], [235, 325, 23, 11, 0.5], [318, 262, 28, 10, 0.8], [350, 165, 34, 10, 0.7], [402, 75, 39, 10, 0.5], [388, -30, 44, 10, 0.6], [318, -100, 49, 10, 0.8],
      [352, -200, 54, 10, 0.8], [300, -295, 58, 11, 0.6], [195, -345, 60, 14, 0.2], [85, -362, 60, 22, 0], [-35, -362, 59, 26, 0], [-145, -350, 57, 20, 0.05], [-250, -325, 54, 12, 0.4], [-345, -262, 50, 11, 0.6],
      [-385, -160, 45, 12, 0.5], [-388, -60, 40, 12, 0.5], [-388, 40, 28, 13, 0.5], [-388, 130, 20, 11, 0.6], [-340, 225, 17, 10, 0.7], [-245, 228, 18, 10, 0.7], [-192, 140, 22, 10, 0.8], [-205, 35, 27, 10, 0.8],
      [-150, -60, 32, 10, 0.8], [-50, -115, 36, 10, 0.6], [60, -85, 34, 10, 0.7], [120, 10, 30, 10, 0.8], [75, 110, 25, 10, 0.7], [-20, 180, 21, 10, 0.6], [-115, 230, 19, 10, 0.6], [-165, 300, 18, 11, 0.4], [-110, 350, 19, 12, 0.2],
    ],
    // de richel: om de kop van het ravijn heen, voor wie de grote sprong niet aandurft of te weinig vaart heeft
    branch: [[-360, -116, 42, 8, 0.6], [-322, -76, 39.5, 7, 0.7], [-306, -26, 35.5, 7, 0.7], [-321, 28, 30, 7, 0.7], [-360, 82, 24, 8, 0.6]],
    fork: 16, merge: 19,
    jumps: [
      [0, [178, 341], 2.4, 28, 8], [0, [398, 25], 2.6, 26, 7, 1], [0, [340, -160], 2.4], [0, [25, -363], 2.8, 30, 9], [0, [-222, -332], 2.4, 28, 8], [0, [-292, 232], 2.2, 24, 7], [0, [5, -108], 2.6, 26, 7, 1],
    ],
    // gap: de grote sprong. at = rand van de schans, len = hoe breed het ravijn daar is, head = hoe ver het naast de baan de berg in loopt, h en up = hoogte en oploop van de schans, drop = hoeveel lager je landt
    gap: { at: [-388, -62], len: 54, head: 46, h: 5, up: 36, drop: 4 },
    mud: [[[262, 310], [332, 232]], [[-198, 158], [-205, 48]], [[98, 72], [20, 152]]],
    paths: [{ mud: 0, side: -1, off: 21, ease: 66 }, { mud: 1, side: -1, off: 21, ease: 66 }, { mud: 2, side: 1, off: 21, ease: 66 }],
    fords: [[[225, -334], 14], [[-100, -92], 13]],
    arch: null, huts: [[60, 350], [-90, -360], [150, -355]],
    // abyss: hoogte van de wolkenzee. Buiten de lus valt de berg daarheen weg, binnen de lus staan de toppen
    abyss: -20, flags: [[-60, -362], [120, -362]],
    land: { mesa: 0, tall: 1, dune: 0.7, step: 9, rocks: 760, bush: 0, dust: 0.7, kinds: 0.8,
      wild: [['alp', 5200, { from: -0.2, reach: 30, patch: 0.42 }], ['rooi2', 900, { from: 1, patch: 0.50, size: 0.75 }], ['spar', 190, { from: 9, reach: 50, pow: 1, patch: 0.52, size: 0.75 }]] },
    look: { tone: [0.44, 0.43, 0.42, 0.94], haze: [1, 1, 1], dust: [0.95, 1.36, 2.0], sun: [1.0, 0.86, 0.69], expo: 0.74, peak: 20 },
    real: { photos: ['bergwand', 'rots', 'aarde', 'aarde', 'grind', 'modder'], rocks: 'keien', plants: 'wild', rock: [0.24, 0.235, 0.23], ground: [0.36, 0.355, 0.35], mud: [0.12, 0.095, 0.075] },
  },
  vlucht: {
    name: 'Hemelvlucht', desc: 'Spring dwars door de wolken, rijd over de bergrug met aan twee kanten de afgrond, en duik weer omlaag.', best: 'best.vlucht2', laps: 2,
    main: [
      [-60, 352, 4, 13, 0.2], [80, 356, 4, 13, 0.2], [215, 330, 5, 11, 0.4], [310, 262, 9, 11, 0.7], [285, 160, 17, 11, 0.7], [190, 118, 14, 11, 0.7], [215, 30, 22, 11, 0.6], [320, 10, 27, 11, 0.7], [392, -70, 34, 11, 0.7], [352, -160, 33, 11, 0.7],
      [402, -235, 41, 12, 0.5], [398, -302, 45, 13, 0.3], [353, -341, 47.5, 13, 0.2], [320, -330, 49.5, 13, 0.2], [283, -317, 51.5, 13, 0.2], [245, -303, 53.5, 13, 0.2], [180, -279, 64, 13, 0.1], [142, -265, 65, 11, 0], [104, -250, 66, 9, 0], [48, -243, 71, 8.5, 0], [-6, -213, 72, 8, 0], [-52, -195, 69, 9.5, 0], [-80, -185, 67, 11, 0],
      [-107, -175, 65.5, 13, 0.1], [-173, -151, 40, 17, 0.1], [-239, -127, 24, 20, 0.1], [-323, -96.5, 7, 22, 0.1], [-385, -60, 7, 19, 0.2], [-416, 4, 10, 16, 0.5], [-390, 92, 18, 12, 0.7], [-292, 122, 23, 11, 0.7], [-240, 40, 17, 11, 0.7], [-150, -5, 10, 12, 0.5], [-60, 40, 13, 12, 0.5], [20, 14, 22, 11, 0.6],
      [92, 40, 17, 11, 0.7], [112, 135, 9, 11, 0.7], [60, 222, 7, 12, 0.6], [-45, 232, 11, 11, 0.7], [-112, 152, 17, 11, 0.7], [-188, 188, 12, 11, 0.7], [-226, 262, 7, 11, 0.7], [-318, 222, 11, 11, 0.7], [-400, 252, 9, 12, 0.6], [-392, 335, 5, 12, 0.5], [-290, 364, 4, 13, 0.3], [-170, 352, 4, 13, 0.2],
    ],
    branch: [[149, 51, 19, 8, 0.6], [160, -50, 25, 7, 0.7], [240, -72, 31, 7, 0.7], [286, -145, 33, 8, 0.7]],
    fork: 5, merge: 9,
    jumps: [[0, [30, 356], 2.4, 28, 8], [0, [376, -205], 2.4, 26, 7, 1], [0, [-392, 60], 2.4, 26, 7], [0, [-100, 18], 2.6, 26, 7, -1], [0, [108, 100], 2.2, 24, 7], [0, [-268, 246], 2.2, 24, 7]],
    // sky: twee echte sprongen, zie flight.js. base = hoogte van het wolkendek, rise = hoeveel hoger het boven de aanloop hangt; moon = richting van de maan, recht voor je op de aanloop en op de rug; at = rand van de schans, len = meters lucht tot de overkant, h en up = hoogte en oploop van de schans, drop = hoeveel de overkant hoger (+) of lager (-) ligt, slope en run = hoe steil en hoe lang de landing afloopt
    sky: { base: 50, rise: 22, moon: [-0.906, 0.262, 0.333], up: { at: [245, -303], len: 42, h: 6.5, up: 34, drop: 0.5, slope: -0.07, run: 70 }, down: { at: [-107, -175], len: 14, h: 2.2, up: 22, drop: -7, slope: 0.31, run: 150 } },
    mud: [[[302, 226], [252, 138]], [[-345, 118], [-255, 66]], [[85, 195], [-20, 240]]],
    paths: [{ mud: 0, side: 1, off: 21, ease: 60, post: 46 }, { mud: 1, side: 1, off: 21, ease: 66 }, { mud: 2, side: 1, off: 21, ease: 66 }],
    fords: [[[268, 18], 13], [[-404, 290], 13]],
    arch: null, flags: [[300, -323], [-60, 352]],
    land: { mesa: 0.05, tall: 0.62, dune: 1.1, step: 12, rocks: 720, bush: 0, dust: 0.5, kinds: 0.8,
      wild: [['alp', 12000, { from: -0.4, reach: 34, patch: 0.28 }], ['helm', 1600, { from: 0.3, patch: 0.50, size: 0.9 }], ['rooi', 520, { from: 1.5, patch: 0.50, size: 0.75 }], ['sears2', 420, { from: 4, patch: 0.50 }], ['spar', 620, { from: 9, reach: 60, pow: 1, patch: 0.44 }]] },
    look: { tone: [0.40, 0.42, 0.32, 0.86], haze: [0.96, 1, 1.03], dust: [0.74, 1.14, 1.90], sun: [1.0, 0.93, 0.84], expo: 0.86 },
    real: { photos: ['bergwand', 'rots', 'aarde', 'aarde', 'grind', 'modder'], rocks: 'keien', plants: 'wild', rock: [0.24, 0.235, 0.23], ground: [0.21, 0.22, 0.13], mud: [0.12, 0.095, 0.075] },
  },
};
