# Plan: Garden Games

Werktitel: **Garden Games** (projectmap `GardenGames`). Makers: Sander (Windows) en Thomas (MacBook), elk met een eigen Claude.
Status op 22 december 2026: alleen dit plan bestaat. Er is nog geen code. De repository staat op https://github.com/Thomas-Vos/GardenGames.

## Voor Thomas
1. Lees dit plan en geef door wat je anders wilt.
2. Haal de laatste versie van de repository op.
3. Je hebt alles al geïnstalleerd. Controleer in Terminal of beide opdrachten een versienummer geven:
   ```bash
   git --version
   ```
   ```bash
   node --version
   ```
4. Geef dit bestand aan je Claude met deze tekst:
   > Lees PLAN.md. Leg kort uit wat we gaan maken en controleer of mijn MacBook er klaar voor is. Bouw nog niets voordat Sander en ik het eens zijn over wie de basis maakt.
5. Staat de lobby in de repository? Haal hem dan op en test samen.

## Voor Claude (bij Sander en bij Thomas)
- Vraag altijd toestemming voordat je iets installeert, maakt, wijzigt, uitvoert of pusht.
- Praat Nederlands en leg technische keuzes in gewone taal uit.
- Maak geen tweede versie van de basis. Staat er nog geen code in de repository, help dan alleen met de voorbereiding tot Sander en Thomas afspreken wie de basis bouwt.
- Je ziet het gesprek van de andere Claude niet. Zet afspraken die beiden moeten kennen in dit bestand.
- Haal de laatste versie op voordat je begint, werk op een eigen branch en houd je aan één taak tegelijk.
- Het project moet op Windows én macOS werken. Gebruik geen scripts die maar op één systeem draaien, let op hoofdletters in bestandsnamen en laat Git de regeleinden gelijk houden met `.gitattributes`.
- Gebruik een eigen naam, eigen beelden en eigen geluiden. Kopieer niets uit Pigeon Agents.

## Het spel
Een social deduction-shooter in de browser, geïnspireerd op Pigeon Agents. Spelers zijn geheime agenten, vermomd als duif, tussen een zwerm gewone AI-duiven. Alle gamemodes spelen zich af in een achtertuin en deels in het huis dat erbij hoort.

- **Opgaan in de menigte:** rustig lopen en kruimels pikken, net als de AI-duiven.
- **Verrekijker:** duiven van afstand bestuderen.
- **Schieten:** een schot kan een agent uitschakelen, maar verraadt de schutter aan iedereen in de buurt.
- **Later:** wapens craften met spullen uit de tuin en het huis.

### De map: achtertuin en huis
Eén map voor alle gamemodes, gezien vanaf duifhoogte. Een tuinstoel is dus groot en een schutting is een muur. Voorstel voor de indeling:

- **Achtertuin (grootste deel):** gazon, terras met tuintafel, schuurtje, moestuin, vijver, boom en schutting. Hier lopen de meeste duiven.
- **Huis (kleiner deel):** keuken en woonkamer, bereikbaar via een open tuindeur en een tweede ingang, zoals een kattenluik. Zo zit niemand binnen vast.
- **Verschil in spel:** buiten is er veel zicht en een grote menigte. Binnen zijn er meer schuilplekken, maar minder duiven, dus val je sneller op.
- AI-duiven lopen ook naar binnen, anders is elke duif in huis meteen verdacht.
- Een gamemode kan eigen startplekken gebruiken of een deel van de map afsluiten.

## Gemaakte keuzes
| Onderwerp | Keuze |
|---|---|
| Beeld | 3D in de browser met Three.js |
| Online | Peer-to-peer via PeerJS, zonder eigen server |
| Lokaal draaien | Vite |
| Tests | Vitest |
| Taal | JavaScript |
| Samenwerken | Privé-repository op GitHub |

### Zo werkt de verbinding
- De host maakt een kamer en deelt de code. PeerJS koppelt die code aan de browser van de host.
- PeerJS gebruikt hiervoor zijn eigen gratis server. Wij beheren niets. Het spelverkeer gaat daarna meestal rechtstreeks tussen de browsers.
- De browser van de host berekent het spel. Andere spelers verbinden alleen met de host en sturen hun invoer.
- Stopt de host, dan stopt de kamer. Het tabblad van de host moet zichtbaar blijven.
- Op sommige netwerken lukt een directe verbinding niet. Dan is een TURN-server nodig; dat bekijken we pas als het gebeurt.
- Spelers kunnen elkaars IP-adres achterhalen en de host kan technisch gezien vals spelen. Onder vrienden is dat acceptabel.

## Mijlpaal 1: de lobby
Dit bouwen we als eerste. Nog geen tuin, duiven of schieten.

**Wat erin zit**
- Naam invullen, dan "Kamer maken" of "Meedoen met code"
- Korte kamercode met kopieerknop, zonder tekens die op elkaar lijken (zoals O en 0)
- Spelerslijst die bij iedereen direct bijwerkt
- De host kiest de gamemode; iedereen ziet die keuze
- "Klaar"-knop per speler
- Startknop voor de host, bruikbaar vanaf twee spelers als iedereen klaar is
- Na "Start" gaat iedereen naar een simpel testscherm met de spelers en de gekozen modus
- Duidelijke meldingen: code bestaat niet, PeerJS onbereikbaar, verbinding mislukt, speler weg, host gestopt

**Berichten tussen browsers** (elk bericht heeft een `type` en een protocolversie `v`)

| Bericht | Van | Inhoud |
|---|---|---|
| `join` | speler | naam |
| `ready` | speler | klaar of niet |
| `lobby` | host | volledige lobby: spelers, klaar-status, modus |
| `start` | host | gekozen modus |
| `error` | host | reden, bijvoorbeeld kamer vol of andere versie |

De host controleert elk bericht. Namen worden als gewone tekst getoond, nooit als HTML. Voorstel voor het maximum: 8 spelers.

**Af wanneer**
- [ ] Twee browservensters op één computer kunnen samen een lobby in en starten
- [ ] Een verkeerde code, een vertrekkende speler en een stoppende host geven een duidelijke melding
- [ ] Sander (Windows) en Thomas (MacBook) zien elkaar in de lijst vanuit hun eigen huis en kunnen samen starten
- [ ] De lobby werkt in Chrome en in Safari

## Mijlpaal 2: het basisspel
- [ ] Eenvoudige achtertuin met een duif die kan lopen en pikken, camera erachter
- [ ] Spelers zien elkaar bewegen
- [ ] Ongeveer 40 AI-duiven met dezelfde snelheid en animaties als spelers
- [ ] Huis erbij: keuken en woonkamer met twee ingangen, waar AI-duiven ook komen. De camera mag binnen niet door muren gaan
- [ ] Verrekijker
- [ ] Schieten, met een zichtbaar en hoorbaar schot

**Belangrijke regel:** de host stuurt alle duiven in hetzelfde formaat, zonder te verraden welke een speler is. Elke speler hoort alleen welke duif van hemzelf of haarzelf is.

## Mijlpaal 3: gamemodes
Bouwvolgorde van boven naar beneden. In de lobby zijn ze al te kiezen; ze werken pas vanaf deze mijlpaal.

| Modus | Hoe het werkt | Einde |
|---|---|---|
| **Deathmatch** | Na een uitschakeling kom je terug als een andere duif. Agent raken: punt erbij. Gewone duif raken: punt eraf | Tijd is op; meeste punten wint |
| **Free for All** | Eén leven, ieder voor zich. AI-agenten kunnen de ronde aanvullen | Eén agent over |
| **Impostor Finder** | Een of meer spelers verstoppen zich als duif, de rest zoekt. Zoekers hebben weinig kogels; een gewone duif raken kost er één extra. Daarna wisselen de rollen | Alle impostors gevonden, kogels op of tijd voorbij |

Elke modus krijgt een eigen bestand met instellingen, score, gevolgen van een uitschakeling en het einde van de ronde.

## Mappen
```
GardenGames/
  CLAUDE.md          regels voor beide Claudes
  PLAN.md            dit plan
  src/main.js        start van het spel
  src/lobby/         schermen van de lobby
  src/net/           PeerJS, host, speler en berichten
  src/sim/           spelregels en AI-duiven, zonder 3D of netwerk
  src/sim/modes/     één bestand per gamemode
  src/render/        achtertuin, huis, duiven en camera
  src/input/         toetsenbord en muis
  tests/             automatische tests
```

## Volgorde van de start
1. [ ] Sander en Thomas zijn het eens over dit plan
2. [x] Thomas heeft alles geïnstalleerd op de MacBook
   [x] Git en Node.js staan op de Windows-computer van Sander
3. [x] Thomas heeft de repository gemaakt en Sander heeft toegang
4. [ ] Project en lobby gebouwd, lokaal getest en op GitHub gezet
5. [ ] De ander haalt het project op en start het met `npm install` en `npm run dev`
6. [ ] Lobbytest tussen beide huizen, met dezelfde versie van de code
7. [ ] Verder met mijlpaal 2

## Samenwerken na de start
Er is geen vaste taakverdeling. Kies een open taak, zet je naam erachter en push dat, zodat de ander het ziet. Is de taak klaar en getest, maak dan een pull request. De ander speelt het even en voegt het samen.

## Nog samen te beslissen
- Klopt de voorgestelde indeling van de achtertuin en het huis?
- Zijn zoekers in Impostor Finder herkenbaar? Voorstel: ja.
- Hoe lang duurt een ronde? Voorstel: 5 minuten.
- Hoeveel kogels krijgt een zoeker? Voorstel: 5.
