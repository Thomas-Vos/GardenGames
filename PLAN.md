# Garden Games

*Werktitel*

## Het idee
Een online 3D-spel in de browser, geïnspireerd op Pigeon Agents. Je bent een geheim agent, vermomd als duif, tussen een zwerm gewone AI-duiven. Je probeert de andere spelers te ontmaskeren en uit te schakelen voordat zij doorhebben wie jij bent.

- **Opgaan in de menigte:** rustig rondlopen en kruimels pikken, net als de AI-duiven.
- **Verrekijker:** duiven van een afstand bekijken om te zien wie zich verdacht gedraagt.
- **Schieten:** je kunt een andere speler uitschakelen, maar een schot verraadt je aan iedereen in de buurt.
- **Wapens craften:** komt later.

## De wereld
De eerste map is een achtertuin met een deel van het huis. Later komen er meer maps bij. Het spel is daarom universeel opgezet: elke gamemode werkt op elke map, en een nieuwe map kan erbij zonder de spelregels aan te passen.

Je ziet alles vanaf duifhoogte: een tuinstoel is enorm en een schutting is een muur.

## Grafische stijl
Low poly 3D met grove, simpele textures. Dit geldt voor alles: duiven, voorwerpen en alle maps.

## Techniek
Het spel draait in de webbrowser. Spelers hoeven niets te installeren.

| Onderdeel | Waarmee |
|---|---|
| Spel en lobby | TypeScript |
| 3D-beeld | Three.js |
| Samen online | PeerJS (peer-to-peer, zonder eigen server; de browser van de host berekent het spel) |
| Invulvelden, zoals de kamercode | HTML en CSS |
| Draaien en testen | Vite en Vitest |

De low poly duiven en voorwerpen worden eerst zoveel mogelijk in code gemaakt. Eigen modellen, bijvoorbeeld uit Blender, kunnen later.

## De lobby
De lobby is geen los menu: **de tuin is het menu**. Je loopt meteen als duif rond en ziet je vrienden daar ook lopen.

### Bij elkaar komen
1. Je start het spel en staat als duif in je eigen tuin.
2. Op een houten bordje aan de schutting staat jouw kamercode.
3. Een vriend loopt in de eigen tuin naar het bordje en vult jouw code in.
4. De vriend landt in jouw tuin. Jullie zien elkaar lopen, met namen boven de duiven.

### De tuin
Gebaseerd op een echte tuin, met gras in plaats van tegels.

```
  [groen buurhuis]             [poort]
 +--------- schuur, raam ------+-----+
 |   plant    HANGMAT    plant       |
 S                                   |
 C  rieten                  statafel |
 H  stoel        GRAS       lantaarns| HUIS
 U                                   | raam
 T  BORDJE     o   o   o    bloempot |
 T  met code   voerbakken            |
 I  bankje    [ blauw-wit kleed ]    |
 +-----------------------------------+
```

- Een hoge schutting van houten planken met een snoer lampjes
- Een grijsblauwe stenen schuur met een donker raam, een rek aan de muur en een houten poort ernaast
- Een gestreepte hangmat met planten ernaast
- De grijze muur van het huis met een raam
- Een rieten stoel, een bankje, een statafel met lantaarns en een bloempot met roze bloemen
- Een blauw-wit kleed op het gras, waar spelers binnenkomen
- Zonnig weer met een blauwe lucht

### Voerbakken als knoppen
Je loopt naar een voerbak en pikt erin om hem te gebruiken.

| Voorwerp | Wat het doet |
|---|---|
| **Bordje aan de schutting** | Toont je kamercode en laat je de code van een vriend invullen |
| **Voerbak Gamemode** | De host kiest de gamemode; iedereen ziet de keuze op de bak |
| **Voerbak Instellingen** | Naam, geluid en muisgevoeligheid |
| **Voerbak Start** | Pikken betekent "klaar". Is iedereen klaar, dan telt het spel af |
| **Voerbak Map** (later) | De host kiest de map, zodra er meer dan één is; iedereen ziet de keuze op de bak |
| **Voerbak Uiterlijk** (later) | Kleur of hoedje voor je duif, alleen zichtbaar in de lobby, want in het spel zou het je verraden |

`Esc` opent dezelfde opties als gewoon menu.

## Gamemodes

| Modus | Hoe het werkt | Wie wint |
|---|---|---|
| **Deathmatch** | Na een uitschakeling kom je terug als een andere duif. Een speler raken levert een punt op, een gewone duif raken kost een punt | De meeste punten als de tijd op is |
| **Free for All** | Eén leven, ieder voor zich | De laatste duif |
| **Impostor Finder** | Een of meer spelers verstoppen zich als duif, de rest zoekt. Zoekers hebben weinig kogels, en een gewone duif raken kost er één extra. Daarna wisselen de rollen | De zoekers als ze iedereen vinden, anders de impostors |

## Ideeën die nog open zijn
Deze ideeën worden nu nog niet gemaakt. De code houdt er wel rekening mee, zodat ze later makkelijk toe te voegen zijn.

- **Huis:** keuken en woonkamer, met een open tuindeur en een kattenluik als ingangen. Binnen zijn meer schuilplekken maar minder duiven, dus val je sneller op.
- **Extra's in de tuin:** moestuin, vijver of boom.
- **Impostor Finder:** zijn de zoekers herkenbaar, en hoeveel kogels krijgen ze?
- **Rondes:** hoe lang duurt een ronde?
- **Weinig spelers:** vullen AI-agenten de ronde aan?
