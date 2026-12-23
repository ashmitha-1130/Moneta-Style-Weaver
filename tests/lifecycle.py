"""Exercise real local cancellation, transient polling, and failure recovery."""
import json
import os
from pathlib import Path
import io
import zipfile
import time
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from playwright.sync_api import sync_playwright, expect
from local import get, server, url

out = Path('tests/artifacts')
out.mkdir(exist_ok=True)


def post():
    request = Request(url+'/api/model', method='POST', headers={'x-style-weaver':'run'})
    with urlopen(request) as response:
        assert response.status == 202
        return json.load(response)


def latest():
    return json.loads(get('/api/model/runs'))['latest']


def terminal(run_id):
    for _ in range(100):
        row = json.loads(get('/api/model/runs/'+run_id))
        if row['finishedAt']:
            return row
        time.sleep(.25)
    raise TimeoutError('No terminal status')


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    page = browser.new_page()
    errors = []
    page.on('pageerror',lambda e:errors.append(str(e)))
    with server(SW_PYTHON='missing-style-weaver-python',SW_DISABLE_RUNS='false'):
        prior = latest()
        job = terminal(post()['runId'])
        assert job['code']=='PYTHON_NOT_FOUND', job
        assert latest()==prior
        page.goto(url)
        page.get_by_role('button',name='Run model',exact=True).click()
        expect(page.locator('.runStatus')).to_contain_text('SW_PYTHON')
        page.screenshot(path=out/'failed.png')
        if prior:
            page.get_by_role('button',name='Load latest output').click()
            expect(page.locator('.metricValue').first).to_be_visible(timeout=30000)
    fixture = Path('tests/synthetic-test.zip').resolve()
    with server(SW_CATALOGUE_ZIP=str(fixture),SW_DISABLE_RUNS='false'):
        assert json.loads(get('/api/model/preflight'))['synthetic']
        page.goto(url)
        page.get_by_role('button',name='Run model',exact=True).click()
        page.get_by_role('button',name='Start Python pipeline').click()
        expect(page.get_by_role('button',name='Cancel run')).to_be_visible(timeout=15000)
        current = json.loads(get('/api/model'))['runId']
        try:
            post()
            raise AssertionError('Duplicate start succeeded')
        except HTTPError as exc:
            assert exc.code==409
        page.once('dialog',lambda dialog:dialog.accept())
        page.get_by_role('button',name='Cancel run').click()
        expect(page.locator('.runStatus .tag')).to_have_text('cancelled',timeout=20000)
        assert terminal(current)['code']=='RUN_CANCELLED'
        assert latest()==prior
        # Simulate one transient status error and a completion after manual import.
        polls = []
        downloads = []
        def status(route):
            polls.append(True)
            if len(polls)==1:
                route.fulfill(status=503,json={'error':'Temporary test interruption'})
            else:
                route.fulfill(json={'status':'complete','runId':current,'hasResults':True})
        page.route(url+'/api/model',lambda route:route.fulfill(json={'status':'running','runId':current}))
        page.route(url+'/api/model/runs/'+current,status)
        page.on('request',lambda req: downloads.append(req.url) if req.url.endswith('/download') else None)
        page.reload()
        page.get_by_role('button',name='Run model',exact=True).click()
        expect(page.locator('.runStatus .tag')).to_have_text('running')
        page.keyboard.press('Escape')
        data=io.BytesIO()
        with zipfile.ZipFile(data,'w') as z:
            z.writestr('predicted_palette.csv','colour\nIndigo')
            z.writestr('manifest.json','{"synthetic_test_data":true}')
        page.locator('input[type=file]').set_input_files(dict(name='manual.zip',mimeType='application/zip',buffer=data.getvalue()))
        expect(page.locator('.paletteItem')).to_contain_text('Indigo')
        expect(page.get_by_text('Local pipeline running',exact=False)).to_have_count(0,timeout=10000)
        assert len(polls)==2 and not downloads
        expect(page.locator('.fileLine')).to_contain_text('manual.zip')
        assert not errors, errors
    browser.close()
print('PASS missing interpreter, latest success, duplicate POST and owned cancellation')
