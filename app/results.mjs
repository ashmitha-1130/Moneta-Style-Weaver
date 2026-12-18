import JSZip from 'jszip'
const fileNames=['predicted_palette.csv','predicted_palette.json','cluster_summary.csv','cluster_forecast.csv','trend_summary.csv','historical_trends.csv','monthly_trends.csv','evaluation_report.csv','backtest_folds.csv','cluster_selection.csv','compute_report.csv','final_benchmark_report.csv','data_quality_report.csv','constraint_audit.csv','pipeline_execution_report.csv','catalogue_matches.csv','cleaned_styles.csv','seasonal_palettes.csv','seasonal_forecasts.csv','seasonal_trends.csv','cluster_text_analysis.csv','data_sources.txt']
function parseCSV(s){
 let rows=[],row=[],v='',q=false
 for(let i=0;i<s.length;i++){const c=s[i]; if(c==='"'){if(q&&s[i+1]==='"'){v+='"';i++}else q=!q}else if(c===','&&!q){row.push(v);v=''}else if(c==='\n'&&!q){row.push(v.replace(/\r$/,''));rows.push(row);row=[];v=''}else v+=c}
 if(v||row.length){row.push(v.replace(/\r$/,''));rows.push(row)}
 const head=rows.shift()||[];if(head.length)head[0]=head[0].replace(/^\uFEFF/,'')
 return rows.filter(r=>r.some(x=>x!=='')).map(r=>Object.fromEntries(head.map((k,i)=>[k,r[i]??''])))
}
function validPalette(rows) {
  return Array.isArray(rows) && rows.length > 0 && rows.every(row =>
    typeof row?.colour === 'string' && row.colour.trim() &&
    Object.values(row).every(value => value === null || ['string','number','boolean'].includes(typeof value))
  )
}

export function photoRows(matches, products, cluster) {
  const sameCluster = row => String(row.cluster) === String(cluster)
  const selected = matches.filter(sameCluster)
  return (selected.length ? selected : products.filter(sameCluster)).slice(0, 3)
}

export async function readZip(file) {
  const zip = await JSZip.loadAsync(file)
  const paths = Object.keys(zip.files).filter(path => !zip.files[path].dir)
  const folders = new Set(paths.filter(path => /(^|\/)predicted_palette\.(csv|json)$/.test(path))
    .map(path => path.slice(0, path.lastIndexOf('/') + 1)))
  if (!folders.size) throw Error('This ZIP has no predicted palette. Choose the results ZIP produced by the model.')
  if (folders.size > 1) throw Error('Multiple result folders found. Choose a ZIP containing one model run.')
  const [root] = folders
  const d = {}
  for (const name of fileNames) {
    const entry = zip.file(root + name)
    if (!entry) continue
    if (name === 'predicted_palette.json' && validPalette(d['predicted_palette.csv'])) continue
    const txt = await entry.async('string')
    if (name.endsWith('.json')) {
      try { d[name] = JSON.parse(txt.replace(/^\uFEFF/, '')) }
      catch { throw Error('Invalid predicted_palette.json. Check the results export.') }
    } else d[name] = name.endsWith('.csv') ? parseCSV(txt) : txt
  }
  if (!validPalette(d['predicted_palette.csv'])) {
    delete d['predicted_palette.csv']
    if (!validPalette(d['predicted_palette.json'])) throw Error('Palette export is empty or malformed. Each row needs a colour name.')
  }

  const photos = Object.create(null)
  const rows = (d['cluster_summary.csv'] || []).flatMap(({cluster}) =>
    photoRows(d['catalogue_matches.csv'] || [], d['cleaned_styles.csv'] || [], cluster))
  try {
    for (const {image_path: path} of rows) {
      if (!path || photos[path] || !/\.(jpe?g|png|webp)$/i.test(path)) continue
      const entry = zip.file(root + path.replaceAll('\\','/').replace(/^\.\//,''))
      if (entry) photos[path] = URL.createObjectURL(await entry.async('blob'))
    }
    return {d, photos, zip:file}
  } catch (error) {
    Object.values(photos).forEach(url => URL.revokeObjectURL(url))
    throw error
  }
}
