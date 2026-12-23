import { ArrowUpRight, Shirt, Layers3, Clock3 } from 'lucide-react'
import { Empty, Metric, fmt, pct } from './Shared'
import { PalettePanel } from './Palette'
import { Momentum } from './Trends'

function Distribution({ rows }) {
  if (!rows?.length) return <Empty message="No constraint evidence supplied." />
  const counts = new Map()
  for (const { status } of rows) counts.set(status, (counts.get(status) || 0) + 1)
  const colors = ['#285e55', '#b7673a', '#775486', '#496986', '#ae3154', '#76704d']
  let offset = 0
  const segments = [...counts].map(([label, n], i) => {
    const start = offset
    offset += (n / rows.length) * 100
    return { label, n, start, color: colors[i % colors.length], end: offset }
  })
  return (
    <>
      <div
        className="donut"
        role="img"
        aria-label="Constraint status distribution"
        style={{
          background:
            'conic-gradient(' +
            segments.map((s) => s.color + ' ' + s.start + '% ' + s.end + '%').join(',') +
            ')',
        }}
      >
        <div className="donutLabel">
          <strong>{rows.length}</strong>
          <span>checks reported</span>
        </div>
      </div>
      <div className="legendRows">
        {segments.map((s) => (
          <div key={s.label} className="legendLabel">
            <span>
              <i style={{ background: s.color }} />
              {s.label}
            </span>
            <b>
              {s.n} / {rows.length}
            </b>
          </div>
        ))}
      </div>
    </>
  )
}
export function Overview({ d, info, base, go }) {
  const { count, clusters, runtime, cached, match, baseline, delta, silhouette } = info
  return (
    <>
      <div className="grid metrics">
        <Metric
          icon={Shirt}
          color="green"
          label="Images analysed"
          value={fmt(count, 0)}
          note="Analysis records"
          onClick={() => go('Model audit')}
        />
        <Metric
          icon={Layers3}
          color="blue"
          label="Style clusters"
          value={fmt(clusters, 0)}
          note="K-Means · silhouette selection"
          onClick={() => go('Trends')}
        />
        <Metric
          icon={Clock3}
          color="pink"
          label="Pipeline runtime"
          value={runtime == null ? '—' : fmt(runtime, 2) + ' min'}
          note={cached ? 'Catalogue cache used' : 'Reported runtime'}
          onClick={() => go('Model audit')}
        />
      </div>
      <div className="grid analytics">
        <article className="card analyticCard">
          <div className="cardHead">
            <h2>Forecast palette</h2>
            <button className="pill" onClick={() => go('Palettes')}>
              View all <ArrowUpRight size={14} />
            </button>
          </div>
          <div className="heroMetric">
            {base.length}
            <small> {base.length===1?'colour':'colours'}</small>
          </div>
          <p className="muted">Estimated shares · stability in Palettes</p>
          <PalettePanel rows={base.slice(0, 6)} compact />
        </article>
        <article className="card analyticCard">
          <div className="cardHead">
            <h2>Constraint status</h2>
            <button className="pill" onClick={() => go('Model audit')}>
              Audit <ArrowUpRight size={14} />
            </button>
          </div>
          <Distribution rows={d['constraint_audit.csv']} />
        </article>
        <Momentum d={d} />
      </div>
      <div className="sectionHead">
        <h2>Model performance</h2>
        <button className="textButton" onClick={() => go('Model audit')}>
          Inspect evaluation <ArrowUpRight size={15} />
        </button>
      </div>
      <div className="grid performance">
        {[
          ['Palette match', pct(match), 'Top-colour overlap on historical holdouts'],
          [
            'Baseline match',
            pct(baseline),
            delta == null
              ? 'Previous-period comparison'
              : 'Model difference ' + (delta > 0 ? '+' : '') + fmt(delta) + ' pp',
          ],
          ['Silhouette score', fmt(silhouette, 4), 'Cluster cohesion and separation'],
        ].map(([a, b, c]) => (
          <article className="card smallMetric" key={a}>
            <span>{a}</span>
            <strong>{b}</strong>
            <small>{c}</small>
          </article>
        ))}
      </div>
    </>
  )
}
