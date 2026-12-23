// Values in each list are the minimum required columns for that report.
const schema = {
  predicted_palette: ['colour'],
  seasonal_palettes: ['season', 'colour'],
  cluster_summary: ['cluster'],
  cluster_forecast: ['cluster', 'predicted_share'],
  evaluation_report: [],
  backtest_folds: ['test_period'],
  cluster_selection: ['silhouette'],
  compute_report: [],
  final_benchmark_report: [],
  data_quality_report: ['Metric', 'Value'],
  constraint_audit: ['constraint', 'status', 'evidence'],
  pipeline_execution_report: ['stage', 'status'],
  catalogue_matches: ['cluster', 'image_path'],
  cleaned_styles: ['cluster', 'image_path'],
  seasonal_forecasts: ['season'],
  seasonal_trends: ['season'],
  trend_summary: [],
  cluster_text_analysis: [],
  catalogue_images_rejections: ['reason'],
  social_images_rejections: ['reason'],
  historical_trends: [],
  monthly_trends: [],
  monthly_growth_pp: [],
}
export const reports = [
  'predicted_palette.csv',
  'predicted_palette.json',
  ...Object.keys(schema)
    .slice(1)
    .map((k) => k + '.csv'),
  'manifest.json',
  'data_sources.txt',
]
const ranges = {
  '0,100':
    'predicted_colour_share_pct confidence_pct current_share predicted_share palette_accuracy baseline_accuracy',
  '-1,1': 'silhouette silhouette_score similarity image_text_cosine',
  '-100,100': 'predicted_change_pp',
  '0,1e12': 'runtime_minutes seconds',
  '0,9007199254740991':
    'analysis_count processed_images catalogue_count product_count folds selected_k optimal_clusters',
  '-1e15,1e15': 'historical_growth_pct',
}
const numeric = new Map(
  Object.entries(ranges).flatMap(([range, keys]) =>
    keys.split(' ').map((k) => [k, range.split(',').map(Number)]),
  ),
)
numeric.set('Runtime Minutes', [0, 1e12])
function requireValid(ok) {
  if (!ok) throw Error('Invalid report value')
}
export function parseCSV(text) {
  text = text.replace(/^\uFEFF/, '')
  const rows = []
  let header,
    row = [],
    field = '',
    quoted = false,
    closed = false,
    cells = 0
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '\n'
    if (quoted) {
      if (c !== '"') field += c
      else if (text[i + 1] === '"') {
        field += '"'
        i++
      } else {
        quoted = false
        closed = true
      }
    } else if (c === ',' || c === '\r' || c === '\n') {
      requireValid(++cells <= 500000 && row.length < 128 && field.length <= 65536)
      row.push(field)
      field = ''
      closed = false
      if (c === ',') continue
      if (c === '\r' && text[i + 1] === '\n') i++
      if (row.length > 1 || row[0] !== '') {
        if (!header) {
          header = row.map((s) => s.trim())
          requireValid(
            header.every((s, j) => (s || j === 0) && s.length < 256) &&
              new Set(header.map((s) => s.toLowerCase())).size === header.length,
          )
        } else {
          requireValid(header.length === row.length && rows.length < 50000)
          rows.push(Object.fromEntries(header.map((k, j) => [k, row[j]])))
        }
      }
      row = []
    } else if (c === '"') {
      requireValid(!closed && !field)
      quoted = true
    } else {
      requireValid(!closed)
      field += c
    }
  }
  requireValid(!quoted && header)
  return { rows, header }
}
function asNumber(value, [min, max]) {
  if (value == null || String(value).trim() === '') return null
  requireValid(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(String(value).trim()))
  const n = Number(value)
  requireValid(
    Number.isFinite(n) &&
      n >= min &&
      n <= max &&
      (max !== Number.MAX_SAFE_INTEGER || Number.isSafeInteger(n)),
  )
  return n
}
export function periodIndex(s) {
  const match = /^(\d{4})(?:-?Q([1-4])|-(0[1-9]|1[012]))?$/i.exec(s)
  if (!match) return null
  const [, year, q, m] = match,
    step = q ? 4 : m ? 12 : 1
  return { step, index: Number(year) * step + Number(q || m || 1) - 1 }
}
function series(rows, header, name) {
  requireValid(header.length > 1 && rows.length <= 2400)
  const [period, ...keys] = header
  // Integer keys sort ahead of text keys in JS objects. Keep the index unambiguous.
  requireValid(!/^\d+$/.test(period))
  const seen = new Set()
  let step
  for (const row of rows) {
    const data = periodIndex(row[period])
    requireValid(data && (!step || step === data.step) && !seen.has(data.index))
    step = data.step
    seen.add(data.index)
    if (name.startsWith('monthly')) requireValid(step === 12)
    for (const k of keys) row[k] = asNumber(row[k], [name.endsWith('_pp') ? -100 : 0, 100])
  }
  rows.sort((a, b) => periodIndex(a[period]).index - periodIndex(b[period]).index)
  return rows
}
function validateMetadata(value, depth = 0) {
  requireValid(depth <= 12)
  if (typeof value === 'number') requireValid(Number.isFinite(value))
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) validateMetadata(item, depth + 1)
  }
}
export function parseReport(file, text, warnings) {
  if (file === 'data_sources.txt') return text
  if (file === 'manifest.json') {
    requireValid(text.length <= 262144)
    const m = JSON.parse(text)
    requireValid(m && typeof m === 'object' && !Array.isArray(m))
    validateMetadata(m)
    for (const k of [
      'run_id',
      'mode',
      'data_as_of',
      'forecast_target',
      'forecast_frequency',
      'pipeline_version_or_hash',
      'generated_at_utc',
      'adapter_version',
    ]) {
      if (m[k] != null)
        requireValid(['string', 'number'].includes(typeof m[k]) && String(m[k]).length < 256)
    }
    if (m.synthetic_test_data != null) requireValid(typeof m.synthetic_test_data === 'boolean')
    if (m.warnings != null)
      requireValid(Array.isArray(m.warnings) && m.warnings.length <= 100 &&
        m.warnings.every((v) => typeof v === 'string' && v.length <= 2048))
    return m
  }
  const name = file.split('.')[0]
  const { rows, header } = file.endsWith('.json') ? { rows: JSON.parse(text) } : parseCSV(text)
  requireValid(Array.isArray(rows))
  if (['monthly_growth_pp', 'historical_trends', 'monthly_trends'].includes(name))
    return series(rows, header, name)
  const palette = name.includes('palette')
  if (palette) requireValid(rows.length > 0 && rows.length <= 1000)
  if (name === 'cluster_summary') requireValid(rows.length <= 500)
  if (header) requireValid(schema[name].every((k) => header.includes(k)))
  if (name === 'evaluation_report')
    requireValid(header.some((k) => ['palette_accuracy','baseline_accuracy','selected_k','optimal_clusters','silhouette_score','folds'].includes(k)))
  if (name === 'compute_report')
    requireValid(header.some((k) => ['analysis_count','processed_images','runtime_minutes','mode','catalogue_count','cached_catalogue'].includes(k)))
  const clusters = new Set()
  for (const row of rows) {
    requireValid(row && typeof row === 'object' && !Array.isArray(row))
    requireValid(schema[name].every((k) => row[k] != null && String(row[k]).trim()))
    for (const [key, value] of Object.entries(row)) {
      requireValid(value === null || ['string', 'number', 'boolean'].includes(typeof value))
      if (numeric.has(key)) row[key] = asNumber(value, numeric.get(key))
      else if (typeof value === 'string' && !value.trim()) row[key] = null
      else if (typeof value === 'number') requireValid(Number.isFinite(value))
    }
    if (palette) {
      requireValid(typeof row.colour === 'string' && row.colour.trim() && row.colour.length <= 256)
      for (const k of ['dominant_style', 'explanation', 'trend_status', 'hex_code'])
        requireValid(row[k] == null || typeof row[k] === 'string')
      if (row.hex_code && !/^#[a-f0-9]{6}$/i.test(row.hex_code)) {
        if (row.hex_code !== 'Unmapped')
          warnings.add(file + ' contains an invalid HEX code. Swatch omitted.')
        row.hex_code = null
      }
    }
    if (['cluster_summary', 'cluster_forecast'].includes(name)) {
      requireValid(!clusters.has(row.cluster))
      clusters.add(row.cluster)
    }
  }
  return rows
}
export function overview(d) {
  const compute = d['compute_report.csv']?.[0] || {},
    evaluation = d['evaluation_report.csv']?.[0] || {}
  const manifest = d['manifest.json'] || {}
  const { palette_accuracy: match, baseline_accuracy: baseline } = evaluation
  const history = d['historical_trends.csv'] || []
  return {
    manifest,
    mode: String(compute.mode || manifest.mode || 'unknown').toLowerCase(),
    cutoff: manifest.data_as_of ?? (history.length ? history.at(-1)[periodKey(history)] : null),
    count:
      compute.analysis_count ?? compute.processed_images ?? (d['cleaned_styles.csv']?.length || null),
    clusters:
      evaluation.selected_k ?? evaluation.optimal_clusters ?? (d['cluster_summary.csv']?.length || null),
    runtime: compute.runtime_minutes ?? d['final_benchmark_report.csv']?.[0]?.['Runtime Minutes'],
    cached: String(compute.cached_catalogue).toLowerCase() === 'true',
    match,
    baseline,
    delta: match == null || baseline == null ? null : match - baseline,
    silhouette: evaluation.silhouette_score,
  }
}
export const periodKey = (rows) => Object.keys(rows[0] || {}).find((k) => !/^\d+$/.test(k))
export const ceiling = (values) =>
  Math.max(10, Math.ceil(Math.max(0, ...values.filter((v) => v != null)) / 10) * 10)
