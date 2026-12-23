"""Offline, synthetic import workflow. No local model or remote assets needed."""
import io
import os
from pathlib import Path
from time import perf_counter
import zipfile

from playwright.sync_api import sync_playwright, expect

URL = os.getenv('SW_TEST_URL', 'http://127.0.0.1:3000')
out = Path('tests/artifacts')
out.mkdir(exist_ok=True)


def archive(files):
    result = io.BytesIO()
    with zipfile.ZipFile(result, 'w', zipfile.ZIP_DEFLATED) as z:
        for name, data in files.items():
            z.writestr(name, data)
    return dict(name='synthetic.zip', mimeType='application/zip', buffer=result.getvalue())


def check_layout(page, name):
    for width in (360, 390, 768, 1024, 1440):
        page.set_viewport_size({'width': width, 'height': 960})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), (name, width)
        page.screenshot(path=out/f'{name}-{width}.png', full_page=True)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    page = browser.new_page(viewport={'width': 1440, 'height': 960})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append((m.text,m.location)) if m.type == 'error' else None)
    page.goto(URL, wait_until='networkidle')
    check_layout(page, 'empty')
    run = page.get_by_role('button', name='Run model', exact=True)
    run.click()
    expect(page.get_by_role('dialog')).to_be_visible()
    page.keyboard.press('Shift+Tab')
    assert page.evaluate("document.activeElement.closest('dialog') !== null")
    page.keyboard.press('Escape')
    expect(run).to_be_focused()
    page.reload(wait_until='networkidle')
    page.context.set_offline(True)
    upload = page.locator('input[type=file]')
    fixture = archive({
        'nested/predicted_palette.json':'[{"colour":"Indigo","hex_code":"#413375","confidence_pct":0}]',
        'nested/manifest.json':'{"synthetic_test_data":true}',
        'nested/historical_trends.csv':',0,1,2\n2014,30,30,40\n2011,10,20,70\n2010,20,30,50',
        'nested/cleaned_styles.csv':'cluster,image_path\n'+''.join(f'{i%3},image/{i}.jpg\n' for i in range(30000)),
        'nested/cluster_summary.csv':'cluster,dominant_colour,dominant_style\n0,Indigo,Shirt\n1,Blue,Jacket',
        'nested/constraint_audit.csv':'constraint,status,evidence\n1,ATTESTED,operator\n2,REVIEW,rights\n3,UNKNOWN,other',
        'nested/evaluation_report.csv':'palette_accuracy\n120',
    })
    start = perf_counter()
    upload.set_input_files(fixture)
    page.screenshot(path=out/'importing.png')
    expect(page.get_by_text('SYNTHETIC TEST DATA')).to_be_visible(timeout=30000)
    print('Import bytes, elapsed ms including screenshot, JS heap snapshot', len(fixture['buffer']),
          int((perf_counter()-start)*1000), page.evaluate('performance.memory?.usedJSHeapSize'))
    check_layout(page,'imported')
    expect(page.locator('.warnings')).to_contain_text('evaluation_report.csv')
    with page.expect_download() as event:
        page.get_by_role('button',name='Export results').click()
    event.value.save_as(out/'exact.zip')
    assert (out/'exact.zip').read_bytes()==fixture['buffer']
    page.get_by_role('button',name='Palettes',exact=True).click()
    page.get_by_label('Find colour').fill('red')
    expect(page.get_by_text('No matching colours.')).to_be_visible()
    page.get_by_label('Find colour').fill('ind')
    expect(page.locator('.paletteItem')).to_have_count(1)
    page.get_by_label('Filter cluster').select_option('0')
    expect(page.locator('.clusterCard')).to_have_count(1)
    check_layout(page,'palettes')
    page.get_by_role('button',name='Trends',exact=True).click()
    page.get_by_label('First cluster').select_option('1')
    assert page.get_by_label('Second cluster').input_value()!='1'
    page.get_by_role('combobox',name='From').select_option('1')
    expect(page.locator('.periodPicker option').first).to_have_text('2011')
    check_layout(page,'trends')
    page.get_by_role('button',name='Model audit',exact=True).click()
    page.get_by_label('Search Constraint verification').fill('rights')
    expect(page.get_by_text('REVIEW',exact=True)).to_be_visible()
    check_layout(page,'audit')
    upload.set_input_files(archive({'notes.txt':'wrong'}))
    expect(page.locator('main').get_by_role('alert')).to_contain_text('no predicted palette')
    expect(page.get_by_text('REVIEW',exact=True)).to_be_visible()
    page.screenshot(path=out/'malformed.png')
    page.evaluate("""() => {
        const transfer = new DataTransfer()
        const chunk = new Blob([new Uint8Array(1024*1024)])
        transfer.items.add(new File([...Array(128).fill(chunk),'x'], "large.zip"))
        document.querySelector("main").dispatchEvent(new DragEvent("drop", {dataTransfer:transfer,bubbles:true,cancelable:true}))
    }""")
    expect(page.locator('main').get_by_role('alert')).to_contain_text('128 MiB')
    upload.set_input_files(archive({'predicted_palette.csv':'colour\nBlue','manifest.json':'{"synthetic_test_data":true}'}))
    expect(page.locator('.paletteItem')).to_contain_text('Blue')
    assert not errors, errors
    browser.close()
print('PASS offline imports, layout, keyboard, export and recovery')
