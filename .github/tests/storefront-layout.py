"""Load the real pages on loopback at phone, tablet and desktop widths.
All commercial requests are intercepted in memory. No live orders or tracking.
"""
import shutil
import subprocess
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]
TESTS = Path(__file__).parent
BROWSER = shutil.which("google-chrome") or shutil.which("chromium")
MOCK = """
<script>
window.pageErrors=[];
window.addEventListener('error',event=>pageErrors.push(event.message));
window.fetch=async (url,options)=>{
  const body=JSON.parse(options?.body||'{}');
  if(String(url).endsWith('public-pricing-quote')){
    const quantity=Number(body.quantity)||1;
    return Response.json({status:'estimate',confidence:'high',quantity,
      exact_reference:true,unit_price:50,total:50*quantity});
  }
  if(String(url).endsWith('public-cart-checkout') && body.action==='preview'){
    const items=body.items.map(x=>({...x,line_total:50*x.quantity,unit_price:50}));
    const total=items.reduce((a,i)=>a+i.line_total,0);
    return Response.json({status:'ok',items,subtotal_before_discount:total,product_total:total,
        discount:{percent:0,amount:0},packaging:{status:'estimated',packages:[{}]}});
  }
  if(String(url).endsWith('public-cep-lookup') && !window.failAddress){
    return Response.json({street:'Rua de teste',city:'Cidade',state:'SP',neighborhood:'Bairro'});
  }
  if(url==='/api/frete' && !window.failDelivery){
    return Response.json({status:'ok',calibration:false,
      options:[{code:'local',carrier:'Teste',service:'Entrega',price:20,delivery_days:2}]});
  }
  return Response.json({status:'unavailable'},{status:503});
};
</script>
"""

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; form-action 'none'; object-src 'none'; base-uri 'none'")
        super().end_headers()

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/run':
            content = (TESTS / 'storefront-layout.html').read_text()
        elif path.endswith('.html') and path.count('/') == 1 and (ROOT / path[1:]).is_file():
            content = (ROOT / path[1:]).read_text().replace('<head>', '<head>'+MOCK,1)
        elif path.endswith(('.css','.js','.woff','.woff2','.svg','.webp','.png','.jpg','.jpeg')):
            return super().do_GET()
        else:
            return self.send_error(404)
        body = content.encode()
        self.send_response(200)
        self.send_header('Content-Type','text/html; charset=utf-8')
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)

def main():
    with ThreadingHTTPServer(('127.0.0.1',0),lambda *a,**k: Handler(*a,directory=str(ROOT),**k)) as server:
        Thread(target=server.serve_forever,daemon=True).start()
        try:
            with TemporaryDirectory() as tmp:
                completed=subprocess.run([BROWSER,'--headless','--no-sandbox','--disable-dev-shm-usage',
                    '--disable-background-networking','--no-first-run','--user-data-dir='+tmp,
                    '--virtual-time-budget=30000','--dump-dom',
                    'http://127.0.0.1:%d/run'%server.server_port],capture_output=True,text=True,timeout=95)
                result=completed.stdout.partition('<pre id="report">')[2].partition('</pre>')[0]
                print(result or completed.stderr[-800:])
                assert completed.returncode == 0 and result.startswith('PASS '), 'Storefront checks failed'
        finally:
            server.shutdown()

if __name__=='__main__':
    main()
