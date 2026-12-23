'use client'
import { useState, useRef } from 'react'
import { Archive, Download, FolderUp, Menu, Play, Sparkles, X, Info, FileUp } from 'lucide-react'
import { useResults } from '../hooks/useResults'
import { useRuns } from '../hooks/useRuns'
import { overview } from '../lib/results/reports.mjs'
import { Overview } from '../components/Overview'
import { Palette } from '../components/Palette'
import { Trends } from '../components/Trends'
import { Audit } from '../components/Audit'
import { RunDialog } from '../components/RunDialog'

const titles = {
  Overview: 'Trend intelligence overview',
  Palettes: 'Predicted colour palettes',
  Trends: 'Historical style trends',
  'Model audit': 'Model & data audit',
}
const nav = Object.keys(titles)

function Welcome({ choose }) {
  return (
    <section className="welcome">
      <div className="loom" aria-hidden="true">
        <svg viewBox="0 0 460 370" preserveAspectRatio="xMidYMid slice">
          {Array.from({ length: 48 }, (_, i) => (
            <path
              key={i}
              d={
                'M -40 ' +
                (55 + i * 7) +
                ' C 175 ' +
                (-160 + i * 11) +
                ' 260 ' +
                (595 - i * 10) +
                ' 510 ' +
                (110 + i * 6)
              }
              stroke="currentColor"
              fill="none"
            />
          ))}
        </svg>
        <span>
          Style
          <br />
          <em>Weaver</em>
        </span>
      </div>
      <button className="drop" onClick={choose}>
        <FileUp size={34} strokeWidth={1.35} />
        <strong>Drop your results ZIP here</strong>
        <span>or browse files on this device</span>
        <small>
          One model run · up to 128 MiB
          <br />
          Your archive stays in this browser.
        </small>
      </button>
    </section>
  )
}
export default function Dashboard() {
  const [tab, setTab] = useState('Overview'),
    [menu, setMenu] = useState(false),
    [showRun, setShowRun] = useState(false)
  const upload = useRef()
  const results = useResults(() => go('Overview')),
    runs = useRuns(results)
  const { archive, progress, error, setError, load } = results
  const d = archive?.d || {},
    info = overview(d),
    m = info.manifest
  const base = d['predicted_palette.csv'] || d['predicted_palette.json'] || []
  const choose = () => upload.current.click()
  function go(x) {
    setTab(x)
    setMenu(false)
  }
  function download() {
    if (!archive) return
    const url = URL.createObjectURL(archive.zip),
      a = document.createElement('a')
    a.href = url
    a.download = archive.zip.name || 'Style_Weaver_Results.zip'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }

  const source =
    info.mode === 'hybrid'
      ? 'Reported hybrid · dated posts and catalogue references'
      : info.mode === 'catalogue'
        ? 'Historical catalogue proxy · no social timestamps'
        : 'Source unconfirmed · inspect the audit'
  return (
    <main
      className="canvas"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (!showRun) load(e.dataTransfer.files[0])
      }}
    >
      <div className="shell">
        <header className="navbar">
          <div className="brand">
            <span className="brandMark">
              <Sparkles size={23} strokeWidth={2.4} />
            </span>
            <span>
              Style<span className="brandWeight">Weaver</span>
            </span>
          </div>
          <nav className={menu ? 'navItems open' : 'navItems'} aria-label="Main navigation">
            {nav.map((x) => (
              <button
                key={x}
                aria-current={tab === x ? 'page' : undefined}
                className={tab === x ? 'nav active' : 'nav'}
                onClick={() => go(x)}
              >
                {x}
              </button>
            ))}
          </nav>
          <div className="utilities">
            <span className={'sourceDot ' + (archive ? 'loaded' : '')} />
            <span className="sourceText">{archive ? 'Results loaded' : 'Awaiting results'}</span>
            <button
              className="circle mobileMenu"
              aria-label="Menu"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <Menu size={19} />
            </button>
            <button className="circle" aria-label="Open model audit" onClick={() => go('Model audit')}>
              <Info size={19} />
            </button>
          </div>
        </header>

        <section className="pageHeader">
          <div>
            <h1>{titles[tab]}</h1>
            <p>{archive ? source : 'Explore a Colab export or run the model locally.'}</p>
          </div>
          <div className="actions">
            <input
              ref={upload}
              aria-label="Results ZIP"
              type="file"
              accept=".zip,application/zip"
              onChange={(e) => {
                load(e.target.files?.[0])
                e.target.value = ''
              }}
              hidden
            />
            <button className="secondary" onClick={choose}>
              <FolderUp size={17} />
              Load results
            </button>
            <button
              className="primary"
              onClick={() => {
                setShowRun(true)
                runs.refresh()
              }}
            >
              <Play size={16} /> Run model
            </button>
          </div>
        </section>
        {!showRun && progress && (
          <div className="progress" role="status">
            {progress}
          </div>
        )}
        {!showRun && runs.running && (
          <p role="status">Local pipeline running · {runs.job.stage || 'Starting'}</p>
        )}
        {error && !showRun && (
          <div role="alert" className="alert">
            <Info size={18} />
            {error}
            <button onClick={() => setError('')} className="dismiss" aria-label="Dismiss error">
              <X size={16} />
            </button>
          </div>
        )}
        {archive && (
          <div className="fileLine">
            <Archive size={16} />
            <span>{archive.zip.name}</span>
            <button onClick={download} className="textButton">
              <Download size={15} /> Export results
            </button>
          </div>
        )}

        {archive && (
          <>
            <section className="context">
              {m.synthetic_test_data && <strong className="synthetic">SYNTHETIC TEST DATA</strong>}
              <span>
                Run <b>{archive.runId || m.run_id || 'Imported ZIP'}</b>
              </span>
              <span>
                Data through <b>{info.cutoff ?? 'Unavailable'}</b>
              </span>
              <span>
                Forecast target{' '}
                <b>
                  {m.forecast_target ?? 'Unavailable'} {m.forecast_frequency}
                </b>
              </span>
              <span>{Object.keys(d).length} files read</span>
            </section>
            {!!archive.warnings.length && (
              <details className="warnings">
                <summary>{archive.warnings.length} import {archive.warnings.length===1?'warning':'warnings'}</summary>
                <ul>
                  {archive.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
        <div key={archive?.id} aria-busy={!!progress}>
          {!archive ? (
            <Welcome choose={choose} />
          ) : tab === 'Overview' ? (
            <Overview d={d} base={base} info={info} go={go} />
          ) : tab === 'Palettes' ? (
            <Palette d={d} base={base} photos={archive.photos} />
          ) : tab === 'Trends' ? (
            <Trends d={d} />
          ) : (
            <Audit d={d} photos={archive.photos} />
          )}
        </div>
        <footer>
          <span>
            <Sparkles size={14} /> Style Weaver · CLIP / PCA / K-Means
          </span>
          <span>Historical estimates · verify the cutoff before use</span>
        </footer>
      </div>
      {showRun && (
        <RunDialog runs={runs} results={results} close={() => setShowRun(false)} choose={choose} />
      )}
    </main>
  )
}
