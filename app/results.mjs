import { openArchive, safeName } from '../lib/results/archive.mjs'
import { reports, parseReport, periodIndex } from '../lib/results/reports.mjs'
import { previewType } from '../lib/results/images.mjs'

export function photoRows(matches, products, cluster) {
  const sameCluster = (row) => String(row.cluster) === String(cluster)
  const selected = matches.filter(sameCluster)
  return (selected.length ? selected : products.filter(sameCluster)).slice(0, 3)
}

export async function unpack(file, progress = () => {}, verifyAll = false) {
  progress('Checking ZIP structure…')
  const { members, read } = await openArchive(file)
  const folders = new Set(
    [...members.keys()]
      .filter((path) => /(^|\/)predicted_palette\.(csv|json)$/.test(path))
      .map((path) => path.slice(0, path.lastIndexOf('/') + 1)),
  )
  if (!folders.size)
    throw Error('This ZIP has no predicted palette. Choose the results ZIP produced by the model.')
  if (folders.size > 1)
    throw Error('Multiple result folders found. Choose a ZIP containing one model run.')
  const [root] = folders
  const d = {},
    warnings = new Set(),
    images = new Map()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  if (verifyAll) for (const path of members.keys()) await read(path)
  let textBytes = 0
  for (const name of reports) {
    const entry = members.get(root + name)
    if (!entry || (name === 'predicted_palette.json' && d['predicted_palette.csv'])) continue
    progress('Validating ' + name)
    if (entry.expanded > 8 * 2 ** 20 || (textBytes += entry.expanded) > 24 * 2 ** 20)
      throw Error('Report size limit exceeded.')
    const bytes = await read(root + name)
    try {
      d[name] = parseReport(name, decoder.decode(bytes), warnings)
    } catch {
      warnings.add(name + ' is malformed and was skipped. Check its encoding, columns and values.')
    }
  }
  if (!d['predicted_palette.csv'] && !d['predicted_palette.json'])
    throw Error(
      'Palette export is empty or malformed. Check predicted_palette.csv or JSON for colour names and valid percentages.',
    )
  const m = d['manifest.json']
  for (const warning of m?.warnings || []) warnings.add(warning)
  const reportedMode = d['compute_report.csv']?.[0]?.mode
  if (reportedMode && m?.mode && reportedMode !== m.mode)
    warnings.add('Compute report and manifest disagree on source mode. Check the original export.')
  const cutoff = periodIndex(m?.data_as_of),
    target = periodIndex(m?.forecast_target)
  if (target && cutoff && (target.step !== cutoff.step || target.index <= cutoff.index))
    warnings.add('Forecast target is inconsistent with the reported cutoff.')
  if (verifyAll) return { d, warnings: [...warnings] }
  progress('Checking catalogue previews…')
  const matches = d['catalogue_matches.csv'] || [],
    products = d['cleaned_styles.csv'] || []
  let remaining = 32 * 2 ** 20
  const paths = (d['cluster_summary.csv'] || [])
    .slice(0, 40)
    .flatMap(({ cluster }) => photoRows(matches, products, cluster).map((p) => p.image_path))
  paths.push('trends.png')
  for (const path of new Set(paths)) {
    if (!path) continue
    try {
      const key = root + safeName(path.replaceAll('\\', '/').replace(/^\.\//, ''))
      if (!members.has(key)) continue
      const size = members.get(key).expanded
      if (size > remaining || size > 5 * 2 ** 20) throw Error()
      remaining -= size
      const bytes = await read(key),
        type = previewType(path, bytes)
      if (!type) throw Error()
      images.set(path, new Blob([bytes], { type }))
    } catch {
      warnings.add('An unsafe, damaged or oversized image was omitted.')
    }
  }
  return { d, images, warnings: [...warnings] }
}

export function release(result) {
  Object.values(result?.photos || {}).forEach((url) => URL.revokeObjectURL(url))
}
export function attachPhotos({ d, images, warnings }, zip) {
  const result = { d, photos: Object.create(null), warnings, zip }
  try {
    for (const [path, image] of images) result.photos[path] = URL.createObjectURL(image)
    return result
  } catch (error) {
    release(result)
    throw error
  }
}
export async function readZip(file) {
  return attachPhotos(await unpack(file), file)
}
