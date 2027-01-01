from playwright.sync_api import sync_playwright,expect
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from pathlib import Path
import json,hashlib,io,os
from PIL import Image
class H(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kw):super().__init__(*args,directory=str(Path(__file__).resolve().parents[3]),**kw)
    def log_message(self,*a):pass
server=ThreadingHTTPServer(('127.0.0.1',0),H);Thread(target=server.serve_forever,daemon=True).start()
app='http://127.0.0.1:'+str(server.server_port)+'/tools/forensics/'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
    page=browser.new_page(viewport={'width':1280,'height':900})
    errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    requests=[];page.on('request',lambda r:requests.append(r.url))
    page.goto(app); l=page.locator
    page.evaluate("""() => {let dt=new DataTransfer();dt.items.add(new File([new Uint8Array([0x61,0xe2,0x80,0x8b,0x62])],'demo.bin'));document.querySelector('#input-panel').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));}""")
    l('#operations').wait_for(state='visible')
    assert l('#digest').inner_text()==hashlib.sha256('a\u200bb'.encode()).hexdigest()
    print('PASS single-file drag/drop, digest')
    l('summary').filter(has_text='Compare two inputs').click()
    l('#compare-text').fill('ab')
    l('#compare-run').click();expect(l("#compare-output")).to_contain_text("Differing offsets: 4")
    print('PASS aligned comparison including invisible bytes')
    l('summary').filter(has_text='Frequencies and recurring patterns').click()
    l('#freq-run').click();l('#freq-output table').first.wait_for()
    assert 'Code points' in l('#freq-output').inner_text()
    print('PASS byte and code point frequencies')
    l('summary').filter(has_text='Transform input').click()
    l('#transform-op').select_option('base64-encode');l('#transform-run').click()
    expect(l("#derived-download")).to_be_enabled()
    with page.expect_download() as downloaded: l('#derived-download').click()
    assert downloaded.value.path().read_bytes()==b'YeKAi2I='
    print('PASS derivative content and hash')
    with page.expect_download() as downloaded: l('#journal-json').click()
    report=json.loads(downloaded.value.path().read_text()); assert len(report['operations'])==4
    assert report['operations'][-1]['result']['sha256']==hashlib.sha256(b'YeKAi2I=').hexdigest()
    print('PASS operation log')
    for w in [320,390,768,1280]:
        page.set_viewport_size({'width':w,'height':900});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),w
    page.set_viewport_size({'width':1280,'height':900});print('PASS mobile widths')
    l('#reset').click();assert l('#operations').is_hidden();assert not l('#journal-list').inner_text()
    # Invalid multi-file drop, no navigation
    page.evaluate("""() => {let dt=new DataTransfer();dt.items.add(new File(['a'],'a'));dt.items.add(new File(['b'],'b'));document.querySelector('#input-panel').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));}""")
    assert 'exactly one' in l('#status').inner_text() and page.url==app
    l('#reset').click();print('PASS multi-file rejection and reset')
    img=Image.new('RGB',(16,12),(100,20,30));img.putpixel((3,4),(1,2,3));buf=io.BytesIO();img.save(buf,format='PNG');data=buf.getvalue()
    l('#file').set_input_files({'name':'test.png','mimeType':'image/png','buffer':data});l('#operations').wait_for()
    l('summary').filter(has_text='PNG screenshot crop').click();l('#crop-load').click();l('#crop-controls').wait_for()
    for k,v in {'x':3,'y':4,'w':2,'h':2}.items():l('#crop-'+k).fill(str(v))
    l('#crop-run').click();expect(l("#crop-download")).to_be_enabled()
    with page.expect_download() as downloaded:l('#crop-download').click()
    raw=downloaded.value.path().read_bytes();out=Image.open(io.BytesIO(raw));assert out.size==(2,2) and out.getpixel((0,0))[:3]==(1,2,3)
    print('PASS exact crop pixels and derivative')
    with page.expect_download() as downloaded:l('#journal-json').click()
    report=json.loads(downloaded.value.path().read_text());assert report['operations'][1]['source']['sha256']==hashlib.sha256(data).hexdigest()
    assert report['operations'][1]['result']['sha256']==hashlib.sha256(raw).hexdigest()
    print('PASS crop provenance')
    l('#crop-w').fill('100');l('#crop-run').click();expect(l("#crop-output")).to_contain_text("inside the source image");assert l('#crop-download').is_disabled()
    print('PASS invalid crop')
    requests.clear();l('#reset').click();l('#sample').click();l('#operations').wait_for();assert not requests
    print('PASS no requests after initial load')
    assert not errors,errors
    browser.close()
