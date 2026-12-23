import { useState } from 'react'
import { ceiling, periodIndex, periodKey } from '../lib/results/reports.mjs'
import { Empty, Table, fmt, pct } from './Shared'

function Chart({ rows, large }) {
  const [start, setStart] = useState(0),
    [end, setEnd] = useState(rows.length - 1)
  const [pick, setPick] = useState(0),
    [first, setFirst] = useState(''),
    [second, setSecond] = useState('')
  const period = periodKey(rows)
  const cols = Object.keys(rows[0] || {}).filter((k) => k !== period && rows.some((r) => r[k] != null))
  if (!cols.length) return <Empty message="No observed cluster shares supplied." />
  const selected = first || cols[0]
  const others = cols.filter((k) => k !== selected)
  const series = [selected, others.includes(second) ? second : others[0]].filter(Boolean)
  const visible = rows.slice(start, end + 1),
    idx = Math.max(start, Math.min(end, pick))
  const index = (r) => periodIndex(r[period]).index
  const span = index(rows[end]) - index(rows[start])
  const width = large ? 510 : 360,
    height = 220,
    left = 46,
    bottom = 186
  const max = ceiling(visible.flatMap((row) => series.map((k) => row[k])))
  const x = (r) =>
    span ? left + ((width - left - 34) * (index(r) - index(rows[start]))) / span : width / 2
  const y = (n) => bottom - (165 * n) / max
  function line(key) {
    return visible
      .map((r, i) => {
        if (r[key] == null) return ''
        const prev = visible[i - 1]
        return (prev?.[key] != null && index(r) - index(prev) === 1 ? 'L' : 'M') + x(r) + ',' + y(r[key])
      })
      .join(' ')
  }
  let last = -100
  const labels = visible.filter((r, i) => {
    if (i && i !== visible.length - 1 && (x(r) - last < 75 || x(rows[end]) - x(r) < 75)) return false
    last = x(r)
    return true
  })
  const options = (cols) =>
    cols.map((k) => (
      <option key={k} value={k}>
        Cluster {k}
      </option>
    ))
  const periods = (from, to) =>
    rows.slice(from, to + 1).map((r, i) => (
      <option key={i} value={i + from}>
        {r[period]}
      </option>
    ))
  return (
    <>
      <div className="chartControls">
        <label>
          <i className="series0" />
          <select aria-label="First cluster" value={selected} onChange={(e) => setFirst(e.target.value)}>
            {options(cols)}
          </select>
        </label>
        {!!others.length && (
          <label>
            <i className="series1" />
            <select
              aria-label="Second cluster"
              value={series[1]}
              onChange={(e) => setSecond(e.target.value)}
            >
              {options(others)}
            </select>
          </label>
        )}
      </div>
      {large && (
        <div className="filters">
          <label>
            From{' '}
            <select value={start} onChange={(e) => setStart(+e.target.value)}>
              {periods(0, end)}
            </select>
          </label>
          <label>
            Through{' '}
            <select value={end} onChange={(e) => setEnd(+e.target.value)}>
              {periods(start, rows.length - 1)}
            </select>
          </label>
        </div>
      )}
      <div className="chart">
        <svg
          viewBox={'0 0 ' + width + ' ' + height}
          role="img"
          aria-label="Historical style cluster share chart"
        >
          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
            <g key={t}>
              <line
                x1={left}
                x2={width - 34}
                y1={y(t * max)}
                y2={y(t * max)}
                stroke="#ddd9d4"
                strokeDasharray="4 5"
              />
              <text x={left - 6} y={y(t * max) + 4} textAnchor="end">
                {fmt(t * max)}%
              </text>
            </g>
          ))}
          <line x1={x(rows[idx])} x2={x(rows[idx])} y1={20} y2={bottom} stroke="#999" />
          {series.map((key, i) => (
            <g key={key} className={'series' + i}>
              <path
                d={line(key)}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeDasharray={i ? '7 4' : undefined}
              />
              {visible.map(
                (row, j) =>
                  row[key] != null &&
                  (visible.length < 60 ||
                    row === rows[idx] ||
                    visible[j - 1]?.[key] == null ||
                    index(row) - index(visible[j - 1]) > 1) && (
                    <circle
                      key={j}
                      cx={x(row)}
                      cy={y(row[key])}
                      r={row === rows[idx] ? 5 : 2.5}
                      fill="currentColor"
                    >
                      <title>
                        {row[period]} · Cluster {key} · {pct(row[key])}
                      </title>
                    </circle>
                  ),
              )}
            </g>
          ))}
          {labels.map((r) => (
            <text key={r[period]} x={x(r)} y={210} textAnchor="middle">
              {r[period]}
            </text>
          ))}
        </svg>
      </div>
      <label className="periodPicker">
        Period{' '}
        <select value={idx} onChange={(e) => setPick(+e.target.value)}>
          {periods(start, end)}
        </select>
      </label>
      <div className="trendNumbers">
        {series.map((k, i) => (
          <div key={k} className={'series' + i}>
            <span>
              Cluster {k} · {i ? 'dashed' : 'solid'}
            </span>
            <strong>{pct(rows[idx][k])}</strong>
          </div>
        ))}
      </div>
      <details>
        <summary>Observed shares (%) · table</summary>
        <Table key={start + '-' + end} rows={visible} period={period} label="Observed shares" />
      </details>
    </>
  )
}
export function Momentum({ d, large = false }) {
  const [mode, setMode] = useState(d['monthly_trends.csv']?.length ? 'monthly' : 'historical')
  return (
    <article className={'card ' + (large ? 'wideCard' : 'analyticCard')}>
      <div className="cardHead">
        <h2>{large ? 'Observed cluster shares' : 'Style momentum'}</h2>
        {!!d['monthly_trends.csv']?.length && !!d['historical_trends.csv']?.length && (
          <select
            aria-label="Trend granularity"
            className="pill"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            <option value="historical">Historical</option>
            <option value="monthly">Monthly</option>
          </select>
        )}
      </div>
      <Chart key={mode} rows={d[mode + '_trends.csv'] || []} large={large} />
    </article>
  )
}
export function Trends({ d }) {
  return (
    <>
      <Momentum d={d} large />
      <article className="card wideCard">
        <h2>Cluster forecasts</h2>
        <p>
          Current and predicted shares are percentages. Predicted change is measured in percentage points
          (pp). Historical growth is relative to the earlier share and is unavailable when that share is
          zero.
        </p>
        <Table rows={d['cluster_forecast.csv']} label="Cluster forecasts" />
      </article>
      {[
        ['Monthly change (pp)', 'monthly_growth_pp'],
        ['Seasonal forecasts', 'seasonal_forecasts'],
        ['Seasonal trends', 'seasonal_trends'],
      ].map(([title, name]) => {
        const rows = d[name + '.csv']
        return rows?.length ? (
          <article className="card wideCard" key={name}>
            <h2>{title}</h2>
            <Table
              rows={rows}
              label={title}
              period={name === 'monthly_growth_pp' ? periodKey(rows) : undefined}
            />
          </article>
        ) : null
      })}
    </>
  )
}
