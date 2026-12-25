# Meespelen met Garden Games

Garden Games speel je in je browser, en via internet kom je bij elkaar in de tuin. Open deze link en je kunt beginnen:

**<https://selfhostsander.github.io/GardenGames/>**

Je hoeft niets te installeren, en je hebt geen account en geen uitnodiging nodig. Het werkt op een computer met een muis en een toetsenbord, en op een telefoon of tablet. Op de website staat altijd de nieuwste versie.

## Besturen

| | Computer | Telefoon |
|---|---|---|
| Lopen | **W A S D** | Zet je linkerduim links op het scherm en duw een kant op |
| Rennen | **Shift** | Duw je duim verder, tot buiten de ring |
| Kijken en sturen | Muis | Veeg rechts op het scherm |
| Pikken, aanvallen en voerbakken gebruiken | Klik of **E** | **Pik**, of een korte tik rechts op het scherm |
| Springen | Spatie | **Spring** |
| Menu | **Esc** | **Menu** rechtsboven |

Sta je stil, dan draait je dier eerst alleen zijn kop. Kijk je verder opzij, dan draait zijn lijf mee. Pikken en aanvallen gaan altijd de kant op die je kijkt.

Tips voor op je telefoon:

- Houd je telefoon liggend. Dan zie je meer van de tuin. Staand kan ook.
- Op Android vult het spel vanzelf het hele scherm zodra je begint. Wil je dat niet? Ga terug met de terugknop, of zet het uit met **Volledig scherm uit** in het menu.
- Op een iPhone of iPad kan dat alleen vanaf je beginscherm. Zo zet je het spel daar neer in Safari:
  1. Tik op de drie streepjes naast het adres en kies **Deel**. Staat de deelknop er al, een vierkantje met een pijl omhoog? Tik dan daarop.
  2. Tik op het pijltje omlaag en kies **Zet op beginscherm**.
  3. Tik op **Voeg toe** en open het spel voortaan vanaf je beginscherm. Je vult daar één keer opnieuw je naam in.
- Is er een nieuwe versie van het spel? Sluit het spel op je beginscherm dan helemaal af en open het opnieuw.
- Hoor je niets op een iPhone? Kijk of hij op stil staat.

## Samen spelen

Spreek af wie de **host** is. De anderen komen naar zijn of haar tuin. Je kunt met hooguit 8 spelers in één tuin zijn, de host meegeteld. Alles om samen te spelen vind je bij het houten bord aan de schutting: loop erheen en druk op **E**, of tik op **Pik**.

**Ben je de host?**

1. Open het spel en vul je naam in.
2. Loop naar het bord en stuur je uitnodiging: **Stuur een uitnodiging** op een telefoon, of **Kopieer link** op een computer. Wie de link opent, vliegt meteen naar je tuin.
3. Houd het tabblad open en zichtbaar en laat je computer niet in slaapstand gaan. Sluit je het spel, dan is de tuin weg voor iedereen. Host daarom liever op een computer: op een telefoon staat de tuin al stil als je even een andere app opent.

Linksboven staat ook je kamercode van 5 tekens. Die is van jouw browser en blijft altijd hetzelfde, ook als je de pagina ververst of morgen weer speelt. Bellen jullie, dan kun je hem voorlezen. Wil je niet meer dat mensen met je oude code of link binnenkomen? Kies bij het bord **Nieuwe code**.

**Ga je op bezoek?**

- **Met een link:** open hem. Speel je voor het eerst, dan vul je nog even je naam in.
- **Met een code:** loop naar het bord, vul de code in en kies **Vlieg erheen**.
- **Bij een vriend waar je al eens was:** kies bij het bord **Vrienden**. Je ziet wie er online is en gaat er met één tik heen. Dat lijstje staat alleen in jouw browser.

**Geen vrienden online?**

Kies **Snel spelen**, op het welkomstscherm of bij het bord. Je vliegt dan naar de open tuin met de meeste spelers. Is er geen, dan gaat jouw eigen tuin open en wacht je daar op iemand. Bij **Open tuinen** kun je er zelf een uitkiezen.

- In een open tuin kun je **onbekenden** tegenkomen, en iedereen op de lijst ziet de naam die je hebt ingevuld. Gebruik dus liever niet je volledige naam.
- Jouw tuin is dicht, tot je op Snel spelen tikt of bij het bord **Zet mijn tuin open** kiest. Zolang hij open is, staat linksboven **Open voor iedereen**. Sluiten doe je bij het bord, met **Sluit mijn tuin**. Wie er al is, mag dan blijven. Na verversen is je tuin ook weer dicht.
- Onbekenden krijgen een aparte, tijdelijke code. Je vaste code krijgen ze niet.
- Doet iemand vervelend? De host kiest bij het bord **Spelers in je tuin** en dan **Zet eruit**. Tijdens een ronde staat dat in het menu.

**Is er al een ronde bezig?** Dan kom je binnen als toeschouwer. Je volgt steeds één dier en kiest een ander met een klik, of met **Volgend dier** op een telefoon. De volgende ronde speel je gewoon mee. Zit je alleen te oefenen als er iemand binnenkomt? Stop de oefenronde dan in het menu, dan kunnen jullie samen beginnen.

**De pagina verversen mag.** Ververst de host, dan zien de anderen 'De host is even weg' en komen ze vanzelf terug in de tuin, meestal binnen een paar tellen. Een ronde die bezig was, is dan wel afgelopen. Ververs je als gast, dan kom je ook terug, maar in een lopende ronde kijk je daarna alleen mee. Alleen een open tuin is na verversen van de host weer dicht: wie er via Snel spelen was, gaat dan naar huis.

Je kunt alleen samen spelen als iedereen dezelfde versie heeft. Ververs de pagina dus even voordat je begint.

## Problemen en oplossingen

**'Jullie hebben een andere versie van het spel'**
Ververs allebei de pagina. Klein linksboven staat welke versie je hebt; dat nummer moet bij iedereen gelijk zijn. Draait een van jullie het spel zelf, stop het dan met Ctrl + C, doe `git pull` en `npm install`, en start het opnieuw. Is er net iets nieuws gemaakt, dan duurt het een paar minuten voordat het op de website staat.

**'Er is geen tuin met deze code'**
Controleer de code en vraag of de host het spel nog open heeft. In een code staan nooit 0, O, 1, I of L.

**'De tuin van deze uitnodiging is nu niet open'**
De link klopt waarschijnlijk wel, maar je vriend heeft het spel niet open. Vraag of hij of zij het opent en klik dan nog eens op de link.

**'Kamercode nog even bezet'**
De server denkt dat je nog ergens anders speelt. Het spel probeert het vanzelf opnieuw, en dat duurt hooguit anderhalve minuut. Daarna krijg je een tijdelijke code, en de volgende keer weer je eigen.

**Je hebt ineens een andere kamercode**
Staat het spel in twee tabbladen open, dan krijgt het tweede een tijdelijke code. Ook een andere browser, een ander apparaat of een privévenster heeft een eigen code.

**Bij 'Open tuinen' staat niemand, of 'De lijst antwoordt nu niet'**
Meestal heeft dan niemand zijn tuin open. De spelers houden de lijst zelf bij. Gaat degene weg die dat deed, dan is de lijst heel even leeg en komt hij vanzelf terug.

**'De host heeft je uit de tuin gezet'**
Je kunt dan niet terug naar die tuin. Kies een andere.

**'Deze tuin is vol'**
Er zijn al 8 spelers, toeschouwers meegeteld.

**Linksboven staat 'Offline: geen kamercode'**
Controleer je internet. Het spel probeert het vanzelf opnieuw.

**'De tuin bestaat, maar verbinden lukt niet'**
Speel je op een telefoon met Android 17 of nieuwer, op dezelfde wifi als de host? Dan moet je browser eerst toestemming krijgen. Het spel laat een knop zien waarmee je telefoon dat vraagt. Zelf aanzetten kan ook: open de instellingen van je telefoon en kies **Apps**, je browser, **Rechten**, **Apparaten in de buurt** en **Toestaan**.

Probeer het nog eens. Lukt het dan nog niet, gebruik dan een ander netwerk, bijvoorbeeld de hotspot van je telefoon. Netwerken van school of werk houden dit soort verbindingen soms tegen.

Kom je er niet uit? Stuur Sander of Thomas een schermafbeelding van de melding.

## Zelf het spel draaien

Dit is niet nodig om mee te spelen. Het is alleen handig als je iets aan het spel wilt veranderen, of als de website het niet doet. Je hoeft niet te kunnen programmeren, en het klaarzetten doe je maar één keer.

Je hebt een computer met Windows of een Mac nodig, en twee gratis programma's: **Git** (haalt het spel op) en **Node.js** (start het spel). Hoe je die installeert, staat hieronder.

### Waar typ je een opdracht?

In een venster waarin je tekst typt:

- **Windows:** open het startmenu, typ `PowerShell` en druk op Enter.
- **Mac:** druk op Cmd + spatie, typ `Terminal` en druk op Enter.

Kopieer steeds één opdracht uit deze uitleg, plak hem in dat venster en druk op Enter. Wacht tot hij klaar is voordat je de volgende plakt.

### Eenmalig klaarzetten

#### Stap 1 op Windows: programma's installeren

1. Download Git op [git-scm.com/install/windows](https://git-scm.com/install/windows) en installeer het. De standaardkeuzes zijn goed.
2. Download de **LTS**-versie van Node.js op [nodejs.org](https://nodejs.org/en/download) als Windows Installer (`.msi`) en installeer die.
3. Sluit PowerShell als het nog openstond, en open het opnieuw.

Ga door naar stap 2.

#### Stap 1 op Mac: programma's installeren

1. Download de **LTS**-versie van Node.js op [nodejs.org](https://nodejs.org/en/download) als macOS Installer (`.pkg`) en installeer die.
2. Installeer Homebrew met de opdracht op [brew.sh](https://brew.sh). Staan er aan het eind 'Next steps' in beeld? Voer die ook uit.
3. Installeer Git:

   ```
   brew install git
   ```

#### Stap 2: controleren

Dit moet een versienummer geven:

```
git --version
```

Dit ook. Het nummer moet beginnen met `v24`, `v26` of hoger. Versie 22 werkt ook, vanaf `v22.12`.

```
node --version
```

#### Stap 3: het spel ophalen

```
git clone https://github.com/selfhostsander/GardenGames.git
```

Je hebt nu een map `GardenGames` op je computer.

### Elke keer dat je gaat spelen

Open PowerShell of Terminal en voer deze opdrachten één voor één uit.

Ga naar de map van het spel:

```
cd GardenGames
```

Haal de nieuwste versie op:

```
git pull
```

Installeer wat het spel nodig heeft:

```
npm install
```

Start het spel:

```
npm run dev
```

Open daarna in je browser het adres dat in beeld verschijnt, meestal <http://localhost:5173>. Laat het venster met de opdrachten openstaan, want anders stopt het spel.

Klaar met spelen? Klik in dat venster en druk op Ctrl + C, ook op een Mac.

> Sla `git pull` en `npm install` niet over. Je kunt alleen samen spelen als iedereen dezelfde versie heeft.

Stuur elkaar de kamercode, niet het adres `localhost:5173` en ook niet de uitnodigingslink, want die begint dan met dat adres. Dat werkt alleen op je eigen computer. Met de kamercode kun je ook samen spelen met iemand die het spel op de website opent.

### Problemen bij zelf draaien

**`git`, `node` of `npm` wordt niet herkend**
Sluit het venster en open het opnieuw. Helpt dat niet, installeer het programma dan nog een keer.

**Windows: PowerShell zegt dat `npm` niet mag, of dat scripts zijn uitgeschakeld**
Je hoeft niets aan de beveiliging te veranderen. Typ `npm.cmd` in plaats van `npm`:

```
npm.cmd install
```

```
npm.cmd run dev
```

**De map `GardenGames` wordt niet gevonden**
Open een nieuw venster en probeer `cd GardenGames` opnieuw. Zit je al in de map, dan kun je deze opdracht overslaan.

**`git pull` stopt en noemt `package-lock.json`**
Je computer heeft dat bestand zelf aangepast. Zet het terug en doe daarna `git pull` opnieuw:

```
git restore package-lock.json
```

**De pagina op `localhost:5173` opent niet**
Kijk of het venster met `npm run dev` nog openstaat, en gebruik precies het adres dat daar staat. Het getal kan anders zijn, bijvoorbeeld 5174.
