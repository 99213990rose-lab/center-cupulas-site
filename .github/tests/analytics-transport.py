"""Run the real storefront tracker against an isolated cross-origin collector."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from tempfile import TemporaryDirectory
import json
import shutil
import subprocess
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]
events, preflights = [], []

class QuietHandler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send(self, status, content=b"", content_type="text/plain"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

class Collector(QuietHandler):
    def do_OPTIONS(self):
        preflights.append(self.path)
        self.send(403)

    def do_POST(self):
        origin = self.headers.get("Origin")
        assert origin == storefront_origin, "unexpected origin"
        assert not self.headers.get("Cookie"), "unexpected cookie"
        assert not self.headers.get("Authorization"), "unexpected authorization"
        assert self.headers.get("Content-Type") == "text/plain;charset=UTF-8"
        raw = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        assert len(raw) < 16384
        events.append(json.loads(raw))
        response = b'{"ok":true}'
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", storefront_origin)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(response)))
        self.end_headers()
        self.wfile.write(response)

class Storefront(QuietHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/":
            html = (ROOT / ".github/tests/analytics-browser.html").read_text()
            html = html.replace("connect-src 'none'", "connect-src " + collector_origin)
            html = html.replace("../../script.js", "/script.js").replace("../../privacy-consent.js", "/privacy-consent.js")
            start = html.index("window.testEvents=[];")
            end = html.index("</script>", start)
            html = html[:start] + """
window.testEvents=[];
window.transportPromises=[];
const nativeFetch=window.fetch.bind(window);
window.fetch=(url,options)=>{
  window.testEvents.push(JSON.parse(options.body));
  const pending=nativeFetch(url,options).then(r=>{if(!r.ok)throw Error('collector rejected');return r.json()});
  window.transportPromises.push(pending);
  return pending;
};
""" + html[end:]
            html = html.replace("result.dataset.result='pass';result.textContent='All isolated browser checks passed';",
                "Promise.all(window.transportPromises).then(()=>{result.dataset.result='pass';result.textContent='Cross-origin requests accepted'}).catch(e=>{result.dataset.result='fail';result.textContent=String(e)});")
            self.send(200, html.encode(), "text/html; charset=utf-8")
        elif path == "/script.js":
            script = (ROOT / "script.js").read_text()
            original = "https://nygjkojgvbdhemvfsqug.supabase.co/functions/v1/center-web-event"
            assert script.count(original) == 1
            self.send(200, script.replace(original, collector_origin + "/collect").encode(), "application/javascript")
        elif path == "/privacy-consent.js":
            self.send(200, (ROOT / "privacy-consent.js").read_bytes(), "application/javascript")
        elif path == "/_vercel/insights/script.js":
            self.send(200, b"", "application/javascript")
        else:
            self.send(404)

collector = ThreadingHTTPServer(("127.0.0.1", 0), Collector)
storefront = ThreadingHTTPServer(("127.0.0.1", 0), Storefront)
collector_origin = f"http://127.0.0.1:{collector.server_port}"
storefront_origin = f"http://127.0.0.1:{storefront.server_port}"
for server in (collector, storefront):
    Thread(target=server.serve_forever, daemon=True).start()
try:
    chrome = next((p for name in ("google-chrome", "chromium", "chromium-browser") if (p := shutil.which(name))), None)
    assert chrome, "Chromium unavailable"
    with TemporaryDirectory() as profile:
        run = subprocess.run([chrome, "--headless", "--no-sandbox", "--disable-dev-shm-usage",
            "--disable-background-networking", "--no-first-run", "--user-data-dir=" + profile,
            "--virtual-time-budget=10000", "--dump-dom",
            storefront_origin + "/?utm_source=google&utm_medium=cpc"],
            capture_output=True, text=True, timeout=45)
        assert run.returncode == 0, "Chromium failed"
        assert 'data-result="pass"' in run.stdout, "Browser transport check failed"
    assert not preflights, "Unexpected cross-origin preflight"
    assert len(events) == 2, f"Expected two POST events, got {len(events)}"
    assert [e["event_type"] for e in events] == ["page_view", "cart_add"] or sorted(e["event_type"] for e in events) == ["cart_add", "page_view"]
    assert all(e["source"] == "google" and e["medium"] == "cpc" for e in events)
    assert len(set(e["event_id"] for e in events)) == 2
    print("Real Chromium cross-origin POST verified; zero preflights; two consented events; no production traffic.")
finally:
    storefront.shutdown()
    collector.shutdown()
