import { useState } from 'react'
import { Shirt, Copy } from 'lucide-react'
import { Empty, Tag, pct, fmt } from './Shared'
import { photoRows } from '../app/results.mjs'

export function PalettePanel({ rows, compact = false }) {
  const [notice, setNotice] = useState('')
  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value)
      setNotice('Copied ' + value)
    } catch {
      setNotice('Select and copy this value manually — ' + value)
    }
  }
  if (!rows.length) return <Empty message="No matching colours." />
  return (
    <>
      <div className={compact ? 'paletteMini' : 'paletteFull'}>
        {rows.map((r, i) => (
          <div className="paletteItem" key={i}>
            <div
              className={r.hex_code ? 'swatch' : 'swatch unmapped'}
              style={{ backgroundColor: r.hex_code }}
            />
            <div className="paletteMeta">
              <b>{r.colour}</b>
              <span>{r.hex_code || 'Unmapped'}</span>
            </div>
            <div className="smallRow">
              <span>Forecast share</span>
              <b>{pct(r.predicted_colour_share_pct)}</b>
            </div>
            {!compact && (
              <>
                <div className="smallRow">
                  <span>Selection stability</span>
                  <b>{pct(r.confidence_pct)}</b>
                </div>
                {r.confidence_pct != null && (
                  <div className="track">
                    <span
                      style={{ width: r.confidence_pct + '%', background: r.hex_code || 'var(--ink)' }}
                    />
                  </div>
                )}
                <p>
                  <Tag value={r.trend_status} /> Cluster {r.cluster ?? '—'} ·{' '}
                  {r.dominant_style || 'Style unavailable'}
                </p>
                <p className="explanation">{r.explanation || 'No explanation exported.'}</p>
                <button className="textButton" onClick={() => copy(r.hex_code || r.colour)}>
                  <Copy size={14} /> Copy {r.hex_code ? 'HEX' : 'name'}
                </button>
              </>
            )}
          </div>
        ))}
      </div>
      {notice && <p role="status">{notice}</p>}
    </>
  )
}
function Example({ row, url }) {
  const [broken, setBroken] = useState(false)
  const label = row.product_name || row.articleType || 'Catalogue example'
  return (
    <figure>
      {url && !broken ? (
        <img src={url} loading="lazy" alt={label} onError={() => setBroken(true)} />
      ) : (
        <div className="photoEmpty" aria-label="Image unavailable" role="img">
          <Shirt size={25} />
        </div>
      )}
      <figcaption>
        {label}
        {row.similarity != null && <div>Similarity {fmt(row.similarity, 3)}</div>}
      </figcaption>
    </figure>
  )
}
export function Palette({ d, photos, base }) {
  const [season, setSeason] = useState(''),
    [search, setSearch] = useState(''),
    [order, setOrder] = useState('Report')
  const [cluster, setCluster] = useState(''),
    [styles, setStyles] = useState(''),
    [limit, setLimit] = useState(12)
  const seasonal = d['seasonal_palettes.csv'] || [],
    seasons = [...new Set(seasonal.map((x) => x.season))]
  const source = season ? seasonal.filter((x) => x.season === season) : base
  const rows = source.filter((r) =>
    [r.colour, r.hex_code, r.dominant_style].join(' ').toLowerCase().includes(search.toLowerCase()),
  )
  if (order === 'Share')
    rows.sort((a, b) => (b.predicted_colour_share_pct ?? -1) - (a.predicted_colour_share_pct ?? -1))
  if (order === 'Name') rows.sort((a, b) => a.colour.localeCompare(b.colour))
  const summary = d['cluster_summary.csv'] || [],
    matches = d['catalogue_matches.csv'] || [],
    products = d['cleaned_styles.csv'] || []
  const filtered = summary.filter(
    (c) =>
      (!cluster || cluster === c.cluster) &&
      [c.dominant_style, c.dominant_colour].join(' ').toLowerCase().includes(styles.toLowerCase()),
  )
  return (
    <>
      <article className="card wideCard">
        <div className="cardHead">
          <h2>Model predictions</h2>
          <span>
            {rows.length} of {source.length} colours
          </span>
        </div>
        <div className="filters">
          {seasons.length > 0 && (
            <label>
              Season{' '}
              <select value={season} onChange={(e) => setSeason(e.target.value)}>
                <option value="">Overall forecast</option>
                {seasons.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          )}
          <input
            type="search"
            aria-label="Find colour"
            placeholder="Colour, HEX or style"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <label>
            Sort{' '}
            <select value={order} onChange={(e) => setOrder(e.target.value)}>
              <option>Report</option>
              <option>Name</option>
              <option>Share</option>
            </select>
          </label>
        </div>
        <PalettePanel rows={rows.slice(0, limit)} />
        {rows.length > limit && (
          <button className="pill" onClick={() => setLimit(limit + 12)}>
            More colours
          </button>
        )}
        <p className="footnote">
          Shares are model estimates. Selection stability measures conditional bootstrap frequency. It
          cannot tell you the probability of a future trend.
        </p>
      </article>
      <div className="sectionHead">
        <h2>Style recommendations</h2>
        <span>
          {filtered.length} of {summary.length} clusters
        </span>
      </div>
      <div className="filters">
        <input
          type="search"
          aria-label="Find style"
          placeholder="Style or dominant colour"
          value={styles}
          onChange={(e) => setStyles(e.target.value)}
        />
        <select aria-label="Filter cluster" value={cluster} onChange={(e) => setCluster(e.target.value)}>
          <option value="">All clusters</option>
          {summary.map((c) => (
            <option key={c.cluster} value={c.cluster}>
              Cluster {c.cluster}
            </option>
          ))}
        </select>
      </div>
      {!filtered.length ? (
        <Empty message={summary.length ? 'No matching clusters.' : 'No cluster summary imported.'} />
      ) : (
        <div className="grid clusters">
          {filtered.map((c) => {
            const f = d['cluster_forecast.csv']?.find((r) => r.cluster === c.cluster) || {}
            const examples = photoRows(matches, products, c.cluster)
            return (
              <article className="card clusterCard" key={c.cluster}>
                <div className="cardHead">
                  <h3>
                    {c.dominant_colour} · {c.dominant_style || 'Style unavailable'}
                  </h3>
                  <Tag value={f.status} />
                </div>
                <div className="photoStrip">
                  {examples.map((row, i) => (
                    <Example key={i} row={row} url={photos[row.image_path]} />
                  ))}
                </div>
                <small>
                  {!examples.length
                    ? 'No examples supplied'
                    : matches.includes(examples[0])
                      ? 'Catalogue matches'
                      : 'Cleaned analysis examples'}
                </small>
                <p>
                  Cluster {c.cluster} · {c.product_count ?? '—'} products
                </p>
                <p>
                  Forecast share <b>{pct(f.predicted_share)}</b>
                </p>
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}
