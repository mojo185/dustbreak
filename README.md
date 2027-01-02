# Dustbreak

Off-road race in de browser: tot twaalf rijders, zeven soorten voertuigen (van motor en quad tot supercar en monstertruck), negen banen, drie spelmodi (vrij rijden, multiplayer en toernooi), schansen, modder, stof en crashes. Gebouwd met three.js, zonder bouwstap en zonder externe 3D-modellen of geluidsbestanden. Bijna alles wordt in code gemaakt; alleen rotsen, grond en de planten van Nevelwoud gebruiken foto's.

## Spelen

Lokaal: `npm start` en open http://localhost:8080.

| Actie | Toetsen | Controller (PlayStation / Xbox) | Telefoon |
| --- | --- | --- | --- |
| Sturen | pijltjes of WASD | linkerstick | pijlen links |
| Gas / rem | omhoog / omlaag | R2 en L2 / RT en LT | gas gaat vanzelf, knop Rem (met een controller aan je telefoon geef je zelf gas) |
| Boost | Shift | kruisje / A | knop Boost |
| Handrem | spatie | rondje of R1 / B of RB | |
| Terug op de baan | R | driehoek / Y | knop Reset |
| Rondkijken | | rechterstick; loslaten draait terug | |
| Menu (verder, herstarten, hoofdmenu) | P of Esc | Options / Start | knop Menu |
| Door de menu's | Tab en Enter | pijltjes of linkerstick, kruisje kiest, rondje gaat terug / A en B | tikken |
| Camera wisselen | C | vierkant / X | |
| Geluid, fps | M, F | | in het menu |

Het hoofdmenu heeft drie spelmodi. `Vrij rijden` is een losse race in je eentje: je kiest zelf de baan, het aantal ronden (1 tot 5), de bots, hun niveau en het weer. Het niveau (makkelijk, normaal of moeilijk) geldt ook in het toernooi en in je eigen kamer. `Multiplayer` is racen met vrienden in een kamer; daar kiest de host. Wie nooit een aantal ronden koos, krijgt het aantal dat bij de baan hoort (`laps` in `src/tracks.js`). `Toernooi` is nu één kampioenschap; je ziet er alle races met je uitslagen. Het spel onthoudt wat je het laatst koos.

In het kampioenschap rijd je dertien races van twee ronden: twee keer Rood Ravijn, Zoutgroeve, Lianenkloof en Vorstpas, en een keer Vuureiland, Schuimkust, Nevelwoud, Hemelkam en Hemelvlucht. In tien daarvan rijdt iedereen in dezelfde soort, of in een van twee soorten: supercars, motoren, quads tegen motoren, supercars tegen quads, supercars tegen rallytrucks, supercars tegen zware trucks, rallytrucks tegen buggy's, buggy's, zware trucks tegen rallytrucks en monstertrucks. Punten per plaats: 10, 8, 6, 5, 4, 3, 2, 1. Vanaf de tweede race start de leider achteraan. De stand blijft bewaard in de browser, en je mag per race een ander voertuig kiezen.

Van elke soort zijn er twee extra modellen om vrij te spelen, veertien in totaal. Ze rijden precies hetzelfde als het gewone model en zien er alleen anders uit. Soms staat erbij wat je kunt winnen (dan moet je eerste worden), soms alleen dat er iets te winnen is, en soms staat er niets en krijg je toch iets. Bij die laatste twee is een plek bij de eerste drie genoeg. De kampioen krijgt er nog een bij.

Boost verhit de motor. Bij een volle balk ontploft hij, piepjes waarschuwen vooraf. Komt de balk in het rood, dan wordt de steekvlam blauw en wild; aan het rijden verandert dat niets. Modder en sprongen koelen af, water nog veel sneller, en een geslaagde barrelroll ook. Boost je in het water, dan heffen opwarmen en koelen elkaar op en blijft de balk staan. Een barrelroll ontstaat alleen door het terrein, bij een scheve afzet of een harde klap. Een motor maakt geen barrelroll: de rijder trekt hem in de lucht recht, en bij een te hevige zwaai valt hij. Wie op zijn dak landt, is meteen total loss. Land je op een andere wagen, dan is de onderste meteen total loss. Alleen een echte ram, met de neus en met vaart, maakt een wagen stuk. Langs elkaar schuren of ergens achterop tikken niet, ook niet bij de monstertruck. Een voorligger rammen kan zonder jezelf uit te schakelen, tenzij je wagen al zwaar beschadigd is (rook uit de kap) of je vol op iets veel zwaarders knalt. De motor is het kwetsbaarst: een licht stootje vangt de rijder op, een flinke klap niet.

Rijd vlak achter een ander en je zit in zijn slipstream: minder tegenwind, dus tot 9% meer topsnelheid en wat meer trek. Het balkje `Slipstream` boven de snelheid loopt vol in ruim een seconde. Wijk je daarna uit, dan houd je de extra vaart nog even, genoeg om in te halen. Achter een truck werkt het verder en sterker dan achter een motor, en het werkt pas vanaf ongeveer 60 km/u. De bots doen het ook.

Naast elk modderstuk ligt een andere weg. Borden met `Droog pad` (op Vorstpas `Vaste grond`) wijzen naar een smalle richel boven de modder. Een motor, quad, buggy of supercar is daar vaak een tot twee seconden sneller, een zware truck kan beter breeduit door de modder, en die koelt ook de motor. De tegenstanders kiezen per splitsing wat bij hun voertuig past.

Langs de baan staat publiek, met tenten, busjes en vlaggen. Hekken, tonnen, kratten, banden en houten poorten kun je kapot rijden, dat kost alleen wat vaart. Bij een waarschuwingsbord kunnen rotsen naar beneden komen: een groot blok op volle snelheid raken is total loss, kleine stenen zijn alleen hobbels.

Onder `Licht en weer` kies je dag, zonsondergang, nacht of onweer (op Vorstpas een sneeuwstorm). Regen koelt de motor: de boost houdt het een kwart langer vol en koelt daarna twee keer zo snel af, voor iedereen, ook met de regen uit bij de beeldinstellingen. Verder verandert het weer alleen beeld en geluid. De orkaan op Schuimkust is de uitzondering: die hoort bij het rijden. Zodra de koploper op een derde van de race zit steekt hij op, en voor de finish is hij voorbij (in een race van een ronde komt hij later en blijft hij tot het eind). Rukwinden van zee duwen je opzij, een lichte wagen meer dan een zware en vooral in de lucht; achter kliffen en duinen sta je uit de wind. De golven lopen hoger het strand op, en een waterhoos slingert over de strandweg: hij trekt je naar zich toe en tilt je op als je erdoorheen rijdt. De regen koelt intussen je boost. Zet je hem uit bij de beeldinstellingen, dan is dat allemaal weg; in een kamer beslist de host. In het kampioenschap heeft elke race zijn eigen licht, en in een kamer kiest de host. Regen, bliksem en koplampen zijn te verminderen of uit te zetten bij de beeldinstellingen.

Na de finish zie je met `Herhaling` de mooiste crashes en sprongen van de race terug, deels in slow motion en vanuit filmische standpunten. Een tik of spatie gaat naar het volgende moment, `Stop` of Esc naar de uitslag. Na een race met vrienden kan dat zodra iedereen binnen is.

Op Vuureiland maakt lava de boost gevaarlijker: vlakbij loopt de balk tot 70% sneller vol en koelt de motor tot 70% trager af. De balk gloeit dan oranje. Je rijdt nooit door de lava: waar de weg een stroom kruist ligt een brug met leuning, en alleen wie ernaast belandt verhit heel snel en ontploft. Na elke lavastroom langs de weg ligt een warme bron, en die koelt net zo hard als ander water. Op de asvlakte is de weg twee keer zo breed.

Een keer per race barst de vulkaan uit, in de eerste ronde bij het begin van de asvlakte. Eerst rommelt de berg, daarna vliegen er gloeiende blokken over het eiland. Je ziet ze aankomen, maar waar ze neerkomen verraadt het spel niet: pas na de klap staat de krater op de kaart. Elke inslag blijft de rest van de race liggen: zes kraters met een blok op de ene helft van de weg (de andere helft blijft altijd vrij) en op de asvlakte een nieuwe schans. Een vol raak blok is total loss, over een krater rijden niet. Uitzetten kan met `Uitbarsting` bij de beeldinstellingen; in een kamer telt de keuze van de host.

In Nevelwoud rijd je door een brede rivierbedding op een waterval van veertig meter af. Daar splitst de weg: buitenom door het water ervoor langs, of door de grot erachter, met open ramen waar het water vlak langs valt. Aan het eind van de grot hangt een watergordijn over de weg. Water en nevel koelen je boost, en in de grot regent het niet.

Hemelkam ligt boven de wolken. De buitenkant van de weg is een afgrond: wie eraf rijdt, staat even later weer op de baan. Eén keer per ronde kom je bij een ravijn van 54 meter. Met vol gas spring je eroverheen, of je neemt links het pad eromheen, dat veilig is maar ongeveer vijf seconden kost. Verder liggen er een paar kleine schansen, en het hoogste stuk is extra breed. De lucht en de verte zijn berekend met atmosferische verstrooiing; die en de wolken hebben elk een eigen schakelaar.

Op Hemelvlucht begint de race diep in het dal. Je klimt naar een steile schans, vliegt dwars door een wolk en landt op de rug van een berg, met aan twee kanten een afgrond. Aan het eind van de rug brengt een tweede sprong je weer omlaag. Niets helpt mee in de lucht: met volle vaart (vanaf ongeveer 125 km/u) haalt elk voertuig de overkant, wie te langzaam is valt en staat even later op de rug. De wolk wordt achter je voertuig meegesleurd en waait in een paar tellen uit. Overdag en bij zonsondergang hangen er losse wolken en zie je het land onder je. Bij onweer ligt er een dicht dek: eronder regen en bliksem, erboven stralende zon. 's Nachts rijd je boven de wolken recht op de volle maan af. Oranje palen wijzen de weg.

Op Schuimkust rijd je langs zee over een breed strand. Elke acht seconden spoelt er een golf over de baan. Door de branding rijden remt wat af, maar koelt je boost; aan de landkant is het droog en ligt een schans. Langs het strand en in de duinen staan palmen; dicht bij de weg zijn de stammen hard. In de orkaan buigen ze diep door, en vlak bij de waterhoos worden ze naar hem toe getrokken.

Op Vorstpas zuigt de diepe sneeuw zoals modder, en ook daar blijven je sporen liggen. Op blauw ijs, zoals het bevroren meer, heb je veel minder grip: stuur en rem er vroeg.

Op Android installeer je het spel met `Installeer als app` in het menu. Het draait dan op volledig scherm vanaf een eigen icoon, ook zonder internet.

## Opbouw

- `src/tracks.js`: de gegevens per baan: route, schansen, modder, water, landschap en kleuren
- `src/jungle.js`, `src/foliage.js`: het oerwoud. Het eerste bepaalt waar bomen staan (ook voor botsingen) en welke schaduw ze geven (daarna ook `tools/build-pvs.mjs` draaien), het tweede tekent bomen, planten, lianen, de tempelpoort en de waterval
- `src/coast.js`: de zee als gegevens: kustlijn, strandhelling en golven. Alles volgt uit de klok van de race, dus iedereen in een kamer en elke herhaling ziet dezelfde golven. De natuurkunde en de shaders (`SURF`) gebruiken dezelfde formules: wijzig ze samen
- `src/sea.js`: de kust in beeld: water, schuim, pier, gestrand schip, vuurtoren, helmgras en meeuwen. Alleen op een baan met `sea: true`; `look.sea` kiest het natte zand. De details gaan uit met `q.surf` (instelling Zee)
- `src/cave.js`: grot, watervallen en rivier als gegevens (`cave`, `cascades` en `river` in `src/tracks.js`): hoe ze de hoogtekaart vormen, waar het dak hangt en waar water staat. De kaart kent maar een hoogte per plek, dus de grot is een kloof met een los dak
- `src/air.js`: atmosferische verstrooiing (Rayleigh, Mie en ozon) voor banen met `look.peak`: de hemel een keer in de shader, de nevelkleuren met dezelfde som in JavaScript. Uit met `q.air`
- `src/summit.js`: wolkenzee, flarden, verre toppen en vlaggen op Hemelkam. Instellen met `q.cloud`. Het ravijn (`gap`), de afgrond (`abyss`) en `flags` staan in `src/tracks.js`, de vorm in `src/world.js`
- `src/flight.js`: de twee sprongen van Hemelvlucht als gegevens (`sky` in `src/tracks.js`): de vorm van de schansen, landingen en bergrug, waar de wolken hangen (`lid`, `banks`), en wie er gevallen is. Zonder three.js. Daarna `tools/build-pvs.mjs` draaien
- `src/clouds.js`: wat er op Hemelvlucht in de lucht hangt. Losse wolken, of bij onweer en nacht (`covered` in `src/light.js`) een dicht dek van onderen en van boven. Bij een dek zit de camera altijd aan een kant, dus licht, nevel en spiegelingen kennen per kant een stand (`through` in `src/shading.js`), en wat aan de andere kant ligt wordt niet getekend (`src/culling.js`)
- `src/volume.js`: volumetrische wolken: de wolk bij elke sprong, het wolkspoor achter een wagen (een vaste voorraad die wordt hergebruikt, de speler en wie dichtbij is eerst) en losse wolken als eenmalig gemaakte plaatjes daarvan. Het aantal stappen hangt af van de afstand en van `q.cloud`. Losse deeltjes om de koets: `shroud` in `src/main.js`
- `src/cascade.js`: tekent het dak van de grot, het vallende water, de rivier, de nevel en de regenboog. Nevel instellen met `q.mist`
- `src/shape.js`: bouwdoos voor plantvormen, gedeeld door `src/foliage.js` en `src/flora.js`
- `src/flora.js`, `textures/planten*`: dezelfde soorten van gefotografeerde bladeren van [Poly Haven](https://polyhaven.com) (CC0), op een baan met `real.plants`. `tools/fetch-plants.py` haalt ze op en legt ze op een plaat. Uit met `q.flora = false`; lukt het laden niet, dan tekent `src/foliage.js` de bladeren zelf
- `src/winter.js`: de sneeuwbaan in beeld: sparren, ijspegels, ijsboog, berghutten, stoeltjeslift en vallende sneeuw (`flakes` per beeldkwaliteit in `src/main.js`). Waar bomen en hutten staan, bepalen `src/jungle.js` en `src/world.js`. `look.snow` kiest de sneeuwversie van de shaders, `land.slick` het gripverlies op ijs
- `src/world.js`: maakt van die gegevens een wereld: routes, hoogtekaart, schansen, modder en vooraf berekend zonlicht
  Rotsruggen die afsnijden voorkomen staan in `ridges`. Droge paden staan per baan in `paths` in `src/tracks.js`: welk modderstuk, aan welke kant en hoe ver van de baan. `node tools/paths.mjs` meet per pad hoeveel seconden elk voertuig er wint of verliest
- `src/gear.js`: lijf en kleding van alle bestuurders: pak, beschermers, helm met bril, handschoenen, laarzen en rugzak. `kit()` kiest de kleuren: een donker pak met banen in de kleur van de rijder. Stof, krassen en vuil zitten in `carMaterial` in `src/shading.js`. Hoe ze bewegen staat in `src/crew.js`
- `src/axles.js`: draagarmen, assen, veerpoten en naven die de wielen zichtbaar aan het voertuig vasthouden (alleen beeld)
- `src/vehicle.js`: rijgedrag, vering, botsingen en de eigenschappen per voertuig (`SPECS`)
  Een nieuw voertuig heeft een regel in `SPECS` nodig, een vorm in `shapes` en `PART` (`src/carmodels.js`) en een motorklank in `ENGINES` (`src/synth.js`)
- `src/treads.js`: bandensporen op droge grond: afdruk van het profiel, opgeworpen rand en schaduw in de geul, berekend in de shader. De bodem wordt ermee vermenigvuldigd, dus zijn foto's en schaduwen blijven. Een vaste voorraad stukjes per wiel, het oudste wordt hergebruikt. Bij modder en diepe sneeuw lopen ze uit: daar maakt `src/soil.js` de geulen
- `src/soil.js`: de modderlaag. Een raster van 25 cm boven op de hoogtekaart waar banden geulen in drukken die de hele race blijven liggen. Zware wagens drukken dieper, verse modder zuigt meer dan een vastgereden spoor
  In beeld loopt de modder over in de weg: `mudEdge()` in `src/shading.js` maakt de rand doorzichtig en grillig, en de grond ernaast is al vochtig. Voor het rijden verandert dat niets
- `src/world.js` legt ook de doorwaadbare plassen vast (`fords`)
- `src/life.js`, `src/spectacle.js`: het leven op de baan. Het eerste bepaalt waar publiek en spullen staan, welke rotsen vallen en hoe de helikopters vliegen (zonder three.js), het tweede tekent dat en maakt er stof en geluid bij
- `src/volcano.js`: het vulkaaneiland in beeld: basaltzuilen, verbrande stammen, bruggen, zee, rookpluim, lavafontein, as en vonken (`fume` en `ash` per beeldkwaliteit). `lava`, `bridges`, `cone` en `isle` in `src/tracks.js` bepalen waar alles ligt, `LAVA` in `src/vehicle.js` wat het met de boost doet, `look.lava` kiest de lavaversie van de shaders
- `src/net.js`: samen racen. De kamer, een gelijke klok en auto's die op een ander toestel rijden. Elk toestel rekent zijn eigen auto uit, de host ook de bots. Verhoog `PROTO` als berichten of rijgedrag veranderen
- `src/link.js`: de verbinding. Eerst rechtstreeks (WebRTC); alleen het kennismaken loopt dan, versleuteld, via openbare Nostr-doorgeefpunten. Lukt dat na 7 seconden niet, dan gaat die ene gast via het tussenstation
- `src/relay.js`, `relay/`: het tussenstation, een gratis Cloudflare Worker die berichten doorgeeft. Zie `relay/README.md`
- Het hoofdmenu staat in `src/main.js`: `part` is het deel dat open is (`home`, `vrij` of `cup`), `openPart()` wisselt. Wisselen laadt niets, `launch()` laadt zo nodig de baan bij het starten. Multiplayer is het scherm van `src/lobby.js`
- `src/lobby.js`, `src/bots.js`: de schermen voor een kamer en voor de voertuigen van de bots
- `src/draft.js`, `src/slip.js`: slipstreamen. Het eerste rekent uit hoe diep een wagen in het zog van een ander zit (`DRAFT` stelt de kracht in), het tweede tekent de luchtstrepen voor de speler. Uit met `q.slip = false`; de snelheid verandert daar niet door. Hoe graag een bot het doet staat als `zuig` in `DRIVERS`
- `src/race.js`: wedstrijdverloop, ronden en posities
- `src/cup.js`: het kampioenschap: races en hun voertuigsoorten (`RACES`), punten, stand, startopstelling en prijzen
- `src/garage.js`: de extra modellen en welke je hebt. De vormen staan in `src/models.js`, `src/photo.js` maakt het portret bij de uitslag
- `src/driver.js`: het brein van de tegenstanders. Per rijder staan karakter en vaardigheden in `DRIVERS`: tempo, agressie, foutgevoeligheid, routevoorkeur, verdedigen en wrok. De drie niveaus staan in `LEVELS`; `node tools/levels.mjs 3 ravijn` meet op een baan hoe een vaste speler het tegen elk niveau doet
- `src/shading.js`, `src/post.js`, `src/effects.js`: licht, materialen, nabewerking, stof en modder. Stof, rook en vuur worden apart op halve resolutie getekend, zodat dikke wolken betaalbaar blijven
- `src/landscape.js`, `src/carmodels.js`: decor en voertuigen
- `src/textures.js`, `textures/`: fototexturen van [Poly Haven](https://polyhaven.com) (CC0), per baan zes stuks, gekozen met `real.photos` in `src/tracks.js`. De shader kiest de kleur, de foto geeft de variatie. `python3 tools/fetch-textures.py` haalt ze op en maakt ze klaar. Uit met `q.photo = false`; lukt het laden niet, dan gebruikt de baan de texturen uit code
- `src/scan.js`, `textures/keien*`: gescande rotsen van [Poly Haven](https://polyhaven.com) (CC0), gekozen met `real.rocks` in `src/tracks.js`. `tools/fetch-rocks.py` maakt van een scan met zo'n 100.000 driehoeken drie lichte vormen (2400, 1000 en 220) en bewaart elke barst in een foto. Uit met `q.scan = false`; lukt het laden niet, dan tekent de baan de stenen uit code
- `src/bounce.js`: weerkaatst licht op alle banen, met per baan de kleur van rots, grond en modder uit `real`. Rekent tijdens het laden per vakje van 4 meter uit hoeveel licht rotsen en zand aan elkaar doorgeven, voor elk soort licht. Uit met `q.bounce = false`
- `src/gale.js`, `src/hurricane.js`: orkaan met `gale: [begin, eind]` in `src/tracks.js`. Het eerste bestand zegt wanneer hij komt, hoe hard de rukwinden zijn en waar de waterhoos loopt (`blow` in `src/vehicle.js` past dat op de wagens toe), het tweede tekent de waterhoos (een straal door draaiende nevel, op halve resolutie, met minder stappen als hij ver weg is), de brokstukken erin (vaste voorraden die de grafische chip zelf laat rondvliegen) en rondvliegende rommel.
- `src/palms.js`: de palmen op Schuimkust en hoe ze meebuigen met de wind. Waar ze staan, bepaalt `plantPalms` in `src/jungle.js` met `land.palms` in `src/tracks.js`. Uit met `q.gale = false`
- `src/weather.js`: zandstorm die tijdens de race opsteekt en wegtrekt, via de nevel die elk materiaal al heeft. Per baan met `storm: [begin, eind]` in `src/tracks.js`, uit met `q.storm = false`
- `src/sand.js`: de zandstorm van dichtbij: een sluier van zand, gerekend op een kwart van de resolutie, en een vaste voorraad korrels voor de camera
- `src/light.js`: licht en weer van een race: dag, zonsondergang, nacht en onweer, als verhouding tot de dag. `shine()` in `src/shading.js` zet ze in de shaders. In een kamer kiest de host, in het kampioenschap staat het per race in `src/cup.js`
- `src/lamps.js`, `src/rain.js`: koplampen en het zoeklicht van de helikopter; regen, spatten en bliksem. Wanneer het bliksemt volgt uit `race.seed` en `race.time`, dus iedereen in een kamer ziet dezelfde flitsen. Los te zetten met `q.lamps`, `q.rain` en `q.bolt`
- `src/film.js`: de beeldstand "film": bewegingsonscherpte per wagen, schaduw in hoeken en onder wagens, en zonlicht in het stof. Los te schakelen met `post.film.on`
- `src/calm.js`: rustig beeld (TAA, `Randen verzachten: Rustig`): telt opeenvolgende, telkens iets verschoven beelden bij elkaar op. Gebruikt de beweging uit `src/film.js`. Een nieuw soort ding dat zelf beweegt hoeft niets te doen: wat niet past wordt bijgeknipt
- `src/drops.js`, `src/lens.js`: modder, water en regen op de cameralens. `drops.js` rekent (los te testen met `node tools/lenstest.mjs`), `lens.js` tekent een klein hoogtekaartje en de eindpas in `src/post.js` maakt er breking en modder van. Zonder spatten kost het niets
- `src/heatbar.js`: de boostbalk. Vuur bij opwarmen, blauw met stoom en druppels bij afkoelen (`node tools/heattest.mjs`). Uit te zetten met `Boostbalk` bij de beeldinstellingen
- `src/settings.js`: de beeldinstellingen. Een nieuw zwaar effect krijgt een regel in `OPTIONS` en een beginstand in `complete()`; `choose()` in `src/main.js` past de keuze meteen toe. 4K (`uhd`) is alleen te zien op een scherm met genoeg beeldpunten (`is4K`); boven 4,5 miljoen beeldpunten rekent `src/post.js` gloed, stof en filmpassen een stap kleiner
- `src/pace.js`: de tempobewaker, die het 3D-beeld kleiner rekent als het spel te traag wordt en het ritme, dat elk beeld even lang laat staan (`node tools/pacetest.mjs`)
- `src/warm.js`: tekent tijdens het laden alles een keer, ook wat verborgen is, zodat er onderweg geen vormen, texturen of shaders meer bij komen
- `src/dents.js`: schade aan het plaatwerk. Elke klap drukt de vorm rond de geraakte plek in en deuken stapelen zich op; onderdelen raken los, gaan klapperen en vallen eraf. Alleen beeld, de botsingen zelf rekenen met de vaste vorm
- Achterkanten: `tail` in `hull()` (`src/carmodels.js`) rondt de achterkant af, `lamp`, `pipe` en `diff` zijn losse bouwstenen, en `back` in een vorm zet nummer en logo achterop
- Boostvlammen: `src/jets.js` tekent per uitlaat een steekvlam, alles samen in een tekenopdracht. `exhaust` in een vorm is de lijst mondingen: `[x, y, z, straal, richting x, y, z]`, zonder richting blaast de pijp recht naar achteren. Verplaats je een pijp, pas dan ook die regel aan. Boven `HOT` (`src/heatbar.js`) wordt de vlam blauw en wild: dat rekent de shader uit, met alleen wat blauwe vonken (`BLUE`) uit de vaste deeltjesvoorraad, tot 60 meter
- Voorkanten en naden: `nose` in `hull()` buigt de neus naar binnen en `edge` rondt de schouder af. De naden rond deuren en motorkap tekent de shader (`uSeam`), op de plek uit `SEAMS` of `zones()`, dus teken ze niet als losse balkjes. Onderdelen in de kleur `CHROME` spiegelen vanzelf
- Afspoelen: in diep water weekt `grime()` de modder los (`soak`) en loopt hij van onderen en in slierten weg (`uRinse` in `src/shading.js`). Het opspattende water is `SHEET`, met modder erin `SILT` (`src/effects.js`)
- `src/crew.js`: de bestuurders. Een pop met botten die meebeweegt met sturen, klappen en sprongen; de vorm zit in die van de auto, dus dat kost geen extra tekenopdracht
- `src/intro.js`: de filmische start in drie shots. Overslaan met een tik, spatie of Enter; `Herstart race` slaat hem altijd over
- `src/replay.js`: de herhaling. `Recorder` schrijft tijdens de race alleen kale getallen weg (enkele microseconden per beeld), `highlights()` kiest de momenten, `Director` zoekt camerastanden met vrij zicht en `Replay` speelt af met schaduwwagens, zodat stof, vuur en geluid opnieuw ontstaan. Een nieuw veld van een wagen dat je in beeld ziet, moet ook in `step()` en `pose()` (`node tools/replaytest.mjs`)
- `src/culling.js`, `src/pvs.js`: overslaan wat achter wanden, buiten beeld of te ver weg is. Draai `node tools/build-pvs.mjs` na elke wijziging aan `src/world.js` of `src/tracks.js`
- `src/synth.js`, `src/music.js`: alle klanken en de muziek, in code uitgerekend door `src/audioworker.js`
- `src/audio.js`: afspelen, plaatsen en mengen, plus de versnellingen die je hoort
- `src/app.js`, `sw.js`, `manifest.webmanifest`: het spel als app. Online komt altijd de nieuwste versie, de opslag is er voor spelen zonder verbinding. Zet een nieuw bestand ook in `FILES` in `sw.js` (`npm test` meldt een vergeten bestand)
- `src/main.js`: menu, camera, HUD en spelverloop

`node tools/simtest.mjs --baan=zout` rijdt alleen de races op een baan. `npm test` controleert de klanken, rijdt volledige races zonder beeld en kijkt of alle wagens finishen. `node tools/rivals.mjs` meet per tegenstander hoe vaak hij ramt, fouten maakt, crasht en welke route hij kiest.

De map `vendor/` bevat three.js 0.186 (MIT), het lettertype Anton (OFL) en Trystero 0.27.0 (MIT) voor samen racen. De foto's in `textures/` zijn van Poly Haven (CC0): cliff_side, rock_face_03, sandy_gravel_02, red_laterite_soil_stones, terrain_red_01, brown_mud_03, marble_cliff_06, mud_cracked_dry_03, mud_cracked_dry_riverbed_002, mossy_rock, forest_leaves_03, forest_ground_04, marble_cliff_02, snow_02, aerial_beach_01, dark_rock_02 en de rotsen namaqualand_boulder_02 tot en met namaqualand_boulder_06. Trystero opnieuw bundelen: `npm i trystero@0.27.0 esbuild`, een bestand met `export { joinRoom } from 'trystero'`, en dan `esbuild --bundle --format=esm --minify --target=es2022`.
