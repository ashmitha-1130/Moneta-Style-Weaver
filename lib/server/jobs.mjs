import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { store, now, active } from './store.mjs'

const errors = {
  RUN_FAILED: 'Pipeline failed. Check the last stage, input schema and available disk space.',
  RUN_CANCELLED: 'Run cancelled.',
  RUN_TIMEOUT: 'Time limit reached. Check SW_RUN_TIMEOUT_SECONDS.',
  PYTHON_NOT_FOUND: 'Python executable not found. Set SW_PYTHON to the installed Python executable.',
  DEPENDENCY_MISSING: 'Install the required packages in the SW_PYTHON environment.',
  INPUT_INVALID: 'Check archive limits, input files and SW settings in preflight.',
  OUTPUT_MISSING: 'Model finished without creating an archive.',
  ARCHIVE_INVALID: 'Output failed ZIP or report verification.',
  STORAGE_ERROR: 'Cannot persist run. Check disk space and permissions.',
}
function bounded(variable, fallback, min, max) {
  const n = Number(process.env[variable])
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback
}
function config() {
  const env = { PYTHONUNBUFFERED: '1', PYTHONUTF8: '1', MPLBACKEND: 'Agg' }
  for (const [name, value] of Object.entries(process.env)) {
    if (
      /^(path|systemroot|windir|temp|tmp|tmpdir|home|userprofile|localappdata|appdata|programdata|programfiles|lang|ld_library_path|SW_(CATALOGUE_ZIP|SOCIAL_ZIP|TARGET_SIZE|USE_SOCIAL|CATALOGUE_RIGHTS|CATALOGUE_PRIVACY_REVIEWED|SOCIAL_SOURCE|SOCIAL_RIGHTS|SOCIAL_PRIVACY_REVIEWED|MAX_ARCHIVE_BYTES|MAX_EXPANDED_BYTES|MAX_ARCHIVE_ENTRIES|ALLOW_DOWNLOADS|EXPORT_IMAGES))$/i.test(
        name,
      )
    )
      env[name] = value
  }
  return {
    python: process.env.SW_PYTHON || 'python',
    script: path.join(process.cwd(), 'model', 'run_model.py'),
    options: {
      env,
      cwd: process.cwd(),
      windowsHide: true,
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    },
    timeout: bounded('SW_RUN_TIMEOUT_SECONDS', 7200, 1, 86400) * 1000,
    maxLog: bounded('SW_MAX_LOG_BYTES', 16000, 128, 64000),
  }
}
export function service({ root = path.join(process.cwd(), 'runs'), launch = spawn, timeout } = {}) {
  const db = store(root)
  let owned = null,
    probe = null
  const starts = []
  function view(job, summary = false) {
    if (!job) return { status: 'idle', logs: '', hasResults: false, error: null }
    const { runId, status, startedAt, finishedAt, stage, logs, error, code, mode, bytes, synthetic } =
      job
    return {
      runId,
      status,
      startedAt,
      finishedAt,
      stage,
      logs: summary ? undefined : logs,
      error,
      code,
      mode,
      bytes,
      synthetic,
      hasResults: status === 'complete',
      canCancel: status === 'running' && owned?.job.runId === runId && !!owned?.child,
    }
  }
  async function readiness() {
    const { python, script, options, timeout } = config()
    let output = true
    try {
      db.ensure()
    } catch {
      output = false
    }
    const disabled = process.env.SW_DISABLE_RUNS === 'true'
    const base = { disabled, output, timeoutSeconds: timeout / 1000, ready: false }
    if (disabled) return base
    try {
      const { stdout } = await promisify(execFile)(python, [script, '--preflight'], {
        ...options,
        timeout: 12000,
        maxBuffer: 8192,
      })
      const data = JSON.parse(stdout)
      return { ...base, ...data, ready: output && data.ready }
    } catch (e) {
      return {
        ...base,
        error:
          e.code === 'ENOENT'
            ? errors.PYTHON_NOT_FOUND
            : 'Python readiness check failed. Verify SW_PYTHON and the adapter.',
      }
    }
  }
  function start() {
    if (process.env.SW_DISABLE_RUNS === 'true') return [403, { error: 'Local runs disabled.' }]
    if (owned) return [409, { error: 'A model run is already active.', code: 'ALREADY_ACTIVE' }]
    while (starts.length && starts[0] < Date.now() - 60000) starts.shift()
    if (starts.length >= 6) return [429, { error: 'Wait one minute before retrying.' }]
    const { python, script, options, timeout: deadline, maxLog } = config()
    const job = {
      runId: randomUUID(),
      status: 'running',
      owner: process.pid,
      logs: 'Starting Python adapter...\n',
      startedAt: now(),
      finishedAt: null,
      error: null,
      stage: null,
    }
    if (!db.reserve(job))
      return [409, { error: 'A model run is already active.', code: 'ALREADY_ACTIVE' }]
    starts.push(Date.now())
    let done = false,
      reason,
      timer,
      child,
      pending = '',
      flushTimer
    const finish = async (exit) => {
      if (done) return
      done = true
      clearTimeout(timer)
      clearTimeout(flushTimer)
      if (!reason && exit === 0) {
        try {
          await db.result(job)
        } catch (e) {
          reason = e.code === 'ENOENT' ? 'OUTPUT_MISSING' : 'ARCHIVE_INVALID'
        }
      } else reason ||= 'RUN_FAILED'
      job.status = reason === 'RUN_CANCELLED' ? 'cancelled' : reason ? 'failed' : 'complete'
      job.error = errors[reason] || null
      job.code = reason || null
      job.finishedAt = now()
      try {
        db.save(job)
      } catch {
        job.status = 'failed'
        job.error = errors.STORAGE_ERROR
      } finally {
        owned = null
        try {
          db.release(job.runId)
        } catch {
          console.error('Run lease release failed. Check runs directory permissions.')
        }
      }
    }
    const stop = (code) => {
      if (done || reason || !child || child.exitCode != null) return false
      reason = code
      if (code === 'RUN_CANCELLED') job.status = 'cancel_requested'
      // A Windows venv launcher may proxy Python. Signal the adapter itself via
      // its private pipe, then fall back to the owned process handle.
      if (child.stdin?.writable) {
        child.stdin.end('stop\n')
        setTimeout(()=>{if(!done && child.exitCode==null)child.kill('SIGKILL')},3000).unref()
      } else if (!child.kill('SIGKILL')) {
        reason = null
        job.status = 'running'
        return false
      }
      db.save(job)
      return true
    }
    const persist = () => {
      flushTimer = null
      try {
        db.save(job)
      } catch {
        try {
          stop('STORAGE_ERROR')
        } catch {
          /* close handles terminal state */
        }
      }
    }
    // Only documented progress lines may reach the UI. Drop tracebacks and free-form input text.
    function log(chunk) {
      const lines = (pending + chunk.toString()).split(/\r?\n/)
      pending = lines.pop().slice(-256)
      for (const line of lines) {
        if (/^ERROR: (INPUT_INVALID|DEPENDENCY_MISSING|RUN_FAILED)$/.test(line)) reason ||= line.slice(7)
        if (
          !/^(START: (Catalogue validation|Catalogue CLIP|Optional social input|Social CLIP|Chronological backtests|PCA and K-Means|Trend forecasting|Palette explanations|Input checks|Packaging)|CLIP \d+ \/ \d+|Results archive ready|No social archive supplied; running catalogue-only\.)$/.test(
            line,
          )
        )
          continue
        if (line.startsWith('START: ')) job.stage = line.slice(7)
        job.logs = (job.logs + line + '\n').slice(-maxLog)
        flushTimer ||= setTimeout(persist, 250)
      }
    }
    owned = { job, stop }
    try {
      child = launch(python, [script, db.directory(job.runId), '--managed'], options)
      child.stdin?.on('error',()=>{}) // The adapter may already have exited.
      owned.child = child
      job.child = child.pid
      child.once('error', (e) => {
        reason ||= e.code === 'ENOENT' ? 'PYTHON_NOT_FOUND' : 'RUN_FAILED'
        if (!child.pid) void finish(-1)
      })
      child.once('close', (exit) => void finish(exit))
      child.stdout.on('data', log)
      child.stderr.resume()
      timer = setTimeout(() => {
        try {
          stop('RUN_TIMEOUT')
        } catch {
          reason = 'STORAGE_ERROR'
        }
      }, timeout ?? deadline)
      persist()
    } catch {
      void finish(-1)
    }
    return [202, view(job)]
  }
  function cancel(id) {
    if (owned?.job.runId === id && owned.stop('RUN_CANCELLED')) return [202, view(owned.job)]
    return [409, { error: 'Only a running process owned by this server can be cancelled.' }]
  }
  return {
    db,
    start,
    view,
    cancel,
    preflight: () =>
      (probe ??= readiness().finally(() => {
        probe = null
      })),
  }
}
export const jobs = (globalThis.__swLocalJobs ??= service())
