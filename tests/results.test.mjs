import test from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { openArchive, limits } from '../lib/results/archive.mjs'
import { overview, ceiling } from '../lib/results/reports.mjs'
import { readZip, attachPhotos } from '../app/results.mjs'

async function archive(entries) {
  const zip = new JSZip()
  for (const [name, value] of Object.entries(entries)) zip.file(name, value)
  return readZip(await zip.generateAsync({ type: 'nodebuffer' }))
}

const jpeg = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AJ/AB//Z',
  'base64',
)
const csv = 'predicted_palette.csv'
const json = 'predicted_palette.json'
test('valid CSV wins over a damaged redundant JSON file', async () => {
  const { d } = await archive({
    [csv]: '\uFEFFcolour,explanation\r\nBlue,"soft, cool"\r\n',
    [json]: '{',
  })
  assert.equal(d[csv][0].explanation, 'soft, cool')
})
test('empty CSV falls back to JSON', async () => {
  const { d } = await archive({ [csv]: 'colour\n', [json]: '[{"colour":"Blue"}]' })
  assert.equal((d[csv] || d[json])[0].colour, 'Blue')
})
test('rejects missing, empty and unsafe palette records', async () => {
  await assert.rejects(archive({ 'notes.txt': 'x' }), /no predicted palette/)
  for (const value of ['[]', '[null]', '[{}]', '[{"colour":"Red","explanation":{}}]']) {
    await assert.rejects(archive({ [json]: value }), /malformed/)
  }
})
test('never mixes unrelated reports or model runs', async () => {
  const { d } = await archive({ ['run/' + csv]: 'colour\nRed', 'compute_report.csv': 'mode\nhybrid' })
  assert.equal(d['compute_report.csv'], undefined)
  await assert.rejects(
    archive({ ['a/' + csv]: 'colour\nRed', ['b/' + csv]: 'colour\nBlue' }),
    /Multiple/,
  )
})
test('loads all three fallback images using Windows paths in nested exports', async () => {
  const { photos } = await archive({
    ['run/' + csv]: 'colour\nRed',
    'run/cluster_summary.csv': 'cluster\n1',
    'run/cleaned_styles.csv': 'cluster,image_path\n1,img\\a.jpg\n1,img/b.jpg\n1,img/c.jpg',
    'run/img/a.jpg': jpeg,
    'run/img/b.jpg': jpeg,
    'run/img/c.jpg': jpeg,
  })
  assert.equal(Object.keys(photos).length, 3)
  Object.values(photos).forEach((url) => URL.revokeObjectURL(url))
})

test('multiline quotes, numeric zero and missing fields', async () => {
  const { d } = await archive({
    [csv]: 'colour,confidence_pct,explanation\r\nBlue,0,"a ""quote""\r\nline"',
    'evaluation_report.csv': 'palette_accuracy,baseline_accuracy,silhouette_score\n0,10,',
    'cluster_forecast.csv':
      'cluster,predicted_share,historical_growth_pct,predicted_change_pp\n0,10,140,-5',
  })
  assert.equal(d[csv][0].explanation, 'a "quote"\r\nline')
  assert.equal(d[csv][0].confidence_pct, 0)
  assert.equal(overview(d).delta, -10)
  assert.equal(overview(d).silhouette, null)
  assert.equal(overview(d).count, null)
  assert.equal(d['cluster_forecast.csv'][0].historical_growth_pct, 140)
  assert.equal(d['cluster_forecast.csv'][0].predicted_change_pp, -5)
})
test('malformed CSV, invalid UTF-8 and out of range values', async () => {
  for (const bad of [
    'colour,colour\nA,B',
    'colour\n"a',
    'colour\na,b',
    'colour\na"b',
    'colour,confidence_pct\na,-1',
    'colour,predicted_colour_share_pct\na,NaN',
    Buffer.from([255]),
  ]) {
    await assert.rejects(archive({ [csv]: bad }), /malformed/)
  }
  const { d, warnings } = await archive({
    [csv]: 'colour\n"bad',
    [json]: '[{"colour":"Red","hex_code":"url(bad)"}]',
    'evaluation_report.csv': 'silhouette_score\n1.1',
  })
  assert.equal(d[json][0].hex_code, null)
  assert.equal(warnings.length, 3)
})
test('series ordered by period with blank shares preserved', async () => {
  const { d } = await archive({
    [csv]: 'colour\nred',
    'monthly_trends.csv': ',0,1\n2020-03,40,\n2020-01,0,100',
  })
  assert.equal(d['monthly_trends.csv'][0][''], '2020-01')
  assert.equal(d['monthly_trends.csv'][1]['1'], null)
  assert.equal(ceiling([null, 0, 91]), 100)
  assert.equal(ceiling([101]), 110)
})
test('unsafe paths, aliases, nested ZIP, and symlinks', async () => {
  for (const path of [
    '../a',
    'C:/a',
    '/a',
    'a/../b',
    'nested.zip',
    'PREDICTED_PALETTE.csv',
    '\\\\host\\x',
  ]) {
    await assert.rejects(archive({ [csv]: 'colour\nRed', [path]: 'a' }))
  }
  const z = new JSZip().file(csv, 'colour\nRed', { unixPermissions: 0o120777 })
  await assert.rejects(
    readZip(await z.generateAsync({ type: 'nodebuffer', platform: 'UNIX' })),
    /symbolic/,
  )
})
test('bounds, falsified sizes, CRC and original bytes', async () => {
  const z = new JSZip().file(csv, 'colour\nRed')
  const buffer = await z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
  assert.equal((await readZip(buffer)).zip, buffer)
  for (const key of Object.keys(limits))
    await assert.rejects(openArchive(buffer, { ...limits, [key]: 0 }))
  const offset = buffer.indexOf(Buffer.from('504b0102', 'hex'))
  const fake = Buffer.from(buffer)
  fake.writeUInt32LE(1, 22)
  fake.writeUInt32LE(1, offset + 24)
  await assert.rejects(readZip(fake), /declared/)
  buffer.writeUInt32LE(1, 14)
  buffer.writeUInt32LE(1, offset + 16)
  await assert.rejects(readZip(buffer), /checksum/)
})
test('invalid images omitted and partial URL creation cleaned up', async (t) => {
  const { photos, warnings } = await archive({ [csv]: 'colour\nRed', 'trends.png': '<script>' })
  assert.equal(Object.keys(photos).length, 0)
  assert.equal(warnings.length, 1)
  const revoke = t.mock.method(URL, 'revokeObjectURL', () => {})
  t.mock.method(URL, 'createObjectURL', (v) => {
    if (v === 2) throw Error('failed')
    return 'blob:first'
  })
  assert.throws(() =>
    attachPhotos({
      images: [
        ['a', 1],
        ['b', 2],
      ],
    }),
  )
  assert.deepEqual(revoke.mock.calls[0].arguments, ['blob:first'])
})
test('invalid report shapes and overnested metadata remain optional', async () => {
  const {d,warnings}=await archive({
    [csv]:'colour\nBlue',
    'compute_report.csv':'other\n12',
    'historical_trends.csv':'0,1\n2012,30',
    'manifest.json':'{"data":'+'['.repeat(18)+'0'+']'.repeat(18)+'}',
  })
  assert.equal(warnings.length,3)
  assert.deepEqual(Object.keys(d),[csv])
})
