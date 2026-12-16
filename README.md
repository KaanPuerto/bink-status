# BinkGRC Status

De openbare statuspagina van de BinkGRC-app: **https://status.binkgrc.nl**

Deze pagina staat bewust los van de app (GitHub in plaats van Netlify en Supabase), zodat hij bereikbaar blijft als de app dat niet is.

## Hoe het werkt

- **Automatische controle** (`controle/controle.mjs`, via `.github/workflows/controle.yml`): elke 5 minuten kijkt GitHub of de zes onderdelen werken. Er wordt alleen iets opgevraagd, nooit iets veranderd. De uitkomst komt in de tak `data` (bestand `stand.json`, met per dag het aantal metingen, trager en storing; 92 dagen bewaard).
  - Werkt iets niet, dan wordt het na 20 seconden nog één keer geprobeerd. Pas als dat ook mislukt telt het als storing.
  - "Trager dan normaal" komt pas bovenaan te staan als het twee controles achter elkaar zo is.
- **Meldingen** (`meldingen.json`): storingen en onderhoud die Bink zelf beschrijft. Die staan bovenaan als ze lopen en op de pagina Geschiedenis.
- De pagina (`index.html`, `geschiedenis.html`, `status.js`, `stijl.css`) leest beide en tekent alles in de browser. Geen cookies, geen bezoekersmetingen.

Er staan geen klantgegevens in dit project. De sleutel waarmee de controle de app aanspreekt is de openbare sleutel die ook in de app zelf zit; hij staat toch als geheim `SUPABASE_KEY` in GitHub (Settings → Secrets and variables → Actions). Wordt die sleutel in Supabase vervangen, vervang hem dan hier ook, anders toont de pagina storingen.

## Een melding toevoegen

Voeg een blok toe aan `meldingen.json` (de nieuwste update bovenaan). Soorten: `storing` (rood), `trager` (geel), `onderhoud` (blauw). Onderdelen: `app`, `inloggen`, `gegevens`, `bestanden`, `ai`, `openbaar`.

```json
[
  {
    "id": "2026-12-20-inloggen",
    "soort": "storing",
    "titel": "Inloggen lukt niet",
    "onderdelen": ["inloggen"],
    "start": "2026-12-20T09:12",
    "eind": null,
    "updates": [
      { "t": "2026-12-20T09:20", "s": "Oorzaak gevonden", "x": "De storing ligt bij onze databaseleverancier. Volgende update uiterlijk 10:00." },
      { "t": "2026-12-20T09:14", "s": "Onderzoek", "x": "Niemand kan op dit moment inloggen. Wie al is ingelogd kan gewoon verder werken." }
    ]
  }
]
```

- Opgelost? Zet `"eind"` op de eindtijd en voeg bovenaan een update toe met `"s": "Opgelost"`.
- Onderhoud: geef ook `"tot"` (geplande eindtijd). Ligt `start` in de toekomst, dan staat het als **Gepland**; tussen `start` en `tot` als **Bezig**; daarna vanzelf als afgerond.
- Tijden in Nederlandse tijd, zonder tijdzone (`2026-12-20T09:12`).

## Storingsformulier koppelen (Kaan, ± 10 minuten)

De knop **Storing doorgeven** opent `storing.html`. Zolang `storingFlow` in `status.js` leeg is, opent het formulier na versturen het mailprogramma van de melder met alles al ingevuld (naar support@binkgrc.nl). Met een Power Automate-flow komt de melding direct binnen, ook als de melder geen mailprogramma heeft ingesteld.

1. Ga naar make.powerautomate.com → **Create → Instant cloud flow** (of *Automated*) → kies de trigger **When a HTTP request is received**. Naam: `BinkGRC storingsformulier`.
2. Zet in de trigger **Who can trigger the flow** op **Anyone**. Een JSON-schema is niet nodig: het formulier stuurt gewone formuliervelden. Je leest ze uit met expressies:
   - `triggerFormDataValue('onderdeel')`: wat er niet werkt
   - `triggerFormDataValue('wat')`: wat er gebeurt
   - `triggerFormDataValue('naam')`, `triggerFormDataValue('organisatie')`, `triggerFormDataValue('email')`
3. Voeg een **Condition** toe: `triggerFormDataValue('website')` *is equal to* (leeg laten). Alleen bij **True** gaat de flow verder. Dat veld is onzichtbaar voor mensen; alleen robots vullen het in.
4. Onder **True**: **Post message in a chat or channel** naar het Teams-kanaal van de statusmeldingen, met bijvoorbeeld: *Storing gemeld via de statuspagina: [onderdeel] — [wat] — [naam], [organisatie], [email]*.
5. Ook onder **True**: **Send an email (V2)** naar support@binkgrc.nl (zolang dat adres nog niet bestaat: je eigen adres). Onderwerp `Storing BinkGRC: [onderdeel]`. Zet onder *Advanced parameters* **Reply To** op `triggerFormDataValue('email')`, zodat je met *Beantwoorden* direct de melder mailt.
6. Helemaal onderaan (buiten de Condition): een **Response**-actie: Status code `200`, header `Access-Control-Allow-Origin` = `https://status.binkgrc.nl`, body `{"ok":true}`. Zonder die header ziet het formulier niet dat het gelukt is en biedt het de mail-route aan.
7. **Save**. Open de trigger opnieuw en kopieer de **HTTP URL**. Plak die **niet** in een chat. Zet hem zelf in `status.js` bij `storingFlow: ''` (tussen de aanhalingstekens): op github.com → bink-status → `status.js` → potloodje → plakken → **Commit changes**.
8. Testen: vul het formulier op status.binkgrc.nl/storing.html in (wacht een paar seconden voor je verstuurt). Je moet de groene bevestiging zien en het bericht in Teams en in de mail.

**Let op: de URL is openbaar.** Iedereen die de pagina bekijkt, kan hem zien. Dat is te verantwoorden: de flow kan alleen een bericht in Teams en een mail aan jezelf maken, en het onzichtbare veld en een tijdscontrole houden de meeste robots tegen. Komt er toch spam binnen, maak dan een nieuwe URL (de flow kopiëren via *Save As* en de oude uitzetten) en zet die in `status.js`.

## Lokaal bekijken

```
python3 -m http.server 8790
```
Open daarna `http://localhost:8790/`. Om met testgegevens te kijken (alleen op localhost): `?data=<pad naar een stand.json>&meldingen=<pad naar meldingen.json>&nu=2026-12-15T14:35`. Zet testgegevens niet in dit project: alles hier is openbaar.
