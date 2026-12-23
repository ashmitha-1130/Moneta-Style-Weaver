import { useEffect, useRef, useState } from 'react'

const active = (job) => ['queued', 'running', 'cancel_requested'].includes(job.status)
async function api(path, signal, intent) {
  const response = await fetch('/api/model' + path, {
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(16000)]),
    ...(intent ? { method: 'POST', headers: { 'x-style-weaver': intent } } : {}),
  })
  const data = await response.json()
  if (!response.ok && !(response.status === 409 && intent === 'run'))
    throw Object.assign(Error(data.error || 'Model service unavailable.'), {status:response.status})
  return data
}

export function useRuns(results) {
  const [job, setJob] = useState({ status: 'idle' }),
    [history, setHistory] = useState({ runs: [] })
  const [readiness, setReady] = useState(null),
    [pending, setPending] = useState(false),
    [message, setMessage] = useState('')
  const control = useRef(),
    timer = useRef(),
    auto = useRef(null),
    historyRequest = useRef()
  useEffect(
    () => () => {
      control.current?.abort()
      historyRequest.current?.abort()
      clearTimeout(timer.current)
    },
    [],
  )
  async function list(page = 1) {
    historyRequest.current?.abort()
    const controller = (historyRequest.current = new AbortController())
    try {
      const data = await api('/runs?page=' + page, controller.signal)
      if (!controller.signal.aborted) setHistory({ ...data, page })
    } catch {
      if (!controller.signal.aborted) setMessage('History unavailable. Refresh to retry.')
    }
  }
  async function refresh(intent) {
    control.current?.abort()
    clearTimeout(timer.current)
    const controller = (control.current = new AbortController()),
      signal = controller.signal
    setPending(true)
    setMessage('')
    results.setError('')
    if (!intent) {
      setReady(null)
      list()
      api('/preflight', signal)
        .then((data) => {
          if (!signal.aborted) setReady(data)
        })
        .catch(() => {
          if (!signal.aborted) setReady({ error: 'Preflight failed. Refresh to retry.' })
        })
    }
    if (intent === 'run') auto.current = results.version.current
    if (intent === 'cancel') auto.current = null
    async function poll(path, action, attempt = 0) {
      try {
        const current = await api(path, signal, action)
        if (signal.aborted) return
        if (current.code === 'ALREADY_ACTIVE') return poll('')
        setPending(false)
        setJob(current)
        setMessage('')
        if (active(current)) {
          if (action) list()
          if (auto.current === null && !results.archive) auto.current = results.version.current
          timer.current = setTimeout(() => poll('/runs/' + current.runId), 1200)
        } else {
          if (action || path) list()
          if (current.status === 'complete' && auto.current === results.version.current)
            results.load(null, current.runId)
          auto.current = null
        }
      } catch (e) {
        if (signal.aborted) return
        setPending(false)
        if (action && e.status) {
          setMessage(e.message)
          auto.current=null
          return
        }
        if (attempt >= 4) {
          setMessage('Connection lost. Refresh to reconnect.')
          return
        }
        setMessage(e.message + ' Retrying status…')
        timer.current = setTimeout(
          () => poll(action ? '' : path, null, attempt + 1),
          1000 * 2 ** attempt,
        )
      }
    }
    return poll(intent === 'cancel' ? '/runs/' + job.runId + '/cancel' : '', intent)
  }
  return { job, history, readiness, pending, message, refresh, list, running: active(job) }
}
