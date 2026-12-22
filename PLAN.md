# Garden Games

*Werktitel*

## Het idee
Een online 3D-spel in de browser, geïnspireerd op Pigeon Agents. Je bent een geheim agent, vermomd als dier, tussen een menigte van gewone AI-dieren. Je probeert de andere spelers te ontmaskeren en uit te schakelen voordat zij doorhebben wie jij bent.

- **Opgaan in de menigte:** rustig rondlopen en kruimels pikken, net als de AI-dieren.
- **Verrekijker:** dieren van een afstand bekijken om te zien wie zich verdacht gedraagt.
- **Schieten:** je kunt een andere speler uitschakelen, maar een schot verraadt je aan iedereen in de buurt.
- **Wapens craften:** komt later.

## De wereld
De eerste map is een achtertuin met een deel van het huis. Later komen er meer maps bij. Het spel is daarom universeel opgezet: elke gamemode werkt op elke map, en een nieuwe map kan erbij zonder de spelregels aan te passen.

Je ziet alles vanaf duifhoogte: een tuinstoel is enorm en een schutting is een muur. De camera kijkt net scheef over de schouder van je dier; je kiest zelf of dat de linker- of rechterschouder is.

## Grafische stijl
Low poly 3D, maar net iets realistischer dan een tekenfilm. Dit geldt voor alles: dieren, voorwerpen en alle maps.

- Dieren hebben één doorlopend lijf met zichtbare vlakken en een natuurlijke tekening, geen losse blokken
- Simpele, korrelige textures met vlekken, slijtage en vuil
- Gedempte, natuurlijke kleuren
- Een sterke zon met duidelijke schaduwen, en donkere randen waar iets de grond raakt
- Een lucht met zachte wolken en nevel in de verte, met eenvoudige huizen achter de schutting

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
 T  BORDJE    o  o  o  o    bloempot |
 T  met code   voerbakken            |
 I  bankje    [ blauw-wit kleed ]    |
 +-----------------------------------+
```

- Een hoge schutting van houten planken met een snoer lampjes
- Een grijsblauwe stenen schuur met een deur waar de dieren door kunnen, een donker raam, een rek aan de muur en een houten poort ernaast
- Een gestreepte hangmat met planten ernaast
- Het huis van grijze steen, met twee verdiepingen, een puntdak en een keukendeur die openstaat
- De keuken achter die deur, met aanrecht, koelkast en een eettafel waar je onderdoor loopt. Een binnendeur is nog dicht; daar komt later de woonkamer
- Een rieten stoel, een bankje, een statafel met lantaarns en een bloempot met roze bloemen
- Een blauw-wit kleed op het gras, waar spelers binnenkomen
- Zonnig weer met een blauwe lucht

### Voerbakken als knoppen
Je loopt naar een voerbak en pikt erin om hem te gebruiken.

| Voorwerp | Wat het doet |
|---|---|
| **Bordje aan de schutting** | Toont je kamercode en laat je de code van een vriend invullen |
| **Voerbak Gamemode** | De host kiest de gamemode; iedereen ziet de keuze op de bak |
| **Voerbak Dier** | Elke speler kiest welk dier hij of zij is; standaard ben je een duif. Je verandert meteen op die plek, in een wolk van opwaaiende veren en stof. Iedereen in de tuin ziet dat, en dit dier ben je ook in het spel, behalve bij Impostor Finder |
| **Voerbak Instellingen** | Naam, geluid, muisgevoeligheid en over welke schouder je kijkt |
| **Voerbak Start** | Pikken betekent "klaar". Is iedereen klaar, dan telt het spel af |
| **Voerbak Map** (later) | De host kiest de map, zodra er meer dan één is; iedereen ziet de keuze op de bak |
| **Voerbak Uiterlijk** (later) | Kleur of hoedje voor je dier, alleen zichtbaar in de lobby, want in het spel zou het je verraden |

`Esc` opent dezelfde opties als gewoon menu.

## Gamemodes

### Begin van elke ronde
Dit geldt voor iedere gamemode:

1. De gamemode is gekozen en iedereen is klaar.
2. Alle spelers lopen vanzelf de schuur in, als het dier dat ze bij de voerbak Dier zijn geworden. In de schuur verandert niemand meer. Impostor Finder is de uitzondering: daar krijg je een willekeurig dier.
3. De deur gaat open en de spelers lopen vanzelf tussen de andere dieren de tuin in. Zo verraadt niemand zich bij de deur. Die andere dieren doen mee als AI-dieren.
4. Eenmaal in de tuin neemt elke speler de besturing over. De spelers gaan op in de menigte en de ronde begint, zonder apart laadscherm.

### De dieren
De menigte bestaat niet alleen uit duiven. Spelers kunnen ook een van deze dieren zijn; ze beginnen als duif en kiezen in de lobby bij de voerbak Dier.

- Duiven
- Verschillende soorten konijnen: bruin, wit, zwart-wit en een hangoor
- Verschillende soorten kippen: bruin, wit, zwart en een haan
- Egels
- Kikkers

### De modi

| Modus | Hoe het werkt | Wie wint |
|---|---|---|
| **Deathmatch** | Na een uitschakeling kom je terug als een ander dier. Een speler raken levert een punt op, een AI-dier raken kost een punt | De meeste punten als de tijd op is |
| **Free for All** | Eén leven, ieder voor zich | De laatste speler |
| **Impostor Finder** | Iedereen is een impostor en krijgt een willekeurig dier; je keuze bij de voerbak Dier telt hier niet. Van elk dier lopen er evenveel rond, spelers meegeteld, zodat niemand weet wie welk dier is. Je zoekt de andere spelers en wijst ze aan met een wapen of iets dergelijks. Wie als speler wordt aangewezen, ligt eruit | De laatste speler die overblijft |

## Ideeën die nog open zijn
Deze ideeën worden nu nog niet gemaakt. De code houdt er wel rekening mee, zodat ze later makkelijk toe te voegen zijn.

- **Huis:** een woonkamer naast de keuken, met een kattenluik als tweede ingang. Binnen zijn meer schuilplekken maar minder duiven, dus val je sneller op.
- **Extra's in de tuin:** moestuin, vijver of boom.
- **Impostor Finder:** waarmee wijs je iemand aan, en wat gebeurt er als je een AI-dier aanwijst? En waar krijg je je willekeurige dier, zonder dat iemand het ziet?
- **Rondes:** hoe lang duurt een ronde?
- **Weinig spelers:** vullen AI-agenten de ronde aan?
