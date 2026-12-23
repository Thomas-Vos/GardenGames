# Meespelen met Garden Games

Garden Games speel je in je browser, en via internet kom je bij elkaar in de tuin. Open deze link en je kunt beginnen:

**<https://selfhostsander.github.io/GardenGames/>**

Je hoeft niets te installeren, en je hebt geen account en geen uitnodiging nodig. Het werkt op een computer met een muis en een toetsenbord, en op een telefoon of tablet. Op de website staat altijd de nieuwste versie.

## Besturen

| | Computer | Telefoon |
|---|---|---|
| Lopen | **W A S D** | Zet je linkerduim links op het scherm en duw een kant op |
| Rennen | **Shift** | Duw je duim verder, tot buiten de ring |
| Sturen | Muis | Veeg rechts op het scherm |
| Rondkijken zonder te sturen | Rechtermuisknop | Houd **Kijk rond** vast en veeg |
| Pikken, aanvallen en voerbakken gebruiken | Klik of **E** | **Pik**, of een korte tik rechts op het scherm |
| Springen | Spatie | **Spring** |
| Menu | **Esc** | **Menu** rechtsboven |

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

Spreek af wie de **host** is. De anderen komen naar zijn of haar tuin. Je kunt met hooguit 8 spelers in één tuin zijn, de host meegeteld.

**Ben je de host?**

1. Open het spel en vul je naam in.
2. Linksboven staat je kamercode van 5 tekens. Stuur die naar de anderen.
3. Houd het tabblad open en zichtbaar en laat je computer niet in slaapstand gaan. Sluit je het spel, dan is de tuin weg voor iedereen. Host daarom liever op een computer: op een telefoon staat de tuin al stil als je even een andere app opent.

**Ga je op bezoek?**

1. Open het spel en vul je naam in.
2. Loop naar het bordje aan de schutting en druk op **E** (of tik op **Pik**). Of open het menu en kies **Kamercode**.
3. Vul de code van de host in en kies **Vlieg erheen**.

Je kunt alleen samen spelen als iedereen dezelfde versie heeft. Ververs de pagina dus even voordat je begint.

## Problemen en oplossingen

**'Jullie hebben een andere versie van het spel'**
Ververs allebei de pagina. Klein linksboven staat welke versie je hebt; dat nummer moet bij iedereen gelijk zijn. Draait een van jullie het spel zelf, stop het dan met Ctrl + C, doe `git pull` en `npm install`, en start het opnieuw. Is er net iets nieuws gemaakt, dan duurt het een paar minuten voordat het op de website staat.

**'Er is geen tuin met deze code'**
Controleer de code en vraag of de host het spel nog open heeft. In een code staan nooit 0, O, 1, I of L.

**'Deze tuin is vol'**
Er zijn al 8 spelers.

**Linksboven staat 'Offline: geen kamercode'**
Controleer je internet. Het spel probeert het vanzelf opnieuw.

**'De tuin bestaat, maar verbinden lukt niet'**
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

Stuur elkaar de kamercode, niet het adres `localhost:5173`. Dat adres werkt alleen op je eigen computer. Met de kamercode kun je ook samen spelen met iemand die het spel op de website opent.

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
