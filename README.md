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

## Lokaal bekijken

```
python3 -m http.server 8790
```
Open daarna `http://localhost:8790/`. Om met testgegevens te kijken (alleen op localhost): `?data=<pad naar een stand.json>&meldingen=<pad naar meldingen.json>&nu=2026-12-15T14:35`. Zet testgegevens niet in dit project: alles hier is openbaar.
