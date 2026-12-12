# Neon Weather Engine

**Compare hourly DWD ICON-EU and ECMWF IFS forecasts for all 81 Turkish province centres or your own coordinates.** A small ES module for Node.js 22+, with no runtime dependencies.

## Quick start

```sh
git clone https://github.com/cyrex4770625-dotcom/neon-weather-engine.git
cd neon-weather-engine
node --test                  # offline
node example.mjs İzmir 6     # live, six hours
node example.mjs 06 24       # Ankara by plate code
node example.mjs --all 1     # 81 centres, one hour each
```

The live examples use Open-Meteo's non-commercial endpoint. Check the [service terms](https://open-meteo.com/en/terms) before running them. No account is needed for the offline tests.

## Compare two locations

Save this as `demo.mjs` alongside `index.mjs` and run `node demo.mjs`.

```js
import { forecast, province } from './index.mjs'

const places = [province('İstanbul'), { name: 'Custom', lat: 40.2, lon: 29.1 }]
const reports = await forecast(places, { hours: 12 })
for (const { location, hourly } of reports) {
  for (const { utc, icon, ecmwf, spreadC } of hourly) {
    if (spreadC !== null && spreadC >= 3) {
      console.log(location.name, utc, icon.tempC, ecmwf.tempC, spreadC)
    }
  }
}
```

A 3 °C difference here is just an example filter. Model disagreement is not a probability or a measure of which forecast is correct.

## What you get

| Export | Behaviour |
| --- | --- |
| `cities`, `province(nameOrId)` | Approximate representative city points in plate order. Accepts Turkish and ASCII spelling. Each point represents one location, not a province-wide average. |
| `forecast(points, options)` | 1–72 hours (default 24), UTC, batches of up to ten. Options include `hours`, `endpoint`, `fetcher` and `signal`. Rejects failed requests and inconsistent batches. |
| `compare(payload)` | Parses one [Open-Meteo](https://open-meteo.com/en/docs) response with model suffixes `icon_eu` and `ecmwf_ifs025`. Returns hourly rows with both forecasts and the absolute temperature spread. |
| `windFrom(degrees)` | Meteorological direction of origin, 16 compass sectors. Calm winds have no direction in forecast rows. |
| `windChillC(tempC, windKmh)` | [NWS wind chill](https://www.weather.gov/safety/cold-wind-chill-chart) in °C, only at ≤10 °C with wind above 3 mph. |
| `freezingLevel([{m,c}, ...])` | First zero or descending crossing in a height-sorted air profile, linearly interpolated in metres above sea level. No extrapolation. |
| `settling({snowCm,tempC,surfaceC})` | Experimental screening rule described below. |

Each model row contains `tempC`, provider-reported `feelsC`, `windKmh`, `degrees`, `from`, `gustKmh`, `precipMm`, `snowCm`, `snowLineM`, `freezingM`, `surfaceC` and `settling`. Missing model quantities stay **null**, including unsupported snow-line fields. Snow line comes from `snowfall_height`. The atmospheric freezing level can differ substantially.

## Snow on the ground

For a forecast hour with no snowfall the result is `no-snowfall`. Otherwise, air and modelled surface soil temperatures at or below 0 °C yield `favorable`. Either above 2 °C yields `unfavorable`. Intermediate conditions yield `marginal`. Missing required inputs yield `null`.

These thresholds have not been calibrated against observations. Soil temperature is a proxy that cannot capture individual roads, roofs, existing snow, sunshine or melt. Do not interpret this signal as a percentage, snow depth or a safety warning.

## Data and license

[MIT](LICENSE) covers this code. It does not grant access to a hosted forecast service. For commercial use, configure an authorized endpoint and fetcher or supply compatible data to `compare`. The default live request sends the coordinates to Open-Meteo. Cache results in applications and observe provider limits.

Credit [Open-Meteo](https://open-meteo.com/), [DWD ICON-EU](https://opendata.dwd.de/weather/nwp/icon-eu/) and [ECMWF IFS](https://www.ecmwf.int/en/forecasts/datasets/open-data) when displaying forecasts. See [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and the source terms. Identify derived comparisons and snow indicators as your own processing.

## Contributing

This is an initial release. Reproducible examples of missing fields and regional snow observations are welcome. Run `node --test` before opening a pull request. Keep fixtures synthetic and do not include credentials or personal locations.
