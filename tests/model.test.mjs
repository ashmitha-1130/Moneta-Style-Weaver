import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import JSZip from 'jszip'
import { service } from '../lib/server/jobs.mjs'
import { handle } from '../lib/server/http.mjs'
import { artifact } from '../lib/server/store.mjs'
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sw-jobs-'))
const root = temp()
const local = service({ root })
const GET = (req) => handle(req, [], local),
  POST = GET
import { setTimeout as delay } from 'node:timers/promises'

const url = 'http://localhost/api/model'
const request = (headers = {}) =>
  new Request(url, { method: 'POST', headers: { host: 'localhost', ...headers } })
const intent = { 'x-style-weaver': 'run' }

test('rejects missing intent, opaque and mismatched origins', async () => {
  for (const headers of [
    {},
    { ...intent, origin: 'null' },
    { ...intent, origin: 'http://example.org' },
  ]) {
    assert.equal((await POST(request(headers))).status, 403)
  }
})

test('prevents duplicate jobs and reports a missing interpreter', async () => {
  process.env.SW_PYTHON = 'nonexistent-style-weaver-interpreter'
  const first = POST(request(intent))
  assert.equal((await POST(request(intent))).status, 409)
  assert.equal((await first).status, 202)
  let status
  for (let i = 0; i < 100; i++) {
    status = await (await GET(new Request(url))).json()
    if (status.status !== 'running') break
    await delay(50)
  }
  assert.equal(status.status, 'failed')
  assert.match(status.error, /SW_PYTHON/)
  assert.equal((await GET(new Request(url + '?download=1'))).status, 404)
})

function fake(options = {}) {
  const child = new EventEmitter()
  child.stdout = new PassThrough()
  child.stderr = new PassThrough()
  child.kill = () => {
    setImmediate(() => child.emit('close', null))
    return true
  }
  const svc = service({ root: temp(), launch: () => child, ...options })
  const [status, { runId }] = svc.start()
  assert.equal(status, 202)
  return { svc, child, runId, output: path.join(svc.db.directory(runId), artifact) }
}
async function terminal({ svc, runId }) {
  for (let i = 0; i < 150; i++) {
    const current = svc.db.get(runId)
    if (current?.finishedAt) return current
    await delay(15)
  }
  assert.fail('No terminal state')
}
test('host allowlist, scheme, request body, path scope and no-store', async () => {
  for (const headers of [
    { host: 'remote.test' },
    { origin: 'https://localhost' },
    { 'sec-fetch-site': 'cross-site' },
    { origin: 'http://localhost/path' },
  ]) {
    assert.equal((await POST(request({ ...intent, ...headers }))).status, 403)
  }
  assert.equal(
    (await POST(new Request(url, { method: 'POST', headers: intent, body: 'x' }))).status,
    400,
  )
  assert.equal((await handle(new Request(url), ['runs', '..', 'download'], local)).status, 404)
  assert.equal((await GET(new Request(url))).headers.get('cache-control'), 'no-store')
})
test('error and close settle once, logs hide arbitrary output', async () => {
  const run = fake()
  run.child.stdout.write('START: Catalogue validation\nsecret=/home/user/file\n')
  run.child.emit('error', Error('private path'))
  run.child.emit('close', 0)
  const job = await terminal(run)
  assert.equal(job.stage, 'Catalogue validation')
  assert.doesNotMatch(job.logs, /secret/)
  assert.equal(job.code, 'RUN_FAILED')
})
test('failure, missing output and corrupt ZIP', async () => {
  for (const [exit, code] of [
    [1, 'RUN_FAILED'],
    [0, 'OUTPUT_MISSING'],
    [0, 'ARCHIVE_INVALID'],
  ]) {
    const run = fake()
    if (code === 'ARCHIVE_INVALID') fs.writeFileSync(run.output, 'bad')
    run.child.emit('close', exit)
    assert.equal((await terminal(run)).code, code)
  }
})
test('only owned jobs cancel, with timeout distinct from cancellation', async () => {
  const run = fake()
  assert.equal(run.svc.cancel('other')[0], 409)
  assert.equal(run.svc.cancel(run.runId)[0], 202)
  assert.equal((await terminal(run)).status, 'cancelled')
  assert.equal((await terminal(fake({ timeout: 15 }))).code, 'RUN_TIMEOUT')
})
test('lease contention and recovery after dead worker', async () => {
  const root = temp(),
    run = fake({ root })
  const other = service({ root })
  assert.equal(other.start()[0], 409)
  const old = other.db.get(run.runId)
  other.db.save({ ...old, owner: 0 })
  fs.writeFileSync(path.join(root, '.active', 'owner.json'), JSON.stringify({ id: run.runId, pid: 0 }))
  assert.equal(other.db.get(run.runId).status, 'interrupted')
  const retry = fake({ root })
  retry.child.emit('close', 1)
  await terminal(retry)
  run.child.emit('close', 1)
})
test('verified bytes persisted across service restart, scoped download and tamper check', async () => {
  const root = temp(),
    run = fake({ root })
  const zip = await new JSZip()
    .file('predicted_palette.csv', 'colour\nBlue')
    .generateAsync({ type: 'nodebuffer' })
  fs.writeFileSync(run.output, zip)
  run.child.emit('close', 0)
  assert.equal((await terminal(run)).status, 'complete')
  const other = service({ root })
  const download = () => handle(new Request(url), ['runs', run.runId, 'download'], other)
  const response = await download()
  assert.equal(response.status, 200)
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), zip)
  fs.writeFileSync(run.output, 'changed')
  assert.equal((await download()).status, 404)
})
