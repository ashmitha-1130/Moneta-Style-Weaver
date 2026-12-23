import fs from 'node:fs'
import path from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import { open } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { limits } from '../results/archive.mjs'
import { unpack } from '../../app/results.mjs'

export const validId = (id) =>
  typeof id === 'string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/.test(id)
export const active = (job) => ['queued', 'running', 'cancel_requested'].includes(job?.status)
export const artifact = 'Style_Weaver_Results.zip'
export const now = () => new Date().toISOString()
const alive = (pid) => {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return e.code !== 'ESRCH'
  }
}
function safe(pathname, dir = false) {
  const info = fs.lstatSync(pathname)
  if (info.isSymbolicLink() || (dir ? !info.isDirectory() : !info.isFile() || info.nlink !== 1))
    throw Error('Unsafe managed path')
  return info
}
function json(filename) {
  if (safe(filename).size > 200000) throw Error('Invalid manifest')
  return JSON.parse(fs.readFileSync(filename, 'utf8'))
}
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')

export function store(root) {
  function ensure() {
    try {
      fs.mkdirSync(root, { mode: 0o700 })
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
    }
    safe(root, true)
    fs.accessSync(root, fs.constants.W_OK)
  }
  function directory(id) {
    if (!validId(id)) throw Error('Invalid run ID')
    safe(root, true)
    const dir = path.join(root, id)
    safe(dir, true)
    return dir
  }
  function save(job) {
    const dir = directory(job.runId),
      tmp = path.join(dir, randomUUID() + '.tmp')
    fs.writeFileSync(tmp, JSON.stringify(job), { flag: 'wx', mode: 0o600, flush: true })
    fs.renameSync(tmp, path.join(dir, 'job.json'))
  }
  function get(id) {
    try {
      const job = json(path.join(directory(id), 'job.json'))
      if (job.runId !== id || !Number.isFinite(Date.parse(job.startedAt))) return null
      if (active(job) && !alive(job.owner) && !alive(job.child)) {
        Object.assign(job, {
          status: 'interrupted',
          code: 'SERVER_RESTART',
          error: 'Server restarted. Start a new run.',
          finishedAt: now(),
        })
        save(job)
      }
      return job
    } catch {
      return null
    }
  }
  function list() {
    ensure()
    return fs
      .readdirSync(root)
      .filter(validId)
      .map(get)
      .filter(Boolean)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  }
  const lock = path.join(root, '.active')
  function owner() {
    safe(lock, true)
    return json(path.join(lock, 'owner.json'))
  }
  function reserve(job) {
    ensure()
    // Publish a fully written owner record atomically, even across Node workers.
    const temp = path.join(root, '.owner-' + job.runId)
    fs.mkdirSync(temp, { mode: 0o700 })
    fs.writeFileSync(
      path.join(temp, 'owner.json'),
      JSON.stringify({ id: job.runId, pid: process.pid }),
      { flag: 'wx', mode: 0o600 },
    )
    try {
      try {
        fs.renameSync(temp, lock)
      } catch (e) {
        if (!fs.existsSync(lock)) throw e
        const old = owner()
        if (!validId(old.id) || alive(old.pid) || active(get(old.id))) return false
        // Only one worker may reclaim this particular stale lease.
        try {
          fs.renameSync(lock, path.join(root, '.recovered-' + old.id))
        } catch {
          return false
        }
        try {
          fs.renameSync(temp, lock)
        } catch {
          return false
        }
      }
    } finally {
      if (fs.existsSync(temp)) {
        fs.unlinkSync(path.join(temp, 'owner.json'))
        fs.rmdirSync(temp)
      }
    }
    try {
      fs.mkdirSync(path.join(root, job.runId), { mode: 0o700 })
      save(job)
      return true
    } catch (e) {
      release(job.runId)
      throw e
    }
  }
  function release(id) {
    if (fs.existsSync(lock) && owner().id === id) {
      const released = path.join(root, '.released-' + id)
      fs.renameSync(lock, released)
      fs.unlinkSync(path.join(released, 'owner.json'))
      fs.rmdirSync(released)
    }
  }
  async function result(job, download = false) {
    const file = path.join(directory(job.runId), artifact)
    const stat = safe(file)
    if (!stat.size || stat.size > limits.compressed) throw Error('Invalid archive size')
    const handle = await open(file, 'r')
    try {
      const check = await handle.stat()
      if (check.ino !== stat.ino || check.dev !== stat.dev || check.size !== stat.size)
        throw Error('Changed artifact')
      if (download) {
        const hash = createHash('sha256')
        for await (const chunk of handle.createReadStream({ autoClose: false })) hash.update(chunk)
        if (hash.digest('hex') !== job.hash) throw Error('Changed artifact')
        return new Response(Readable.toWeb(handle.createReadStream({ start: 0 })), {
          headers: {
            'Content-Type': 'application/zip',
            'Content-Length': String(stat.size),
            'Content-Disposition': 'attachment; filename="' + artifact + '"',
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        })
      }
      const bytes = await handle.readFile()
      const { d } = await unpack(bytes, undefined, true)
      const m = d['manifest.json']
      if (m && m.run_id !== job.runId) throw Error('Wrong run')
      job.hash = digest(bytes)
      job.bytes = stat.size
      job.mode = m?.mode ?? null
      job.synthetic = m?.synthetic_test_data === true
      await handle.close()
    } catch (e) {
      await handle.close()
      throw e
    }
  }
  return { ensure, get, list, directory, reserve, release, save, result }
}
