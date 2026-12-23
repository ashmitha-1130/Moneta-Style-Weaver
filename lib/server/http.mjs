import { jobs } from './jobs.mjs'
import { validId } from './store.mjs'

function allowed(req) {
  const url = new URL(req.url)
  const host = req.headers.get('host') || url.host
  const origin = req.headers.get('origin')
  if (!/^(127\.0\.0\.1|localhost|\[::1\])(:[1-9]\d{0,4})?$/.test(host)) return false
  const local = url.protocol + '//' + host
  if (!URL.canParse(local) || !['http:', 'https:'].includes(url.protocol)) return false
  const configured = process.env.SW_LOCAL_ORIGINS?.split(',').map((x) => x.trim())
  if (configured?.[0] && !configured.includes(local)) return false
  if (origin !== null && origin !== local) return false
  const site = req.headers.get('sec-fetch-site')
  return !site || ['same-origin', 'none'].includes(site)
}
const json = (status, body) =>
  Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  })
export async function handle(req, segments = [], svc = jobs) {
  const missing = () => json(404, { code: 'RUN_NOT_FOUND', error: 'Run or archive unavailable.' })
  if (!allowed(req))
    return json(403, { code: 'INVALID_ORIGIN', error: 'Use the local dashboard origin.' })
  const [resource, id, action] = segments
  const params = new URL(req.url).searchParams
  try {
    if (req.method === 'POST') {
      const intent = action === 'cancel' ? 'cancel' : 'run'
      if (req.headers.get('x-style-weaver') !== intent)
        return json(403, { error: 'Missing ' + intent + ' intent.' })
      // Next may wrap a zero-byte POST in a ReadableStream.
      if (params.size || Number(req.headers.get('content-length')) > 0 ||
          (req.body && !(await req.body.getReader().read()).done))
        return json(400, { error: 'Send an empty request.' })
      if (!segments.length) return json(...svc.start())
      if (segments.length === 3 && resource === 'runs' && validId(id) && action === 'cancel')
        return json(...svc.cancel(id))
      return missing()
    }
    if (segments.length === 1 && resource === 'preflight') return json(200, await svc.preflight())
    if (resource && resource !== 'runs') return missing()
    if (segments.length > 3 || (action && action !== 'download') || (id && !validId(id)))
      return missing()
    const all = id ? null : svc.db.list()
    if (resource && !id) {
      const page = Number(params.get('page') ?? 1)
      if (!Number.isSafeInteger(page) || page < 1) return json(400, { error: 'Invalid page.' })
      return json(200, {
        runs: all.slice((page - 1) * 10, page * 10).map((job) => svc.view(job, true)),
        total: all.length,
        latest: all.find((job) => job.status === 'complete')?.runId ?? null,
      })
    }
    const download = action === 'download' || (!resource && params.get('download') === '1')
    const job = id ? svc.db.get(id) : download ? all.find((item) => item.status === 'complete') : all[0]
    if (download) {
      if (job?.status !== 'complete') return missing()
      try {
        return await svc.db.result(job, true)
      } catch {
        return missing()
      }
    }
    if (id && !job) return missing()
    return json(200, svc.view(job))
  } catch {
    return json(500, {
      code: 'STORAGE_ERROR',
      error: 'Local service unavailable. Check run folder permissions and disk space.',
    })
  }
}
