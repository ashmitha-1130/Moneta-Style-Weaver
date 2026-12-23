import { useState, useMemo } from 'react'
import { ArrowUpRight, Layers3 } from 'lucide-react'
const number = (v) =>
  v !== null && v !== undefined && String(v).trim() !== '' && Number.isFinite(Number(v))
    ? Number(v)
    : null
export const fmt = (v, d = 1) =>
  number(v) === null ? '—' : Number(v).toLocaleString(undefined, { maximumFractionDigits: d })
export const pct = (v) => (number(v) === null ? '—' : fmt(v) + '%')

const statusClass = (v) =>
  ['PASS', 'RISING', 'COMPLETED'].includes(String(v).toUpperCase())
    ? 'good'
    : ['FAIL', 'FAILED', 'FALLING'].includes(String(v).toUpperCase())
      ? 'bad'
      : String(v).toUpperCase() === 'PARTIAL'
        ? 'partial'
        : 'neutral'
export function Tag({ value }) {
  return <span className={'tag ' + statusClass(value)}>{value || 'Unavailable'}</span>
}
export function Metric({ icon: Icon, color, label, value, note, onClick }) {
  return (
    <article className="card metric">
      <div className="metricTop">
        <span className={'metricIcon ' + color}>
          <Icon size={22} />
        </span>
        <span className="metricLabel">{label}</span>
        <button aria-label={'View ' + label} className="circle" onClick={onClick}>
          <ArrowUpRight size={19} />
        </button>
      </div>
      <div className="metricValue">{value}</div>
      <div className="metricBottom">
        <span>{note}</span>
      </div>
    </article>
  )
}
export function Empty({ message = 'Import your model results to see this analysis.' }) {
  return (
    <div className="empty">
      <Layers3 size={26} />
      <p>{message}</p>
    </div>
  )
}

export function Table({ rows = [], label = 'Report', period }) {
  const [query, setQuery] = useState(''),
    [sort, setSort] = useState({}),
    [page, setPage] = useState(0)
  const keys = Object.keys(rows[0] || {})
  if (period != null) {
    keys.splice(keys.indexOf(period), 1)
    keys.unshift(period)
  }
  const filtered = useMemo(() => {
    const data = rows.filter(
      (row) =>
        !query ||
        Object.values(row).some((v) =>
          String(v ?? '')
            .toLowerCase()
            .includes(query.toLowerCase()),
        ),
    )
    if (sort.key != null) {
      const collator = new Intl.Collator(undefined, { numeric: true })
      data.sort((a, b) => {
        const x = a[sort.key],
          y = b[sort.key]
        return (
          sort.dir *
          (typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(x ?? '', y ?? ''))
        )
      })
    }
    return data
  }, [rows, query, sort])
  if (!rows.length) return <Empty message="Report unavailable or empty. Check import warnings." />
  const start = page * 20
  return (
    <>
      <div className="filters">
        <input
          type="search"
          aria-label={'Search ' + label}
          placeholder="Search rows"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setPage(0)
          }}
        />
        <span>
          {filtered.length} of {rows.length} rows
        </span>
        {filtered.length > 20 && (
          <>
            <button className="pill" disabled={!page} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            Page {page + 1}
            <button
              className="pill"
              disabled={start + 20 >= filtered.length}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </>
        )}
      </div>
      <div className="tableWrap" tabIndex={0} role="region" aria-label={label}>
        <table aria-label={label}>
          <thead>
            <tr>
              {keys.map((k) => (
                <th
                  scope="col"
                  key={k}
                  aria-sort={k === sort.key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}
                >
                  <button
                    onClick={() => {
                      setSort({ key: k, dir: k === sort.key ? -sort.dir : 1 })
                      setPage(0)
                    }}
                  >
                    {k.replaceAll('_', ' ') || (label === 'Clustering selection' ? 'K' : 'Period')}{' '}
                    {k === sort.key ? (sort.dir === 1 ? '↑' : '↓') : '↕'}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(start, start + 20).map((r, i) => (
              <tr key={i}>
                {keys.map((k) => (
                  <td key={k}>{k === 'status' ? <Tag value={r[k]} /> : (r[k] ?? '—')}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
