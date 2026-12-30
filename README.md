# Air and Storm Log

Air quality at a monitor, a US county or any city: now, at a past hour, on a past day or over a stretch of days, on the
US AQI scale with the main pollutant. United States places are read from the AirNow daily monitor files, everywhere else
from the CAMS atmospheric model unless a monitor is named; `details.source` says which.
Storm warnings in the United States that are in force now (National Weather Service) or were in force at a past minute
(Iowa Environmental Mesonet archive), with hail, wind and tornado tags and end times.

A Telegraph miner for `AIR_QUALITY_INDEX_GENERAL`, `STORM_ALERT_GENERAL`, running as a Cloudflare Worker.

Live: https://telegraph-m10-air.swiftbotlab.workers.dev (try-it page) · YAML: [/miner-v4.yaml](https://telegraph-m10-air.swiftbotlab.workers.dev/miner-v4.yaml) (older versions stay at their addresses)

## Endpoints

| Route | Answers |
| --- | --- |
| `GET /v1/air?query=...` | US AQI, category, main pollutant and concentrations for a monitoring station, county or city, now, at a stated hour or on a stated day; the worst, best or mean of several days; how many hours were over a limit; two places compared. |
| `GET /v1/storm?query=...` | Tornado, severe thunderstorm and flash flood warnings covering a US place at a stated UTC time or now, when they end, and whether a warning named in the question is the one in force. For a whole state, the alerts in force now, counted by type. For a named part of a state, such as Northern Coos, New Hampshire, the alerts of that forecast zone and of its county. For the days ahead, a graded outlook from the forecast. |

`query` is the full question in plain words. For example:

```
curl -G https://telegraph-m10-air.swiftbotlab.workers.dev/v1/air --data-urlencode 'query=What was the air quality in Fresno, California on 14 August 2026?'
```

Every reply has `answer`, `confidence` and `status` (`ok`, `not_found`, `bad_input` or `error`), and `details.record` holds everything that was read.

A storm reply also has `risk_score`, from 0 to 1, and `risk_level`. This is a fixed rule of ours, not an official figure. It takes the strongest of what was read:

| Read | Score | Level |
| --- | --- | --- |
| Tornado, hurricane, storm surge or extreme wind warning, or an emergency | 1 | SEVERE |
| Any other warning in force, or a gust forecast of 93 km/h or more, or 100 mm of rain in a day | 0.8 | HIGH |
| A watch, or a gust forecast of 62 km/h or more, 50 mm in a day, or a thunderstorm | 0.5 | MODERATE |
| An advisory | 0.3 | LOW |
| A statement or outlook | 0.2 | LOW |
| A calm forecast | 0.1 | LOW |
| No alert in force | 0 | LOW |

When nothing was read, both fields are missing.
When a source does not answer, the reply names the part that could not be read just now. An unread source is never reported as "no record".

A question about a word of the subject, such as "What is PM2.5?", is answered from a handwritten table (`src/terms.js`) without a lookup.

## Sources

- AirNow daily monitor files (US EPA and partner agencies, some stations abroad).
- CAMS model through the Open-Meteo air quality API, for hourly values, for places outside the United States and for days without a monitor file.
- National Weather Service active alerts; Iowa Environmental Mesonet archive of storm-based warnings; National Hurricane Center list of active storms.
- Places: Open-Meteo geocoding (GeoNames).

Air quality forecasts and place data by [Open-Meteo.com](https://open-meteo.com/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The replies pick, round and reword the values. The model values contain modified Copernicus Atmosphere Monitoring Service information, and the place names come from [GeoNames](https://www.geonames.org/) (CC BY 4.0).

## Limits

- Official warnings are read for the United States only. Elsewhere the reply is a thunderstorm forecast and says it is not a warning.
- A whole country or state has no single figure. The reply says so and gives its capital or a large city.
- "Which city is the most polluted?" is answered from fifty large cities read at that moment, not from a ranking of the world.
- For a United States city on a past day, the highest monitor within 40 km is used and named.
- Hourly values come from the model, not from a monitor.
- AirNow daily files are preliminary data, not the final regulatory record.
- A clock time without a zone ("5:41 pm") is taken as the place's own time. A past day without a time is read from midnight to midnight there.
- The grade of an outlook (Low, Moderate, High) is a plain rule on forecast gusts, rain and thunderstorms, printed in every reply. It is not an official risk category.
- Forecast zones that name part of a county or a region are in `src/zones.js`, read from the National Weather Service on 24 December 2026.
- Warnings are matched to the centre of the named place. A large city can be partly covered.

## When a language model is used

The records are always read by code. The model never supplies a record.

- **When:** after a successful read, a model compares the plain sentence with the question. If the sentence already answers it, the sentence is
  returned as it is. If something asked for is missing, the model writes a fuller `answer` from the record. It also answers questions that bring their
  own data and name nothing to look up.
- **Which one:** a small one, `gemma-4-26b-a4b-it`, compares (`glm-4.7-flash` when it does not reply). `gpt-oss-120b` answers questions that
  describe a situation or bring their own data. Each kind stands in for the other when it does not reply. All run on Cloudflare Workers AI. If none
  replies, you get the plain sentence.
- **Daily limit:** each miner spends a fixed amount on models per UTC day, and one caller at most half of it. After that every reply is the plain
  sentence, until midnight UTC. A question a model would have to answer from its own data then gets no answer.
- **What it sees:** the first 2,000 characters of the question and the first part of a long record.
- **The guard:** a model's wording is thrown away, and the plain sentence returned with a note in `details.note`,
  if it holds a figure that is in neither the record nor the question, if it calls a complete record incomplete, or if it does not open with the same
  yes or no as a plain sentence that gives one. The guard checks figures and the opening verdict, not every word. It lets through whole numbers up to 12, and it does not run on
  questions answered from their own data. When such an answer opens with "Confirmed", the words "On the facts given, nothing looked up:" stand before it.
- **How to tell:** `details.method` is `record` when no model worded the answer, `record, worded by a model` when one did, and
  `reasoning over the question's own data` when nothing was read. `details.model` names the model and `details.record_answer` keeps the plain sentence.

Questions and answers are written to the Worker's log, without the caller's address. Do not send secrets.

## Run and test

```
npm test                      # offline: recorded source replies, plus tests that change a record and expect a changed answer
npx wrangler@4 dev            # local Worker on :8905
```

## License

MIT
