import { forecast, cities, province } from './index.mjs'

const [place = 'Ankara', hours = '6'] = process.argv.slice(2)
const reports = await forecast(place === '--all' ? cities : [province(place)], { hours: Number(hours) })
console.log('DWD ICON-EU and ECMWF IFS via Open-Meteo · https://open-meteo.com/ · CC BY 4.0')
console.table(reports.flatMap(({ location, hourly }) =>
  hourly.map(({ utc, icon, ecmwf, spreadC }) => ({
    city: location.name, utc, iconC: icon.tempC, ifsC: ecmwf.tempC, spreadC,
    feelsC: icon.feelsC, from: icon.from, kmh: icon.windKmh, gust: icon.gustKmh,
    snowLineM: icon.snowLineM, settling: icon.settling
  }))))
