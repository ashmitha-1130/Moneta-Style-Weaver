"""Start and stop an isolated loopback production server for browser tests."""
import json
import os
from contextlib import contextmanager
from pathlib import Path
import subprocess
import sys
import time
from urllib.request import urlopen

url = 'http://127.0.0.1:3197'
os.environ.update(SW_TEST_URL=url, SW_PYTHON=sys.executable, SW_USE_SOCIAL='false',
                  SW_ALLOW_DOWNLOADS='false', NEXT_TELEMETRY_DISABLED='1')


def get(endpoint):
    with urlopen(url + endpoint, timeout=20) as response:
        return response.read()


@contextmanager
def server(**settings):
    child = subprocess.Popen(['node', 'node_modules/next/dist/bin/next', 'start', '--hostname',
                              '127.0.0.1', '--port', '3197'], env={**os.environ, **settings})
    try:
        for _ in range(100):
            if child.poll() is not None:
                raise RuntimeError('Server exited unexpectedly')
            try:
                get('/')
                break
            except OSError:
                time.sleep(.25)
        else:
            raise TimeoutError('Local server unavailable')
        yield
    finally:
        child.terminate()
        child.wait(timeout=15)


if __name__ == '__main__':
    if '--full' in sys.argv:
        fixture = Path('tests/synthetic-test.zip').resolve()
        if not fixture.exists():
            subprocess.run([sys.executable, 'tests/make_fixture.py', fixture], check=True)
        with server(SW_DISABLE_RUNS='false', SW_CATALOGUE_ZIP=str(fixture), SW_EXPORT_IMAGES='true'):
            assert json.loads(get('/api/model/preflight'))['synthetic']
            subprocess.run([sys.executable, 'tests/smoke.py'], check=True)
            job = json.loads(get('/api/model'))
            assert job['status'] == 'complete' and job['synthetic']
            original = get('/api/model?download=1')
        with server(SW_DISABLE_RUNS='true'):
            assert json.loads(get('/api/model'))['runId'] == job['runId']
            assert original == get('/api/model/runs/'+job['runId']+'/download')
            print('PASS restart and per-run bytes')
    else:
        with server(SW_DISABLE_RUNS='true'):
            subprocess.run([sys.executable, 'tests/browser.py'], check=True)
