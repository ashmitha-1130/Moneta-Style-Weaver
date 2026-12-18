import test from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import {readZip} from '../app/results.mjs'

async function archive(entries) {
  const zip = new JSZip()
  for (const [name, value] of Object.entries(entries)) zip.file(name, value)
  return readZip(await zip.generateAsync({type:'nodebuffer'}))
}

const csv = 'predicted_palette.csv'
const json = 'predicted_palette.json'
test('valid CSV wins over a damaged redundant JSON file', async () => {
  const {d} = await archive({[csv]:'\uFEFFcolour,explanation\r\nBlue,"soft, cool"\r\n',[json]:'{'})
  assert.equal(d[csv][0].explanation, 'soft, cool')
})
test('empty CSV falls back to JSON', async () => {
  const {d} = await archive({[csv]:'colour\n',[json]:'[{"colour":"Blue"}]'})
  assert.equal((d[csv] || d[json])[0].colour, 'Blue')
})
test('rejects missing, empty and unsafe palette records', async () => {
  await assert.rejects(archive({'notes.txt':'x'}), /no predicted palette/)
  for (const value of ['[]','[null]','[{}]','[{"colour":"Red","explanation":{}}]']) {
    await assert.rejects(archive({[json]:value}), /malformed/)
  }
})
test('never mixes unrelated reports or model runs', async () => {
  const {d} = await archive({['run/'+csv]:'colour\nRed','compute_report.csv':'mode\nhybrid'})
  assert.equal(d['compute_report.csv'], undefined)
  await assert.rejects(archive({['a/'+csv]:'colour\nRed',['b/'+csv]:'colour\nBlue'}), /Multiple/)
})
test('loads all three fallback images using Windows paths in nested exports', async () => {
  const {photos} = await archive({
    ['run/'+csv]:'colour\nRed',
    'run/cluster_summary.csv':'cluster\n1',
    'run/cleaned_styles.csv':'cluster,image_path\n1,img\\a.jpg\n1,img/b.jpg\n1,img/c.jpg',
    'run/img/a.jpg':'a','run/img/b.jpg':'b','run/img/c.jpg':'c'
  })
  assert.equal(Object.keys(photos).length, 3)
  Object.values(photos).forEach(url=>URL.revokeObjectURL(url))
})
