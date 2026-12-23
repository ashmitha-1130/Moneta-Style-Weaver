import { Table } from './Shared'

const sections = [
  ['Constraint verification', 'constraint_audit'],
  ['Evaluation summary', 'evaluation_report'],
  ['Historical backtests', 'backtest_folds'],
  ['Clustering selection', 'cluster_selection'],
  ['Execution report', 'pipeline_execution_report'],
  ['Compute report', 'compute_report'],
  ['Data quality', 'data_quality_report'],
  ['Fresh benchmark', 'final_benchmark_report'],
  ['Catalogue rejections', 'catalogue_images_rejections'],
  ['Social rejections', 'social_images_rejections'],
  ['Cluster text analysis', 'cluster_text_analysis'],
  ['Trend summary', 'trend_summary'],
  ['Catalogue matches', 'catalogue_matches'],
  ['Analysis records', 'cleaned_styles'],
]
export function Audit({ d, photos }) {
  return (
    <>
      <article className="card wideCard">
        <h2>Reading the evidence</h2>
        <p>
          Each status comes from the export. ATTESTED records an operator statement. PASS describes a
          pipeline check. Neither independently verifies rights or privacy.
        </p>
        <p>
          Palette match measures top-colour overlap with held-out labels. The baseline repeats the
          previous eligible period. Silhouette (−1 to 1) measures cluster separation and cohesion.
          Neither measures image classification accuracy.
        </p>
        <details>
          <summary>Metric definitions and report fields</summary>
          <p>
            Analysis count uses compute_report.analysis_count, then processed_images or the cleaned row
            count. Cluster count uses evaluation_report.selected_k, optimal_clusters or the summary row
            count.
          </p>
          <p>
            Runtime uses compute_report.runtime_minutes or the supplied benchmark minutes. Cached vectors
            omit fresh catalogue inference. Evaluation percentages use palette_accuracy and
            baseline_accuracy. Their difference is in percentage points.
          </p>
          <p>
            Colour share is predicted_colour_share_pct. Selection stability uses confidence_pct, the
            frequency of selection under conditional bootstrap resampling. A dash means unavailable.
          </p>
        </details>
      </article>
      {sections.map(
        ([label, file], i) =>
          (i < 8 || d[file + '.csv']) && (
            <article className="card wideCard" key={file}>
              <h2>{label}</h2>
              <small>{file}.csv</small>
              <Table label={label} rows={d[file + '.csv']} />
            </article>
          ),
      )}
      <article className="card wideCard">
        <h2>Sources and limitations</h2>
        <pre className="sources">{d['data_sources.txt'] || 'No source documentation imported.'}</pre>
        <details>
          <summary>Run manifest · self-reported provenance</summary>
          <pre className="sources">
            {d['manifest.json']
              ? JSON.stringify(d['manifest.json'], null, 2)
              : 'Legacy export without a usable manifest.'}
          </pre>
        </details>
        {photos['trends.png'] && (
          <details>
            <summary>Original chart</summary>
            <img src={photos['trends.png']} loading="lazy" alt="Trend chart supplied by the model" />
          </details>
        )}
      </article>
    </>
  )
}
