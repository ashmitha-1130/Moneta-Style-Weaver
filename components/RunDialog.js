import { useEffect, useRef } from 'react'
import { Play, X, Upload } from 'lucide-react'
import { Tag } from './Shared'

function Readiness({ data }) {
  if (!data) return <p role="status">Checking Python, dependencies and inputs…</p>
  if (data.disabled) return <p>Import-only mode. The host has disabled local runs.</p>
  return (
    <section className="ready">
      <strong>{data.ready ? 'Ready to run' : 'Setup required'}</strong>
      {data.synthetic && <p>SYNTHETIC TEST DATA</p>}
      <p>
        {data.error ||
          ['Python ' + data.python, data.catalogue, data.social, 'Target ' + data.target]
            .filter(Boolean)
            .join(' · ')}
      </p>
      {!data.output && <p>Check write access to the runs directory.</p>}
      {!!data.missing?.length && <p>Missing dependencies — {data.missing.join(', ')}</p>}
      <p>
        Time limit {data.timeoutSeconds ?? '—'} seconds. Fresh inference may download weights and require
        substantial RAM. A fresh catalogue also needs Kaggle access.
      </p>
    </section>
  )
}
export function RunDialog({ runs, results, close, choose }) {
  const modal = useRef()
  const { job, history, readiness, message, refresh, pending, running, list } = runs
  const { archive, load, progress, error } = results
  useEffect(() => {
    const el = modal.current
    const opener = document.activeElement
    el.showModal()
    return () => {
      el.close()
      opener?.focus()
    }
  }, [])
  function trap(event) {
    if (event.key !== 'Tab') return
    const buttons = modal.current.querySelectorAll('button:not(:disabled),a[href]')
    const first = buttons[0],
      last = buttons[buttons.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    }
    if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }
  return (
    <dialog
      className="dialog"
      ref={modal}
      aria-labelledby="runTitle"
      onKeyDown={trap}
      onCancel={close}
      onClick={(e) => {
        const { left, right, top, bottom } = modal.current.getBoundingClientRect()
        if (
          e.target === modal.current &&
          (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom)
        )
          close()
      }}
    >
      <div className="cardHead">
        <h2 id="runTitle">Generate model output</h2>
        <button className="circle" onClick={close} aria-label="Close model dialog">
          <X size={20} />
        </button>
      </div>
      <p>
        Runs on this host, separately from Colab. Supply an authorized catalogue at{' '}
        <code>inputs/Style_Weaver_Final.zip</code> or configure SW_CATALOGUE_ZIP.
      </p>
      <Readiness data={readiness} />
      {(error || message) && (
        <div role="alert" className="alert">
          {error || message}
        </div>
      )}
      <div className="runStatus" role="status">
        <Tag value={job.status} />
        <span>
          {progress ||
            (archive?.runId && archive.runId === job.runId
              ? 'Output loaded into dashboard.'
              : job.error || job.stage)}
        </span>
      </div>
      {job.runId && (
        <small>
          {job.runId}
          <br />
          {job.startedAt} — {job.finishedAt || 'in progress'}
        </small>
      )}
      {job.logs && <pre className="terminal">{job.logs}</pre>}
      <div className="actions">
        <button className="pill" disabled={pending} onClick={() => refresh()}>
          Refresh
        </button>
        {history.latest && archive?.runId !== history.latest && (
          <button className="secondary" disabled={!!progress} onClick={() => load(null, history.latest)}>
            Load latest output
          </button>
        )}
        <button
          className="secondary"
          onClick={() => {
            close()
            choose()
          }}
        >
          <Upload size={17} /> Load Colab results
        </button>
        {job.canCancel && (
          <button
            className="secondary"
            disabled={pending}
            onClick={() => {
              if (window.confirm('Stop this Python run? Incomplete output cannot be loaded.'))
                refresh('cancel')
            }}
          >
            Cancel run
          </button>
        )}
        <button
          className="primary"
          disabled={!!progress || pending || running || !readiness?.ready}
          onClick={() => refresh('run')}
        >
          <Play size={17} />
          {running ? 'Running…' : 'Start Python pipeline'}
        </button>
      </div>
      <h3>Local history</h3>
      {!history.runs.length && <p>No managed runs found.</p>}
      {history.runs.map((run) => (
        <div key={run.runId} className="history">
          <div>
            <Tag value={run.status} /> {run.synthetic ? 'SYNTHETIC TEST DATA' : run.mode} {run.startedAt}
          </div>
          <small>
            {run.runId} {run.error || run.stage}
          </small>
          {run.hasResults && (
            <div className="filters">
              <button disabled={!!progress} className="pill" onClick={() => load(null, run.runId)}>
                Load this run
              </button>
              <a href={'/api/model/runs/' + run.runId + '/download'} download>
                Download ZIP
              </a>
              {archive?.runId === run.runId && <strong>Loaded</strong>}
            </div>
          )}
        </div>
      ))}
      {history.total > 10 && (
        <div className="filters">
          <button className="pill" disabled={history.page === 1} onClick={() => list(history.page - 1)}>
            Newer
          </button>
          <button
            className="pill"
            disabled={history.page * 10 >= history.total}
            onClick={() => list(history.page + 1)}
          >
            Older
          </button>
        </div>
      )}
    </dialog>
  )
}
