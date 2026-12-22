# Meespelen met Garden Games

Garden Games speel je in je browser. Iedereen draait het spel op zijn eigen computer, en via internet kom je bij elkaar in de tuin. Je hoeft niet te kunnen programmeren. Het klaarzetten doe je maar één keer.

## Wat je nodig hebt

- Een computer met Windows of een Mac, en internet.
- Een gratis account op [GitHub](https://github.com/signup). Daar staat het spel.
- Een uitnodiging van Thomas, want het spel staat er niet openbaar.
- Twee gratis programma's: **Git** (haalt het spel op) en **Node.js** (start het spel). Hoe je die installeert, staat hieronder.

### De uitnodiging

1. Geef je GitHub-gebruikersnaam door aan Thomas.
2. Thomas opent het spel op GitHub, gaat naar **Settings > Collaborators** en kiest **Add people**.
3. Je krijgt een mail van GitHub. Open die en accepteer de uitnodiging. Eerder kun je het spel niet ophalen.

> **Let op:** met deze uitnodiging mag je het spel op GitHub ook wijzigen. Alleen meekijken kan GitHub hier niet instellen. Verander dus niets op de GitHub-pagina en gebruik alleen de opdrachten uit deze uitleg. Daarmee haal je alleen dingen op.

## Waar typ je een opdracht?

In een venster waarin je tekst typt:

- **Windows:** open het startmenu, typ `PowerShell` en druk op Enter.
- **Mac:** druk op Cmd + spatie, typ `Terminal` en druk op Enter.

Kopieer steeds één opdracht uit deze uitleg, plak hem in dat venster en druk op Enter. Wacht tot hij klaar is voordat je de volgende plakt.

## Eenmalig klaarzetten

### Stap 1 op Windows: programma's installeren

1. Download Git op [git-scm.com/install/windows](https://git-scm.com/install/windows) en installeer het. De standaardkeuzes zijn goed.
2. Download de **LTS**-versie van Node.js op [nodejs.org](https://nodejs.org/en/download) als Windows Installer (`.msi`) en installeer die.
3. Sluit PowerShell als het nog openstond, en open het opnieuw.

Ga door naar stap 2.

### Stap 1 op Mac: programma's installeren

1. Download de **LTS**-versie van Node.js op [nodejs.org](https://nodejs.org/en/download) als macOS Installer (`.pkg`) en installeer die.
2. Installeer Homebrew met de opdracht op [brew.sh](https://brew.sh). Staan er aan het eind 'Next steps' in beeld? Voer die ook uit.
3. Installeer Git en het inlogprogramma van GitHub:

   ```
   brew install git gh
   ```

4. Log in bij GitHub:

   ```
   gh auth login
   ```

   Kies **GitHub.com** en **HTTPS**, antwoord **Y** op de vraag of Git je GitHub-gegevens mag gebruiken, en kies inloggen via de browser. Volg daarna wat er in beeld staat.

### Stap 2: controleren

Dit moet een versienummer geven:

```
git --version
```

Dit ook. Het nummer moet beginnen met `v24`, `v26` of hoger. Versie 22 werkt ook, vanaf `v22.12`.

```
node --version
```

### Stap 3: het spel ophalen

```
git clone https://github.com/Thomas-Vos/GardenGames.git
```

**Windows:** de eerste keer opent een venster om in te loggen bij GitHub. Kies inloggen via de browser en gebruik het account dat Thomas heeft uitgenodigd.

**Mac:** je bent al ingelogd, dus dit gaat vanzelf.

Je hebt nu een map `GardenGames` op je computer.

## Elke keer dat je gaat spelen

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

## Samen spelen

Spreek af wie de **host** is. De anderen komen naar zijn of haar tuin. Je kunt met hooguit 8 spelers in één tuin zijn, de host meegeteld.

**Ben je de host?**

1. Open het spel en vul je naam in.
2. Linksboven staat je kamercode van 5 tekens. Stuur die naar de anderen.
3. Houd het tabblad open en zichtbaar en laat je computer niet in slaapstand gaan. Sluit je het spel, dan is de tuin weg voor iedereen.

**Ga je op bezoek?**

1. Open het spel op je eigen computer en vul je naam in.
2. Loop naar het bordje aan de schutting en druk op **E**. Of druk op **Esc** en kies **Kamercode**.
3. Vul de code van de host in en klik op **Vlieg erheen**.

Stuur elkaar de kamercode, niet het adres `localhost:5173`. Dat adres werkt alleen op je eigen computer.

## Problemen en oplossingen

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

**'Repository not found' bij het ophalen**
Controleer of je de uitnodiging hebt geaccepteerd en of je bent ingelogd met het account dat is uitgenodigd. Kun je de uitnodiging niet meer openen, vraag Thomas dan om een nieuwe.

**De map `GardenGames` wordt niet gevonden**
Open een nieuw venster en probeer `cd GardenGames` opnieuw. Zit je al in de map, dan kun je deze opdracht overslaan.

**`git pull` stopt en noemt `package-lock.json`**
Je computer heeft dat bestand zelf aangepast. Zet het terug en doe daarna `git pull` opnieuw:

```
git restore package-lock.json
```

**De pagina op `localhost:5173` opent niet**
Kijk of het venster met `npm run dev` nog openstaat, en gebruik precies het adres dat daar staat. Het getal kan anders zijn, bijvoorbeeld 5174.

**'Jullie hebben een andere versie van het spel'**
Stop het spel allebei met Ctrl + C. Doe dan `git pull` en `npm install`, en start het spel opnieuw.

**'Er is geen tuin met deze code'**
Controleer de code en vraag of de host het spel nog open heeft. In een code staan nooit 0, O, 1, I of L.

**'Deze tuin is vol'**
Er zijn al 8 spelers.

**Linksboven staat 'Offline: geen kamercode'**
Controleer je internet. Het spel probeert het vanzelf opnieuw.

**'De tuin bestaat, maar verbinden lukt niet'**
Probeer het nog eens. Lukt het dan nog niet, gebruik dan een ander netwerk, bijvoorbeeld de hotspot van je telefoon. Netwerken van school of werk houden dit soort verbindingen soms tegen.

Kom je er niet uit? Stuur Sander of Thomas een schermafbeelding van de melding.
