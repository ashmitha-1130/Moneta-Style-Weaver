"""Browser integration test. Start server with synthetic fixture before running."""
from pathlib import Path
import tempfile, zipfile, os
from playwright.sync_api import sync_playwright, expect
url=os.getenv('SW_TEST_URL','http://127.0.0.1:3000')
out=Path('tests/artifacts')
out.mkdir(exist_ok=True)
with sync_playwright() as p, tempfile.TemporaryDirectory() as temp:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),downloads_path=temp)
    page=browser.new_page(viewport={'width':1440,'height':1060},accept_downloads=True)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(url)
    expect(page.get_by_text('Awaiting results')).to_be_visible()
    page.get_by_role('button',name='Run model',exact=True).click()
    assert page.request.get(url+'/api/model/preflight').json()['synthetic']
    with page.expect_response(lambda r: r.request.method=='POST' and r.url.endswith('/api/model')) as accepted:
        page.get_by_role('button',name='Start Python pipeline').click()
    assert accepted.value.status==202,accepted.value.text()
    expect(page.get_by_role('button',name='Cancel run')).to_be_visible()
    page.screenshot(path=out/'running.png')
    page.reload()
    page.get_by_role('button',name='Run model',exact=True).click()
    page.wait_for_function("() => document.body.innerText.includes('Output loaded into dashboard.') || document.querySelector('.runStatus .tag')?.textContent==='failed' || document.querySelector('dialog [role=alert]')",timeout=180000)
    page.screenshot(path=out/'finished.png')
    expect(page.get_by_text('Output loaded into dashboard.')).to_be_visible(timeout=30000)
    page.get_by_role('button',name='Close model dialog').click()
    expect(page.get_by_text('Results loaded')).to_be_visible(timeout=30000)
    expect(page.locator('.synthetic')).to_have_text('SYNTHETIC TEST DATA')
    expect(page.locator('.metricValue').first).to_have_text('1,000')
    assert page.locator('.paletteMini .paletteItem').count()==6
    page.screenshot(path=out/'overview-test.png',full_page=True)
    page.get_by_role('button',name='Palettes',exact=True).click()
    expect(page.locator('.paletteFull .paletteItem')).to_have_count(6)
    expect(page.locator('.clusterCard img').first).to_be_visible()
    page.get_by_role('button',name='Trends',exact=True).click()
    expect(page.get_by_role('img',name='Historical style cluster share chart')).to_be_visible()
    page.get_by_label('First cluster').select_option(index=1)
    expect(page.locator('.periodPicker option').first).to_have_text('2010')
    page.get_by_role('button',name='Model audit',exact=True).click()
    expect(page.get_by_text('PARTIAL',exact=True)).to_have_count(2)
    expect(page.get_by_text('Chronological palette backtest vs baseline; catalogue labels; annual proxy')).to_be_visible()
    with page.expect_download() as event:
        page.get_by_role('button',name='Export results').click()
    dest=Path(temp)/'model.zip'
    assert event.value.suggested_filename.endswith('.zip')
    try:
        event.value.save_as(dest)
        print("PASS: browser saved results ZIP")
    except Exception as e:
        if 'canceled' not in str(e): raise
        # Some minimal sandbox Chromium builds block filesystem downloads.
        # The browser download event still fired; validate model API bytes separately.
        print("LIMITATION: browser download file canceled by test Chromium; verifying API response instead")
        response=page.request.get(url+'/api/model?download=1')
        assert response.ok
        dest.write_bytes(response.body())
    with zipfile.ZipFile(dest) as archive:
        names=archive.namelist()
        assert 'predicted_palette.csv' in names and 'evaluation_report.csv' in names
        assert not any(n.startswith('_catalogue_input/') for n in names)
        assert 'manifest.json' in names and not any(n.endswith(('.pkl','.html','.npy')) for n in names)
        import json,hashlib
        manifest=json.loads(archive.read('manifest.json'))
        assert manifest['synthetic_test_data'] and manifest['data_as_of']=='2014' and manifest['forecast_target']=='2015'
        assert archive.testzip() is None
        assert all(hashlib.sha256(archive.read(n)).hexdigest()==h for n,h in manifest['report_hashes'].items())
    page.reload()
    page.get_by_role('button',name='Run model',exact=True).click()
    page.get_by_role('button',name='Load latest output').click()
    expect(page.get_by_text('Output loaded into dashboard.')).to_be_visible(timeout=30000)
    page.get_by_role('button',name='Close model dialog').click()
    expect(page.locator('.metricValue').first).to_have_text('1,000')
    page.reload()
    page.locator('input[type=file]').set_input_files(dest)
    expect(page.locator('.metricValue').first).to_have_text('1,000',timeout=30000)
    page.set_viewport_size({'width':390,'height':844})
    page.screenshot(path=out/'mobile-test.png',full_page=True)
    assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
    page.get_by_role('button',name='Menu').click()
    page.get_by_role('button',name='Palettes',exact=True).click()
    expect(page.locator('.paletteFull .paletteItem')).to_have_count(6)
    wrong=Path(temp)/'wrong.zip'
    with zipfile.ZipFile(wrong,'w') as f:f.writestr('readme.txt','test')
    page.locator('input[type=file]').set_input_files(wrong)
    expect(page.locator('.alert')).to_contain_text('no predicted palette')
    assert not errors,errors
    browser.close()
print('PASS: real Python process, status polling, output metrics, photos, palettes, filtering, 2 partial constraints, export, reimport, mobile navigation, invalid ZIP and browser error checks.')
