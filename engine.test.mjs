import test from 'node:test'
import assert from 'node:assert/strict'
import { cities, province, compare, forecast, windFrom, settling, freezingLevel } from './index.mjs'

function sample() {
  return {
    utc_offset_seconds: 0,
    hourly_units: { temperature_2m_icon_eu: '°C', temperature_2m_ecmwf_ifs025: '°C' },
    hourly: { time: ['2026-01-12T00:00'], temperature_2m_icon_eu: [0], temperature_2m_ecmwf_ifs025: [-1.2] }
  }
}
test('81 distinct provinces, Turkish and ASCII spellings', () => {
  assert.equal(new Set(cities.map(c => c.name)).size, 81)
  assert.equal(province('İZMİR'), province('izmir'))
  assert.equal(province('06').name, 'Ankara')
  assert.equal(province('igdir').id, 76)
  assert.throws(() => province('82'))
})
test('wind wraps north and handles missing directions', () => {
  assert.deepEqual([0, 90, 225, 359, 360, -1, null].map(windFrom), ['N','E','SW','N','N',null,null])
})
test('zero crossing is interpolated, not extrapolated', () => {
  assert.equal(freezingLevel([{ m: 500, c: 3 }, { m: 900, c: -1 }]), 800)
  assert.equal(freezingLevel([{ m: 0, c: -4 }]), null)
  assert.throws(() => freezingLevel([{ m: 1, c: 0 }, { m: 1, c: 1 }]))
})
test('settling is categorical and distinguishes unknown from dry', () => {
  assert.equal(settling({}), null)
  assert.equal(settling({ snowCm: 0 }), 'no-snowfall')
  assert.equal(settling({ snowCm: 1, tempC: -1 }), null)
  assert.deepEqual([-1,1,4].map(surfaceC => settling({ snowCm: 1, tempC: -1, surfaceC })),
    ['favorable','marginal','unfavorable'])
})
test('model spread includes zero, missing values stay null', () => {
  const input = sample()
  assert.equal(compare(input)[0].spreadC, 1.2)
  input.hourly.temperature_2m_icon_eu[0] = null
  assert.equal(compare(input)[0].spreadC, null)
  assert.equal(compare(input)[0].ecmwf.snowLineM, null)
})
test('reject shifted, inconsistent and non-metric inputs', () => {
  assert.throws(() => compare({ ...sample(), utc_offset_seconds: 10800 }))
  const data = sample()
  data.hourly.temperature_2m_icon_eu.push(1)
  assert.throws(() => compare(data))
  data.hourly.temperature_2m_icon_eu.pop()
  data.hourly_units.temperature_2m_icon_eu = '°F'
  assert.throws(() => compare(data))
})
test('batch requests preserve order and separate locations', async () => {
  const sizes = []
  const fetcher = async url => {
    const points = url.searchParams.get('latitude').split(',')
    sizes.push(points.length)
    const rows = points.map((p, location_id) => ({ ...sample(), location_id, elevation: Number(p) }))
    return Response.json(rows.length === 1 ? rows[0] : rows)
  }
  const results = await forecast(cities, { fetcher })
  assert.deepEqual(sizes, [10,10,10,10,10,10,10,10,1])
  assert.deepEqual(results.map(r => r.elevationM), cities.map(c => c.lat))
})
test('fail explicitly on invalid requests, HTTP errors and missing places', async () => {
  await assert.rejects(forecast([{lat:93,lon:0}]), RangeError)
  await assert.rejects(forecast(cities, {hours:0}), RangeError)
  await assert.rejects(forecast(cities, {fetcher:async()=>new Response(null,{status:429})}), /429/)
  await assert.rejects(forecast(cities, {fetcher:async()=>Response.json(sample())}), /count/)
})

test('cold wind index respects the NWS validity range', async () => {
  const { windChillC } = await import('./index.mjs')
  assert.equal(Math.round(windChillC(0, 20)), -5)
  assert.equal(windChillC(11, 20), null)
  assert.equal(windChillC(-4, 4), null)
})
