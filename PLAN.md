# Garden Games

*Werktitel*

## Het idee
Een online 3D-spel in de browser, geïnspireerd op Pigeon Agents. Je bent een geheim agent, vermomd als dier, tussen een menigte van gewone AI-dieren. Je probeert de andere spelers te ontmaskeren en uit te schakelen voordat zij doorhebben wie jij bent.

- **Opgaan in de menigte:** rustig rondlopen en kruimels pikken, net als de AI-dieren.
- **Verrekijker:** dieren van een afstand bekijken om te zien wie zich verdacht gedraagt.
- **Schieten:** je kunt een andere speler uitschakelen, maar een schot verraadt je aan iedereen in de buurt.
- **Wapens craften:** komt later.

## De wereld
De tuinen heten:

| Naam | Wat het is |
|---|---|
| **Lobbytuin** | De achtertuin waar je binnenkomt; bij Hide & seek is ook het huis open |
| **Boomgaard** | De grootste tuin, met rode schuur en appelbomen |
| **Schuurtjestuin** | Een middelgrote tuin met schuurtjes en sluipweggetjes |
| **Valkentuin** | De nieuwste tuin: een patio in een U-vormig huis, met twee beelden van valken |

De eerste map is de lobbytuin: een achtertuin met een deel van het huis. Later komen er meer maps bij. Het spel is daarom universeel opgezet: elke gamemode werkt op elke map, en een nieuwe map kan erbij zonder de spelregels aan te passen.

Je ziet alles vanaf duifhoogte: een tuinstoel is enorm en een schutting is een muur. De camera kijkt net scheef over de schouder van je dier; je kiest zelf of dat de linker- of rechterschouder is.

Je dier kijkt mee met de camera. Sta je stil, dan draait eerst alleen zijn kop, tot zestig graden opzij. Kijk je verder, dan draait zijn lijf mee. Zodra je loopt, staat het lijf weer recht onder de kop. In de lucht werkt dat hetzelfde. Pikken, aanvallen en voerbakken gebruiken de richting van de kop: het dier valt uit waar je kijkt. Los rondkijken met een aparte knop is er daarom niet.

De tweede map is de boomgaard, een veel grotere tuin met een rode schuur, appelbomen, een ondiepe vijver, een moestuin met een vogelverschrikker, heggen, hooibalen en een picknicktafel. Hier speel je Impostor Finder en Petryk.

De derde map is het huis zelf: dezelfde tuin en keuken als in de lobby, maar met de binnendeur open en vier kamers erachter. Dat huis is alleen open bij Hide & seek.

De vierde map is de schuurtjestuin, tussen de achtertuin en de boomgaard in qua grootte. Rond het gras staan een lange schuur, een klein schuurtje, een stenen bijgebouw en een groot huis. Een licht pad slingert van het schuurtje naar het terras, met een lange tafel en twee ligbedden. Achterin liggen donkere tegels met een ondiepe vijver en stapstenen. Achter de vijver staat een beeld van een brik op een sokkel: een zeilschip met twee masten en vierkante zeilen. Er zijn veel sluipweggetjes: achter de lange schuur langs en door het gangetje naast het huis, onder de overkapping door, en door een gat in de heg. Je kunt springen op de bank rond de boom, het muurtje, de kratten en de houtstapel. Elke ronde begint in de lange schuur. Hier speel je Free for All.

De vijfde map is de Valkentuin, ook tussen de achtertuin en de boomgaard in qua grootte. Midden in een U-vormig huis met donkere pannendaken ligt een beschutte patio, met een rond wit tafeltje onder een parasol en dichte borders. Een licht pad loopt door de open kant naar buiten. Daar liggen een grasveld en, langs de linkervleugel, een lange strook roodbruine grond: samen een L om het huis. Een overdekte doorgang door de linkervleugel verbindt de strook ook direct met de patio, dus nergens zit je in de val. De tuin heet naar twee beelden van een valk: een van steen op een sokkel, midden in de patio, en een van hout op een stronk, op het grasveld bij de strook. Je sluipt achter een border langs of door een holle boomstam, en springt op de muurtjes, krukjes, kratten, houtstapel en de bank rond de boom. Rondom staat een dicht, donker bos achter een houten hek en een hoge heg. Elke ronde begint in de garage in de rechtervleugel. Hier speel je Tikkertje.

## Grafische stijl
Zo echt mogelijk, alsof je op kniehoogte een foto maakt in een Nederlandse achtertuin op een zonnige namiddag. Dit geldt voor alles: dieren, voorwerpen en alle maps.

- Dieren hebben echte veren, vacht of stekels, natte ogen en een natuurlijke tekening. Je herkent ze van ver, en ze houden de maten waar het spel mee rekent
- Oppervlakken hebben reliëf en slijtage: voegen, nerf, mos, roest en vuil waar je dat verwacht. Een baksteen is overal even groot
- Niets is messcherp, kaarsrecht of gloednieuw. Planken en tegels liggen elk net anders
- Gras, blad en riet staan er als losse sprieten en blaadjes. Ze bewegen in de wind en laten de zon door
- Een lage, warme zon met zachte schaduwen, koel licht in de schaduw en donkere hoeken waar iets de grond raakt
- Een lucht met echte wolken en nevel in de verte, met huizen en bomen achter de schutting. Nergens zie je de rand van de wereld
- Gedempte, natuurlijke kleuren. Alleen de borden, de voerbakken en het picknickkleed mogen opvallen
- Leesbaar gaat voor mooi: borden, dieren en wat je kunt pakken moet je altijd meteen zien

### Sfeer
Een gezellig, laagdrempelig partyspel vanuit het perspectief van kleine tuindieren, in een herkenbare Nederlandse achtertuin: een tastbare wereld met speelse accenten. De borden in de tuin en de vlakken in beeld horen zichtbaar bij elkaar, met dezelfde ondergrond, randen en letters.

### Kleuren
| Rol | Kleur | Code | Waar |
|---|---|---|---|
| Vlakken en borden | Warm perkament | `#F5EFE6` | Vlakken in beeld, knoppen en borden |
| Randen en hout | Schuttingbruin | `#7A5638` | Randen van vlakken, palen, schutting en meubels |
| Onderrand van knoppen | Donker schuttingbruin | `#5C3F28` | Maakt een knop indrukbaar |
| Tekst | Donker espresso | `#2E2218` | Tekst op borden en in beeld, in plaats van zwart |
| Grond | Tuingras | `#688B44` | Gazons en groen |
| Accent | Picknickblauw | `#3B6E9C` | Strepen van het kleed en de rand om wat je met het toetsenbord kiest |

| Bord en voerbak | Kleur | Code |
|---|---|---|
| Start | Terracotta rood | `#C84B3C` |
| Instellingen | Mosterdgeel | `#D9A13B` |
| Petryk | Zacht paars | `#825B8C` |
| Free for All | Oudroze | `#C46D7E` |
| Impostor Finder | Staalblauw | `#4C7A96` |
| Hide & seek en Dier | Saliegroen | `#5A875E` |
| Tikkertje | Warm oranje | `#C97A3A` |

Dit zijn de kleuren zoals je ze in beeld ziet. De zon maakt kleuren voller, dus in de tuin is de verf zelf iets matter. Kleine rode letters zijn donkerder dan terracotta, anders zijn ze op perkament slecht te lezen.

### Letters
Overal **Fredoka**, op de borden en in beeld. Het lettertype zit in het spel zelf, dus er wordt niets bij een andere website opgehaald.

- Titels op borden en teksten op knoppen: Bold
- Kleine tekst op borden: SemiBold, en groot genoeg om vanaf het kleed te lezen
- Fps en versie: Medium, met een zachte donkere schaduw

### Vlakken en knoppen
- Vlakken hebben ronde hoeken en een vaste bruine rand; de actieknoppen op een telefoon zijn helemaal rond
- Knoppen hebben een dikkere, donkere onderrand en zakken in als je erop drukt

### Laadscherm
Tijdens het laden zie je een foto van de achtertuin met alle dieren op het kleed, de naam van het spel in crème met een bruine rand, en een bord van perkament met een groen balkje. Erbij staat wat er in de tuin gebeurt, zoals "Het gras wordt gemaaid…". Is de tuin klaar, dan vervaagt de foto en komt het menu. Ga je naar een tuin die nog gemaakt moet worden, dan zie je hetzelfde scherm zonder de naam. De foto komt uit het spel zelf: `npm run foto -- laden`, en `icoon` voor het icoon op je beginscherm.

## Techniek
Het spel draait in de webbrowser. Spelers hoeven niets te installeren.

| Onderdeel | Waarmee |
|---|---|
| Spel en lobby | TypeScript |
| 3D-beeld | Three.js |
| Samen online | PeerJS (peer-to-peer, zonder eigen server; de browser van de host berekent het spel) |
| Invulvelden, zoals de kamercode | HTML en CSS |
| Draaien en testen | Vite en Vitest |

Het spel werkt met muis en toetsenbord en op een touchscherm. Op een telefoon loop je met een joystick onder je linkerduim, stuur je door rechts te vegen en zitten pikken en springen onder knoppen. Dat stuurt precies dezelfde invoer naar het spel, dus iedereen speelt met dezelfde regels.

Alle dieren, voorwerpen en oppervlakken worden in code gemaakt. De videokaart schildert de oppervlakken zelf als het spel laadt, dus er hoeven geen plaatjes of modellen gedownload te worden. Eigen modellen, bijvoorbeeld uit Blender, kunnen later.

Het beeld past zich aan. Er zijn drie standen: een telefoon krijgt `laag`, een computer met een eenvoudige videokaart `middel` en de rest `hoog`. Bij Instellingen kun je zelf een stand kiezen, en dat onthoudt je browser. De tuinen worden voor één stand gebouwd, dus een andere keuze zie je pas als de pagina opnieuw laadt; daar staat een knop voor bij, met wat dat doet met je tuin of je ronde. Loopt een telefoon tijdens het laden vast op een te zware keuze, dan kiest het spel de keer daarna weer zelf. Hapert het toch, dan laat het spel stap voor stap de duurste dingen weg. Op een scherm dat vaker dan 60 keer per seconde ververst, mikt het op 120 beelden per seconde: haalt het dat net niet, dan wordt het beeld een beetje grover, maar licht en schaduw blijven. Wat bij het laden nog niet af is, maakt het spel daarna in kleine stukjes, zodat je er niets van merkt. Om te vergelijken kun je `?beeld=laag`, `middel` of `hoog` achter het adres zetten.

## De lobby
De lobby is geen los menu: **de tuin is het menu**. Je loopt meteen als duif rond en ziet je vrienden daar ook lopen.

### Bij elkaar komen
1. Je start het spel en staat als duif in je eigen tuin.
2. Op een houten bordje aan de schutting staat jouw kamercode. Pik je daar, dan open je **Samen spelen**: alles om bij elkaar te komen zit daar.
3. Een vriend opent jouw uitnodigingslink, kiest je in het lijstje **Vrienden**, of vult bij het bordje in de eigen tuin jouw code in.
4. De vriend landt in jouw tuin. Jullie zien elkaar lopen, met namen boven de duiven.

**Vaste code.** Elke browser onthoudt zijn eigen code. Na verversen is het dus nog steeds dezelfde. Een geheim dat alleen je browser en de PeerJS-server kennen, zorgt dat je hem meteen terugkrijgt. Is hij toch bezet, dan probeert het spel het anderhalve minuut en krijg je daarna een tijdelijke code. Een tweede tabblad krijgt altijd een tijdelijke code. Met **Nieuwe code** werkt de oude meteen niet meer.

**Uitnodigingslink.** De code staat achter het `#`, zodat hij niet naar de website gaat. Het spel haalt hem meteen uit de adresbalk.

**Even weg.** Ververst de host, dan lopen gasten zolang in hun eigen tuin met 'De host is even weg' in beeld en gaan ze vanzelf terug naar de lobby. Na 100 seconden geven ze het op. Een lopende ronde is dan weg, want alleen de host berekent die. Gaat de host zelf naar een andere tuin, dan is iedereen meteen thuis.

**Vrienden.** Tuinen waar je geweest bent, alleen bewaard in je eigen browser. Of iemand online is, vraagt het spel alleen zolang het lijstje open is. Wie bij jou op bezoek was, staat er niet in: een gast belt met een willekeurige naam, zodat een host nooit de vaste code van zijn gasten te weten komt.

**Open tuinen en Snel spelen.** Een tuin is dicht: je komt er alleen met de code of de link. De host kan hem openzetten voor iedereen. Hij krijgt daar een tweede, tijdelijke code voor, zodat onbekenden de vaste code nooit zien. Snel spelen kiest de volste open tuin met plek die nog in de lobby is, en anders de volste waar een ronde bezig is. Is er geen, dan gaat je eigen tuin open. Sta je daar alleen, dan kijkt het spel elke 15 tot 22 seconden of er ergens anders iemand is; van twee wachtenden vliegt alleen degene met de hoogste code naar de ander.

**Meekijken.** Wie tijdens een ronde binnenkomt, is toeschouwer tot de volgende ronde. Een toeschouwer heeft geen dier (`NO_BODY`), dus geen enkele gamemode telt hem mee: hij wordt geen zoeker, staat niet in de stand en houdt een ronde niet aan de gang. Hij krijgt precies te zien wat iemand ziet die eruit ligt. Bij Impostor Finder dus geen namen bij de dieren. Iedereen ziet in de spelerslijst wie er meekijkt, en toeschouwers tellen mee voor het maximum van 8. Wie de regels wil omzeilen kan bij Hide & seek met een tweede apparaat meekijken, net zoals een gevonden speler het kan doorvertellen.

**De lijst.** Er is geen eigen server, dus houden de spelers de lijst bij (`src/net/announcer.ts` en `gardenList.ts`). Eén speler met een open tuin heeft op de PeerJS-server het vaste adres `lijst-1`. Dat kan er altijd maar één zijn. De anderen melden zich daar elke 10 seconden, en wie 30 seconden niets zegt valt eraf. Valt de lijst-houder weg, dan neemt een ander het na 0,5 tot 3,5 seconde over; valt die computer ineens uit, dan merken de anderen dat na zo'n 25 seconden. Op de lijst staan alleen de tijdelijke code, de naam van de host, de gamemode, het aantal spelers, of er een ronde bezig is en de versie. Andere versies zie je wel, maar je kunt ze niet kiezen. Verandert de vorm van de lijst zelf, verhoog dan het nummer in het adres.

Zwakke plekken, die horen bij een lijst zonder server:
- Iemand met verstand van zaken kan het vaste adres bezetten en een lege of valse lijst geven. Dan werkt Snel spelen niet goed, maar het spel zelf, codes, links en vrienden wel. Een valse tuin op de lijst geeft hooguit een mislukte verbinding.
- De lijst-houder en iedereen die de lijst leest, maakt rechtstreeks verbinding met anderen. Net als bij elk bezoek aan een tuin kunnen hun computers elkaars IP-adres dan zien.
- **Zet eruit** herkent een tabblad. Wie een nieuw tabblad opent, kan terugkomen zolang de tuin open staat. Sluiten helpt dan wel.

### De tuin
Gebaseerd op een echte tuin, met gras in plaats van tegels.

```
  [groen buurhuis]             [poort]
 +--------- schuur, raam ------+-----+
 |   plant    HANGMAT    plant       |
 S                                   |
 C  rieten                  statafel |
 H  stoel        GRAS       lantaarns| HUIS
 U            o FFA    o Hide        | raam
 T  o Tikkertje         START o  o Dier
 T  BORDJE    o Petryk             pot|
 I  met code     o Impostor  ZANDBAK |
 N o Instell.   [ blauw-wit kleed ]  |
 G  bankje                           |
 +-----------------------------------+
```

- Een hoge schutting van houten planken met een snoer lampjes
- Een grijsblauwe stenen schuur met een deur waar de dieren door kunnen, een donker raam, een rek aan de muur en een houten poort ernaast
- Een gestreepte hangmat met planten ernaast
- Het huis van grijze steen, met twee verdiepingen, een puntdak en een keukendeur die openstaat
- De keuken achter die deur, met aanrecht, koelkast en een eettafel waar je onderdoor loopt. De binnendeur naar de rest van het huis is in de lobby dicht en gaat alleen bij Hide & seek open
- Een rieten stoel, een bankje, een statafel met lantaarns en een bloempot met roze bloemen
- Een blauw-wit kleed op het gras, waar spelers binnenkomen
- Een lage houten zandbak, met de open kant naar het kleed. Een kip of haan die daar even stilstaat, neemt een zandbad: ze zakt door haar poten, schudt en gooit zand op. Een konijn dat er stilstaat, gaat graven: neus omlaag, krabben met de voorpoten, en het zand vliegt naar achteren. Dat is alleen beeld en geluid, en elke computer leidt het zelf af (`src/sim/sandBath.ts`)
- Zonnig weer met een blauwe lucht

### Voerbakken als knoppen
Je loopt naar een voerbak en pikt erin om hem te gebruiken. De voerbakken staan verspreid door de tuin, met hun bordje naar het kleed gedraaid. Start is het grootst en staat in het midden. Links daarvan staan de gamemodes als een los groepje. Dier staat rechts. Instellingen staat links langs de schutting, tussen het bord met de kamercode en het bankje; je kunt er aan alle kanten langs. Vanaf het kleed lees je alle andere bordjes zo, en voor Instellingen kijk je even opzij. Geen bordje staat voor een ander.

Een bord heeft houten palen, een gekleurde rand en een plaat van perkament. Alle borden zijn even groot, behalve Start: dat is een vijfde groter en heeft een dikkere rode rand. Sta je bij een voerbak, dan licht die op en veert het bordje iets omhoog. Dat zie je alleen zelf. Wie in zijn systeem beweging heeft uitgezet, ziet alleen het licht.

| Voorwerp | Wat het doet |
|---|---|
| **Bordje aan de schutting** | Samen spelen: Snel spelen, vrienden en open tuinen, je kamercode en uitnodigingslink, je tuin openzetten, iemand eruit zetten en een nieuwe code kiezen |
| **Voerbak Impostor Finder**, **voerbak Petryk**, **voerbak Hide & seek**, **voerbak Free for All** en **voerbak Tikkertje** | Elke gamemode heeft een eigen voerbak. De host kiest de gamemode door in die bak te pikken; op het bordje staat dan "gekozen!". Na een wijziging moet iedereen opnieuw klaar zijn. Is de gamemode al gekozen, of ben je gast, dan zie je de regels. Tijdens een ronde kun je niet wisselen. Een nieuwe gamemode krijgt er een bak bij |
| **Voerbak Dier** | Elke speler kiest welk dier hij of zij is; standaard ben je een duif. Je verandert meteen op die plek, in een wolk van opwaaiende veren en stof. Iedereen in de tuin ziet dat, en dit dier ben je ook in het spel, behalve bij Impostor Finder |
| **Voerbak Instellingen** | Naam, geluid, hoe snel je draait, over welke schouder je kijkt en hoe mooi het beeld is |
| **Voerbak Start** | Pikken betekent "klaar". Zodra één speler klaar is, zien de anderen groot in beeld "Ren naar Start!". Is iedereen klaar, dan telt het spel af. Ben je alleen, dan begint een oefenronde; alleen bij Tikkertje kan dat niet, en dat staat dan ook op het bordje |
| **Voerbak Map** (later) | De host kiest de map, zodra er meer dan één is; iedereen ziet de keuze op de bak |
| **Voerbak Uiterlijk** (later) | Kleur of hoedje voor je dier, alleen zichtbaar in de lobby, want in het spel zou het je verraden |

`Esc` opent een klein menu met alleen wat niet in de tuin staat: verder spelen, stoppen of terug naar je eigen tuin, de besturing en de versie. Op een telefoon doet de knop **Menu** dat, en daar staat ook **Volledig scherm**. Tijdens een ronde kun je niet bij de voerbakken, dus dan staat **Instellingen** er ook in.

## Emotes
Met een emote laat je zien wat je vindt, zonder chat. Met `F` opent een rond menu met vijf even grote taartpunten; op een telefoon doet de knop **Emote** dat.

| Punt | Emote |
|---|---|
| 1 | Drie keer schudden met de kop |
| 2 | Dansen, een paar seconden lang |
| 3 | Iets wat bij het dier past: duiven, kippen en de haan fladderen, konijnen wiebelen met hun oren, een kikker steekt zijn tong uit en een egel snuffelt met zijn neus omhoog |
| 4 | Een rondje draaien |
| 5 | Het menu sluiten |

- **Kiezen:** er is in het spel geen cursor. Je beweegt de muis een kant op, de punt aan die kant licht op, en met klikken of nog een keer `F` kies je hem. De toetsen 1 tot en met 5 werken ook, en `Esc` sluit alleen dit menu. Op een telefoon tik je een punt aan. Ondertussen kun je gewoon lopen, maar niet pikken, en de camera staat stil.
- **Alleen beeld:** een emote verandert niets aan snelheid, botsen, stamina of spelregels. Bij het rondje draait alleen het dier, niet waar je kijkt.
- **Wanneer:** in de lobbytuin en in elke gamemode, zolang je zelf je dier bestuurt en stilstaat op de grond. Hij stopt meteen als je loopt, springt, pikt, geraakt wordt of omvalt. Een emote gaat voor het zandbad en het graven.
- **Samen:** iedereen ziet elkaars emotes. AI-dieren doen ze niet, dus bij Impostor Finder verraad je jezelf ermee.

## Gamemodes

### Begin van elke ronde
Dit geldt voor iedere gamemode, behalve Hide & seek. Die heeft geen schuur en begint op het kleed in de tuin.

1. De gamemode is gekozen en iedereen is klaar.
2. Alle spelers lopen vanzelf de schuur in, als het dier dat ze bij de voerbak Dier zijn geworden. In de schuur verandert niemand meer. Impostor Finder is de uitzondering: daar word je in de schuur een willekeurig dier.
3. De deur gaat open en de spelers lopen vanzelf tussen de andere dieren de tuin in. Zo verraadt niemand zich bij de deur. Die andere dieren doen mee als AI-dieren. Alleen bij Tikkertje zijn er geen andere dieren.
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
| **Free for All** | Eén leven met drie harten, ieder voor zich, met AI-dieren die meevechten; de regels staan hieronder | De laatste die overblijft |
| **Impostor Finder** | Iedereen is een impostor en een willekeurig dier. Je zoekt de andere spelers en valt ze van dichtbij aan. Eén leven; de regels staan hieronder | De laatste speler die overblijft |
| **Petryk** | Je houdt zo lang mogelijk een slablaadje vast, terwijl de andere dieren het proberen af te pakken. Roept het kindje, dan ren je met het blaadje naar hem toe voor extra punten; de regels staan hieronder | De meeste punten |
| **Tikkertje** | Eén speler is de tikker; wie getikt wordt, is de nieuwe tikker. Zonder AI-dieren; de regels staan hieronder | Wie het kortst tikker was |
| **Hide & seek** | Eén speler zoekt, de anderen verstoppen zich in het huis; de regels staan hieronder | De zoeker als iedereen gevonden is, anders de verstoppers die over zijn |

### Impostor Finder
- **De menigte:** er lopen altijd 15 dieren in de boomgaard, spelers meegeteld: vijf soorten, van elke soort drie. AI-dieren vullen de plekken aan. Er doen hooguit 8 spelers mee.
- **Je dier:** in de schuur word je een willekeurig dier, met de deur dicht. Alleen jij ziet welk dier je bent. Bij de start lopen er van elk dier evenveel rond, spelers meegeteld.
- **Niet opvallen:** de AI-dieren staan niet stil, maar lopen rond, pikken een paar keer, kijken om zich heen en rennen of springen soms. Net als bij een speler draait bij stilstaan eerst hun kop. Dat doe je zo goed mogelijk na. Wie stilstaat of zich anders gedraagt, valt op.
- **Aanvallen:** met de linkermuisknop of de knop **Pik** op een telefoon, net als gewoon pikken. Je moet dichtbij staan. Elk dier doet het op zijn eigen manier: een duif en een kip pikken, een kikker gebruikt zijn tong, een konijn bijt en een egel stoot met zijn stekels.
- **Een speler geraakt:** het dier gaat dood en valt natuurlijk neer, bijvoorbeeld op zijn rug. Dat ziet iedereen. Die speler ligt eruit en kijkt daarna mee met de dieren die nog leven.
- **Een AI-dier geraakt:** het dier wordt boos, krijgt een rood uitroepteken boven zijn kop en achtervolgt je 5 seconden. Haalt het je in, dan pikt het je en ben je 5 seconden een kwart trager.
- **Einde:** er is geen tijdslimiet. De ronde duurt tot er één speler over is. Daarna zie je wie welk dier was.
- **Alleen oefenen:** ben je de enige speler, dan loop je tussen 14 AI-dieren. Er is dan geen winnaar; je stopt zelf.

### Petryk
- **De dieren:** je bent het dier dat je bij de voerbak Dier gekozen hebt. AI-dieren vullen de boomgaard aan tot 15 dieren. Niets is geheim: boven elke speler staat zijn naam.
- **Het slablaadje:** het ligt bij het begin op een open plek midden in de tuin. Je pakt een los blaadje door erover te lopen en probeert het zo lang mogelijk vast te houden. Met het blaadje ben je iets trager, zodat anderen je kunnen inhalen. Iedereen ziet wie het heeft en waar het is.
- **Afpakken:** de andere spelers pakken het blaadje af door vlak bij je te pikken. Niemand gaat dood. Wie het net heeft afgepakt, kan het 1 seconde niet kwijtraken.
- **AI-dieren:** die scharrelen alleen rond. Ze kunnen het blaadje niet krijgen en worden niet boos.
- **Punten:** elke seconde met het blaadje is 1 punt.
- **Het kindje:** het heeft kort bruin haar, een wit T-shirt, een blauwe korte broek en blote voeten. Het staat op een vaste plek achter in de boomgaard en roept om de 20 tot 30 seconden "Petryk, kapustochka!". Daarna wacht het 10 seconden. Kom je op tijd met het blaadje bij hem, dan krijg je 10 extra punten en houd je het blaadje. Per keer roepen is er één beloning. Heeft niemand het blaadje, dan roept het kindje niet.
- **Een speler vertrekt:** had die het blaadje, dan valt het daar op de grond.
- **Einde:** de ronde duurt 5 minuten, vanaf het moment dat je zelf bestuurt. De meeste punten wint. Bij een gelijke stand zijn er meer winnaars; heeft niemand punten, dan wint niemand. De knop terug naar de tuin verschijnt 5 seconden na het einde, zodat iedereen de eindstand ziet.
- **Alleen oefenen:** ben je de enige speler, dan duurt de oefenronde ook 5 minuten.

### Free for All
- **De vechters:** je bent het dier dat je bij de voerbak Dier gekozen hebt. Je vecht in de schuurtjestuin. AI-dieren vullen aan tot 8 vechters; elk AI-dier is een andere soort. Er lopen geen vreedzame dieren rond. Niets is geheim: boven iedereen staan zijn naam en harten, en bij een AI-dier staat er "AI" voor.
- **Harten:** je hebt één leven met 3 harten. Elke treffer kost er een, en harten komen niet terug.
- **Aanvallen:** vlak bij een ander pikken, met de linkermuisknop of de knop **Pik** op een telefoon. Wie geraakt is, springt een stukje achteruit, knippert en is 1,5 seconde niet te raken. De eerste 3 seconden van het gevecht is niemand te raken.
- **AI-dieren:** die rennen op iemand in de buurt af, mikken even, pikken en lopen weer weg. Daarna scharrelen ze een tijdje rond, tenzij ze geraakt worden: dan nemen ze meestal wraak. Ze kiezen niet met meer dan twee tegelijk hetzelfde doel, en vallen elkaar net zo goed aan als spelers.
- **Eruit:** zonder harten val je om. Je kijkt daarna mee met wie er nog is.
- **Verstoppen:** na 1 minuut krijgt iedereen een pijl naar de dichtstbijzijnde tegenstander, en nemen de AI-dieren geen rust meer.
- **Einde:** de ronde stopt als er één vechter over is. Die wint, ook als dat een AI-dier is. Liggen alle spelers eruit, dan stopt de ronde meteen en winnen de AI-dieren. Na 3 minuten is de tijd op: dan wint wie de meeste harten heeft, en bij gelijke harten wie het vaakst raakte. Is dat ook gelijk, dan zijn er meer winnaars. De knop terug naar de tuin verschijnt na 5 seconden.
- **Een speler vertrekt:** het dier valt om en ligt eruit. Gaat iemand al in de schuur weg, dan doet dat dier niet mee.
- **Alleen oefenen:** ben je de enige speler, dan vecht je tegen 7 AI-dieren, met dezelfde regels.

### Tikkertje
- **De spelers:** je bent het dier dat je bij de voerbak Dier gekozen hebt, en speelt in de Valkentuin. Er doen geen AI-dieren mee. Niets is geheim: boven iedereen staat zijn naam.
- **Minstens twee spelers:** alleen oefenen kan niet. Het bordje bij Start zegt dat, en pik je daar toch, dan krijg je uitleg.
- **De eerste tikker:** buiten wordt één speler geloot. De anderen krijgen 5 seconden voorsprong. De tikker staat dan stil en de tijd loopt nog niet.
- **Tikken:** vlak bij een ander pikken, met de linkermuisknop, E of de knop **Pik** op een telefoon. Wie getikt is, is de nieuwe tikker en begint met een vol balkje.
- **Niet meteen terug:** een nieuwe tikker kan 2 seconden niemand tikken, en degene die hem tikte 5 seconden niet. Bij die speler staat zolang "nog veilig".
- **Herkennen:** de tikker heeft een rood label. Word je het zelf, dan staat er groot "Jij bent de tikker!" in beeld. Bovenin staan de tijd en wie de tikker is, linksboven hoe lang iedereen het al was.
- **Einde:** na 3 minuten wint wie het kortst tikker was, in hele seconden. Is dat gelijk, dan zijn er meer winnaars. De knop terug naar de tuin verschijnt na 5 seconden.
- **Een speler vertrekt:** zijn dier verdwijnt. Was het de tikker, dan wordt een ander geloot. Is er nog één speler over, dan stopt de ronde zonder winnaar.

### Hide & seek
- **Het begin:** iedereen staat als eigen lobbydier op het kleed in de tuin. Eén willekeurige speler is de zoeker. Dat is niet twee rondes achter elkaar dezelfde speler, als het anders kan.
- **Verstoppen:** de anderen hebben 30 seconden om het huis in te rennen en een plek te zoeken. De zoeker staat zolang vast op het kleed en ziet alleen een donker scherm met een teller.
- **Te laat:** wie nog buiten is als het zoeken begint, komt op een willekeurige vrije verstopplek terecht. Zo is niemand kansloos.
- **Zoeken:** de zoeker heeft 3 minuten. Een verstopper vinden doe je door vlak bij hem te pikken. Door een muur of gordijn heen lukt dat niet: je moet er echt bij kunnen. In het bad moet je zelf springen.
- **Gevonden:** het dier valt om. Die speler ligt eruit en kijkt mee met de anderen.
- **Van plek wisselen:** verstoppers mogen zich tijdens het zoeken verplaatsen, maar blijven in het huis. Wie langer dan 5 seconden achter elkaar buiten is, ligt eruit.
- **Geheim:** de zoeker ziet geen namen, pijlen of andere aanwijzingen. In beeld staat alleen hoeveel dieren er nog verstopt zitten. Wel hoor je dieren die vlakbij zijn, dus stilzitten helpt.
- **Einde:** is iedereen gevonden, dan wint de zoeker. Is de tijd op, dan winnen alle verstoppers die nog niet gevonden zijn. De knop terug naar de tuin verschijnt na 5 seconden.
- **Een speler vertrekt:** gaat de zoeker weg, dan stopt de ronde zonder winnaar. Een verstopper die weggaat, telt niet meer mee.
- **Alleen oefenen:** ben je de enige speler, dan zoek jij. Zes AI-dieren zitten elk op een andere verstopplek en je hoeft maar 5 seconden te wachten. Met meer spelers zijn er geen AI-dieren.

**Het huis**

De hal ligt achter de keuken en komt uit op alle andere kamers. Tussen de woonkamer en de slaapkamer zit ook een deur, en de badkamer heeft een kattenluik naar de hal. Zo kun je overal langs twee kanten weg.

| Kamer | Verstopplekken |
|---|---|
| **Keuken** | Onder de eettafel, achter de keukendeur, in een kartonnen doos |
| **Hal** | Achter de jassen aan de kapstok, onder het bankje, in een kartonnen doos |
| **Woonkamer** | In de open haard, onder de bank, achter het gordijn, achter de grote plant, boven op de boekenkast (via de lage kast) |
| **Slaapkamer** | Onder het bed, in de kledingkast, onder het bureau, achter de grote knuffelbeer, boven op de ladekast (via het bed) |
| **Badkamer** | In de wasmand, in het bad, achter het douchegordijn, boven op de linnenkast (via de krat en de wasmachine) |

## Stamina bij het rennen
Dit zit in Impostor Finder, Petryk, Hide & seek, Free for All en Tikkertje. Voor de andere gamemodes is het nog een voorstel.

**De basis, voor elke gamemode**
- Je hebt een balkje onder in beeld. Alleen jij ziet je eigen balkje. Je ziet het alleen als je zelf loopt, dus niet in de lobbytuin, in de schuur, na afloop, als je meekijkt of als je als zoeker nog moet wachten.
- Een vol balkje is genoeg voor 5 seconden rennen. Een sprong kost evenveel als een halve seconde rennen.
- Loop je, dan is een leeg balkje na 8 seconden weer vol. Sta je stil, dan na 5 seconden.
- Is het balkje helemaal leeg, dan kun je pas weer rennen als het voor een derde vol is. Het balkje wordt dan rood, met een streepje op een derde. Lopen en springen kan altijd.
- Elk dier heeft evenveel stamina, zodat je dierkeuze geen voordeel geeft.
- Iedereen begint een ronde met een vol balkje.
- In de lobbytuin ren je onbeperkt.

**Per gamemode, zit in het spel**

| Gamemode | Regels | Waarom |
|---|---|---|
| **Impostor Finder** | De basis. AI-dieren hebben dezelfde stamina, en ook aan het dier zelf zie je niet dat het moe is. Een boos AI-dier wordt niet moe | Anders verraadt rennen wie een speler is. Met een vol balkje ontsnap je meestal net aan een boos dier; heb je al een paar seconden gerend, dan bijna nooit |
| **Petryk** | Met het slablaadje is je balkje na 4 seconden rennen leeg in plaats van 5. Wie het blaadje afpakt, krijgt meteen een half balkje erbij | De drager moet slim lopen in plaats van blijven rennen, en wie net afpakt heeft een kans om weg te komen |
| **Hide & seek** | De zoeker kan 7 seconden rennen, verstoppers en AI-dieren 4. Verstoppers beginnen vol en worden niet bijgevuld als het zoeken begint; de zoeker begint het zoeken met een vol balkje. Wie te laat is en op een plek wordt gezet, houdt zijn balkje | Verstoppen moet beter werken dan wegrennen, en wie zijn plek op tijd kiest, is uitgerust als de zoeker komt |
| **Free for All** | De basis, maar het balkje vult half zo snel: 16 seconden als je loopt en 10 als je stilstaat. Dat geldt ook voor AI-dieren | Je hebt maar één leven, dus wegrennen moet een echte keuze zijn |
| **Tikkertje** | De tikker kan 7 seconden rennen, de anderen 5. Wie getikt wordt, begint met een vol balkje | Iedereen rent even hard, dus anders haalt de tikker niemand in die gewoon wegrent. Zo blijft niet steeds dezelfde speler de tikker |

**Per gamemode, nog een voorstel**

| Gamemode | Voorstel | Waarom |
|---|---|---|
| **Deathmatch** | De basis. Een speler uitschakelen vult je balkje, en na terugkomen begin je vol | Beloont aanvallen en houdt het tempo hoog |
| **Red light, green light** | De basis, maar bij rood licht vult het balkje niet | Anders is stilstaan gratis uitrusten; nu verdeel je je krachten |
| **Race met RC-auto's** | Geen stamina maar een turbo van 2 seconden, die je bijvult door over accu's op de baan te rijden | Een auto wordt niet moe, maar zo is er wel iets te kiezen |

## Ideeën die nog open zijn
Deze ideeën worden nu nog niet gemaakt. De code houdt er wel rekening mee, zodat ze later makkelijk toe te voegen zijn.

- **Huis in andere gamemodes:** het huis van Hide & seek ook als map voor bijvoorbeeld Impostor Finder. Binnen zijn meer schuilplekken maar minder duiven, dus val je sneller op.
- **Bovenverdieping:** een trap naar boven, met nog meer kamers om je te verstoppen.
- **Extra's in de tuin:** moestuin, vijver of boom.
- **Rondes:** hoe lang duurt een ronde Deathmatch?
- **Weinig spelers:** vullen AI-agenten ook een ronde Deathmatch aan?
- **Gamemodes:**
  - **Red light, green light:** bij groen licht loop je naar de finish, bij rood licht sta je stil; wie dan nog beweegt, is af.
  - **Race met RC-auto's:** je racet met RC-auto's over een baan van A naar B.
