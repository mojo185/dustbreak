# Tussenstation

Geeft raceberichten door voor wie niet rechtstreeks kan verbinden. Draait als `dustbreak-tussenstation` op Cloudflare, op het adres in `src/relay.js`. Het spel gebruikt het alleen als WebRTC niet lukt.

**Blijft gratis.** Het draait op Workers Free. Is het tegoed van de dag op (100.000 verzoeken of 13.000 GB-s), dan weigert Cloudflare tot 00:00 UTC en werkt alleen rechtstreeks verbinden nog. Zet hier nooit Workers Paid of een andere betaalde dienst voor aan. TURN van Cloudflare staat er bewust niet in, want dat rekent per GB.

**Zuinig.** In de wachtkamer slaapt de kamer (WebSocket Hibernation). Tijdens een race gaan er 10 standen per seconde per gast en 10 bundels van de host. Na de race stopt dat, en zonder host sluit de kamer meteen.

**Proberen:** `npx wrangler dev --var ORIGINS:http://localhost:8080` in deze map, met het adres in `src/relay.js` tijdelijk op `ws://localhost:8787`. `node tools/relaytest.mjs` test zonder Cloudflare.

**Bijwerken:** `npx wrangler deploy` in deze map. Een push naar GitHub werkt het tussenstation niet bij.
