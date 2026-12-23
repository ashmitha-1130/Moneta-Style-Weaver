"""Local adapter around the original Style Weaver pipeline."""
import csv
from datetime import datetime, timezone
import hashlib
import importlib.metadata
import json
import os
from pathlib import Path
import platform
import re
import sys
import time
import threading
import zipfile

from safe_io import ROOT, MIB, check, configuration, flag, job_path, plain

REPORTS = {
    'predicted_palette.csv', 'predicted_palette.json', 'catalogue_matches.csv',
    'cleaned_styles.csv', 'cluster_summary.csv', 'cluster_forecast.csv',
    'evaluation_report.csv', 'backtest_folds.csv', 'cluster_selection.csv',
    'compute_report.csv', 'data_quality_report.csv', 'constraint_audit.csv',
    'pipeline_execution_report.csv', 'historical_trends.csv', 'monthly_trends.csv',
    'monthly_growth_pp.csv', 'catalogue_images_rejections.csv', 'social_images_rejections.csv',
    'data_sources.txt', 'trends.png'
}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def metadata(job, data, status, elapsed, model_name):
    import pandas as pd
    with (job/'results'/'compute_report.csv').open(encoding='utf-8', newline='') as f:
        compute = next(csv.DictReader(f))
    hybrid = compute['mode'] == 'hybrid'
    # The baseline targets max(retained period)+1, not max(eligible window)+1.
    last = int(data.period.max())
    cutoff, target = [str(pd.Period(ordinal=i, freq='Q')) if hybrid else str(i)
                      for i in (last, last+1)]
    versions = {}
    for name in ['numpy','pandas','scikit-learn','Pillow','joblib','threadpoolctl',
                 'matplotlib','torch','transformers','kagglehub','opencv-python-headless','ImageHash']:
        try:
            versions[name] = importlib.metadata.version(name)
        except importlib.metadata.PackageNotFoundError:
            pass
    warnings = []
    if status['synthetic']:
        warnings.append('SYNTHETIC TEST DATA. Software verification only.')
    if compute['cached_catalogue'] == 'True':
        warnings.append('Cached catalogue vectors. Runtime excludes fresh catalogue inference.')
    if not hybrid:
        warnings.append('Historical catalogue proxy. No social timeline was used.')
    return dict(schema_version=1, run_id=job.name, adapter_version='2.0',
                generated_at_utc=datetime.now(timezone.utc).isoformat(),
                pipeline_version_or_hash=sha((ROOT/'model/style_weaver.py').read_bytes().replace(b'\r\n', b'\n')),
                mode=compute['mode'], data_as_of=cutoff, forecast_target=target,
                forecast_frequency='quarterly' if hybrid else 'annual',
                synthetic_test_data=status['synthetic'], target_size=status['target'],
                sources={'catalogue': status['catalogue'], 'social_used': hybrid,
                         'catalogue_privacy_reviewed': flag('CATALOGUE_PRIVACY_REVIEWED'),
                         'social_privacy_reviewed': flag('SOCIAL_PRIVACY_REVIEWED') if hybrid else None},
                runtime_seconds=round(elapsed, 3), warnings=warnings,
                python=sys.version.split()[0], packages=versions, model=model_name,
                hardware={'platform': platform.system(), 'architecture': platform.machine(),
                          'logical_cpus': os.cpu_count()})


def package(job, manifest, include_images=False):
    output = job/'results'
    check(plain(output))
    files = {name for name in REPORTS if (output/name).is_file()}
    check({'predicted_palette.csv', 'compute_report.csv'} <= files)
    check(all(plain(output/name) for name in files))
    if include_images and 'catalogue_matches.csv' in files:
        check(plain(output/'catalogue_images'))
        with (output/'catalogue_matches.csv').open(encoding='utf-8', newline='') as f:
            for row in csv.DictReader(f):
                name = row['image_path']
                check(re.fullmatch(r'catalogue_images/\d+\.jpg', name))
                files.add(name)
    tmp = job/'results.tmp'
    manifest['report_hashes'] = {}
    manifest['report_inventory'] = []
    with zipfile.ZipFile(tmp, 'x', zipfile.ZIP_DEFLATED, allowZip64=False) as archive:
        for name in sorted(files):
            path = output/name
            check(plain(path) and path.is_file() and path.stat().st_size <= 8*MIB)
            data = path.read_bytes()
            manifest['report_hashes'][name] = sha(data)
            manifest['report_inventory'].append({'name':name,'bytes':len(data)})
            archive.writestr(name, data)
        archive.writestr('manifest.json', json.dumps(manifest, sort_keys=True, ensure_ascii=False, allow_nan=False))
    check(tmp.stat().st_size <= 128*MIB)
    with zipfile.ZipFile(tmp) as archive:
        check(archive.testzip() is None)
        rows = list(csv.DictReader(archive.read('predicted_palette.csv').decode('utf-8-sig').splitlines()))
        check(rows and all(row['colour'].strip() for row in rows))
    os.replace(tmp, job/'Style_Weaver_Results.zip')


def execute(raw):
    print('START: Input checks', flush=True)
    job = job_path(raw)
    status, catalogue, social, eligible = configuration(full=True)
    if status['missing']:
        raise ImportError()
    check(status['ready'])
    # Reserve an empty destination. The baseline clears its output directory on start.
    (job/'results').mkdir()
    import style_weaver as model
    from PIL import Image
    import warnings
    warnings.simplefilter('error', Image.DecompressionBombWarning)
    model.CATALOGUE_ZIP = catalogue
    if social:
        model.SOCIAL_ZIP = social
    model.OUTPUT_DIR = job/'results'
    model.TARGET_SIZE = status['target']
    model.USE_SOCIAL = flag('USE_SOCIAL', True)
    for key in ('CATALOGUE_RIGHTS', 'SOCIAL_SOURCE', 'SOCIAL_RIGHTS'):
        value = os.getenv('SW_'+key, '').strip()
        check(len(value) <= 1000 and not re.search(r'[\r\n]|[A-Za-z]:[\\/]|(?:^|\s)/|\\|@|(?:token|password|secret)\s*[:=]', value, re.I))
        setattr(model, key, value)
    model.CATALOGUE_PRIVACY_REVIEWED = flag('CATALOGUE_PRIVACY_REVIEWED')
    model.SOCIAL_PRIVACY_REVIEWED = flag('SOCIAL_PRIVACY_REVIEWED')
    started = time.perf_counter()
    try:
        data, *_ = model.run_pipeline()
    except ImportError:
        raise
    except Exception as exc:
        raise RuntimeError('Pipeline failed') from exc
    print('START: Packaging', flush=True)
    manifest = metadata(job, data, status, time.perf_counter()-started, model.MODEL)
    include = flag('EXPORT_IMAGES') and (status['synthetic'] or
              (bool(model.CATALOGUE_RIGHTS) and model.CATALOGUE_PRIVACY_REVIEWED))
    package(job, manifest, include)
    print('Results archive ready', flush=True)


def monitor_owner():
    # The service owns this private pipe. EOF also stops an orphaned adapter.
    try:
        if os.name == 'nt':
            # A blocking pipe read can stall native imports on Windows.
            # Only check for pending bytes or a disconnected owner.
            import ctypes
            import msvcrt
            from ctypes import wintypes
            peek = ctypes.WinDLL('kernel32').PeekNamedPipe
            peek.argtypes = [wintypes.HANDLE, wintypes.LPVOID, wintypes.DWORD,
                             wintypes.LPVOID, ctypes.POINTER(wintypes.DWORD), wintypes.LPVOID]
            handle = msvcrt.get_osfhandle(sys.stdin.fileno())
            count = wintypes.DWORD()
            while peek(handle, None, 0, None, ctypes.byref(count), None) and not count.value:
                time.sleep(.2)
        else:
            os.read(sys.stdin.fileno(), 1)
    finally:
        os._exit(130)


if __name__ == '__main__':
    if sys.argv[1:] == ['--preflight']:
        try:
            print(json.dumps(configuration()[0]))
        except Exception:
            print(json.dumps(dict(ready=False, error='Invalid input ZIP or configuration. Check SW paths, archive structure and target size.')))
    else:
        try:
            if sys.argv[2:] == ['--managed']:
                threading.Thread(target=monitor_owner, daemon=True).start()
            else:
                check(len(sys.argv) == 2)
            execute(sys.argv[1])
        except Exception as error:
            code = 'DEPENDENCY_MISSING' if isinstance(error, ImportError) else (
                'RUN_FAILED' if isinstance(error, RuntimeError) else 'INPUT_INVALID')
            print('ERROR: '+code, flush=True)
            sys.exit(1)
