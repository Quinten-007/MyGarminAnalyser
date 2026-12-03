# Loopstatus

Een persoonlijk hardloopdashboard op basis van je eigen Garmin-data. Het toont in één oogopslag of je vooruitgaat of achteruit, vergelijkt je met je doel en geeft een korte, concrete analyse van wat goed gaat en wat je kunt aanpakken.

Mobile-first, werkt lokaal, geen account of server nodig. Je data blijft op je eigen computer.

> Gemaakt door **Quinten De Smet**, gebouwd met **Claude (Anthropic)** als AI-assistent.
> Dit project is niet gelieerd aan Garmin. Het is geen medisch advies.

## Functies

- **Statusoordeel:** "Je gaat vooruit", "Je niveau is stabiel" of "Je zit in een mindere periode", op basis van meerdere metingen.
- **Acht metingen** die je laatste periode vergelijken met de periode ervoor: conditie (meter per hartslag), tempo bij lange runs, langste run, volume, HRV, rusthartslag, slaap en Body Battery.
- **Eigen doel:** kies je afstand (5 km tot marathon of een eigen afstand), streeftijd of streeftempo en eventueel een wedstrijddatum. Er zit niets hardcoded in.
- **Persoonlijke analyse:** een automatisch tekstblok met wat goed gaat en wat je kunt aanpakken (weekvolume, lange duurloop, rustige versus zware runs, tempotraining, overbelasting, herstel), plus een grove schatting van je huidige tijd op je doelafstand.
- **Grafieken met uitleg:** tik op een titel of meting voor een korte uitleg.
- **Mobile-first:** ontworpen voor telefoons, schaalt mee naar tablet en desktop. Licht en donker volgen je systeem.
- **Incrementele sync:** het sync-script vult je historie aan en kan na een onderbreking verdergaan.

## Hoe het werkt

```
Garmin Connect  ──(Personal API)──>  garmin_sync.py  ──>  garmin_data.js  ──>  garmin_dashboard.html
```

1. `garmin_sync.py` haalt je data op via de officiële Garmin Connect Personal API en bewaart die in `garmin_data.js`.
2. `garmin_dashboard.html` leest dat bestand in je browser en tekent alles. Je instellingen (doel, datum) staan in de lokale opslag van je browser.

Er worden geen namen, locaties of GPS-gegevens bewaard.

## Vereisten

- Een Garmin-horloge dat synchroniseert met Garmin Connect
- [Python](https://www.python.org/downloads/) 3.8 of nieuwer (alleen de standaardbibliotheek)
- Een moderne browser (internet is nodig voor de grafiekbibliotheek)

## Installatie

1. **Clone of download** dit project.
2. **Maak een Personal API key aan** in Garmin Connect (web): Instellingen, dan _Personal API Key_, dan _Create Key_. Kies een geldigheid (30 dagen tot 1 jaar). De key wordt maar één keer getoond.
3. **Maak je `.env`** door `.env.example` te kopiëren naar `.env` en je key in te vullen:
   ```
   GARMIN_API_KEY=jouw-key-hier
   ```
4. Zet `.env` nooit in Git. Dat staat al in `.gitignore`.

## Gebruik

1. **Data ophalen**
   ```
   python garmin_sync.py
   ```
   De eerste keer haalt het je hele hardloophistorie op en de laatste 120 dagen dagdata (`--days 365` voor meer). Draai het daarna af en toe opnieuw om bij te werken. Garmin begrenst het aantal aanroepen. Het script wacht dan zelf en gaat bij een volgende run verder waar het bleef.
2. **Dashboard openen**: open `garmin_dashboard.html` in je browser, bij voorkeur via de VS Code-extensie _Live Server_ of een lokale server (`python -m http.server`). Zo blijven je instellingen op dezelfde plek bewaard.
3. **Eerste keer:** er opent een venster waarin je je doel invult. Later pas je dat aan via het instellingen-icoon rechtsboven.

## Hoe de oordelen werken

| Meting           | Vergelijking                                                  | Telt als verschil bij |
| ---------------- | ------------------------------------------------------------- | --------------------- |
| Conditie         | meter per hartslag                                            | meer dan 1,5%         |
| Tempo lange runs | gemiddeld tempo runs van minstens de helft van je doelafstand | meer dan 1,5%         |
| Langste run      | langste run in de periode                                     | meer dan 10%          |
| Volume           | kilometers in de periode                                      | meer dan 10%          |
| HRV              | laatste 7 nachten tegenover de 7 ervoor                       | meer dan 5%           |
| Rusthartslag     | laatste 7 dagen tegenover de 7 ervoor                         | meer dan 1,5 slag     |
| Slaap            | slaapscore, 7 dagen tegenover 7                               | meer dan 3 punten     |
| Body Battery     | hoogste waarde per dag, 7 tegenover 7                         | meer dan 5 punten     |

De periode voor runs kiest zichzelf (4, 8 of 12 weken), zodat er in beide periodes genoeg runs zitten. Het eindoordeel verschijnt pas bij minstens twee metingen met genoeg data en telt conditie, tempo bij lange runs, HRV en rusthartslag.

De analyse gebruikt eenvoudige vuistregels, onder meer een richtwaarde voor weekvolume en lange duurloop per afstand, een schatting van je maximale hartslag (of de waarde die je invult) en de formule van Riegel voor de geschatte tijd. Het zijn richtlijnen en geen trainingsschema.

## Projectstructuur

```
├── garmin_dashboard.html   structuur van het dashboard
├── dashboard.css           styling (mobile-first)
├── dashboard.js            logica, analyse, instellingen
├── garmin_sync.py          haalt je data op uit Garmin Connect
├── garmin_probe.py         optioneel: test welke endpoints bij jou werken
├── .env.example            voorbeeld voor je key
├── .gitignore
├── .prettierignore
├── LICENSE
└── README.md
```

## Privacy en veiligheid

- Je API key staat alleen in `.env`. Die staat in `.gitignore`.
- `garmin_data.js`, `garmin_data.json` en de mappen `garmin_raw*` bevatten gezondheidsdata en staan ook in `.gitignore`.
- Publiceer het dashboard niet online samen met je data (bijvoorbeeld op GitHub Pages).
- Is je key per ongeluk gedeeld? Verwijder hem in Garmin Connect en maak een nieuwe aan.

## Problemen oplossen

- **429 Too Many Requests:** Garmin vraagt om rustig aan te doen. Het script wacht en probeert opnieuw. Draai het later nog eens.
- **HRV, rusthartslag of slaap blijven leeg:** je horloge heeft in die periode niets gemeten, of de vorige periode is leeg. Draai de sync opnieuw en wacht een week.
- **Key verlopen:** maak een nieuwe aan en werk `.env` bij. Garmin mailt een week van tevoren.

## Licentie

MIT, zie [LICENSE](LICENSE).
