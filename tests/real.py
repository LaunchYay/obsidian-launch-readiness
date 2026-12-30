"""Uses the plugin in a real Obsidian and keeps pictures: python tests/real.py OBSIDIAN_BINARY"""
import http.server, json, os, pathlib, re, shutil, subprocess, sys, tempfile, threading, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).parent.parent
work = pathlib.Path(tempfile.mkdtemp())
vault = work / 'vault'
own = vault / '.obsidian/plugins/launch-readiness'
own.mkdir(parents=True)
for f in ('main.js', 'manifest.json'):
    shutil.copy(ROOT / f, own)
(vault / '.obsidian/community-plugins.json').write_text('["launch-readiness"]')
(vault / 'Launch').mkdir()
(vault / 'Launch/Plan.md').write_text('What is left before we launch.\n')
(vault / '.obsidian/app.json').write_text('{"newFileLocation": "current"}')

PAGE = b'''<!doctype html><html lang="en"><head><title>Vite App</title><meta name="robots" content="noindex"></head>
<body><h1>Rotas</h1><p>lorem ipsum</p><a href="/pricing">Pricing</a><a href="/gone">Old page</a></body></html>'''


class Site(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = {'/': PAGE, '/pricing': b'<title>Pricing</title>'}.get(self.path)
        self.send_response(200 if body else 404)
        self.send_header('content-type', 'text/html')
        self.end_headers()
        self.wfile.write(body or b'')

    def log_message(self, *a):
        pass


site = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Site)
threading.Thread(target=site.serve_forever, daemon=True).start()
HOME = f'http://127.0.0.1:{site.server_port}/'
config = work / 'config'
(config / 'obsidian').mkdir(parents=True)
(config / 'obsidian/obsidian.json').write_text(json.dumps({'vaults': {'a1b2c3d4e5f60718': {'path': str(vault), 'ts': 1, 'open': True}}}))
app = subprocess.Popen([sys.argv[1], '--no-sandbox', '--remote-debugging-port=9222'], env=dict(os.environ, XDG_CONFIG_HOME=str(config)))
out = ROOT / 'shots'
out.mkdir(exist_ok=True)
try:
    with sync_playwright() as pw:
        for _ in range(40):
            try:
                browser = pw.chromium.connect_over_cdp('http://127.0.0.1:9222')
                break
            except Exception:
                time.sleep(1)
        page = next(p for p in browser.contexts[0].pages if 'obsidian' in p.url)
        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.wait_for_function('window.app && app.workspace && app.workspace.layoutReady', timeout=60000)
        page.evaluate("async () => { await app.plugins.setEnable(true); await app.plugins.enablePlugin('launch-readiness'); }")
        page.wait_for_timeout(1500)
        page.keyboard.press('Escape')
        assert page.evaluate("!!app.plugins.plugins['launch-readiness']"), 'plugin is not on'

        page.evaluate("app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath('Launch/Plan.md'))")
        page.wait_for_timeout(1000)

        def check(address):
            page.evaluate("app.commands.executeCommandById('launch-readiness:check')")
            box = page.locator('.modal input[type=text]')
            box.wait_for()
            was = box.input_value()
            page.screenshot(path=str(out / '1-ask.png'))
            if address:
                box.fill(address)
            before = page.evaluate('app.workspace.getActiveFile().path')
            box.press('Enter')
            page.wait_for_function("(was) => app.workspace.getActiveFile() && app.workspace.getActiveFile().path !== was", arg=before, timeout=60000)
            page.wait_for_timeout(1500)
            return was, page.evaluate('app.workspace.getActiveFile().path'), page.evaluate('app.vault.read(app.workspace.getActiveFile())')

        was, path, text = check(HOME)
        print(path)
        print(text)
        assert was == '' and path.startswith('Launch/Launch check 127.0.0.1 '), path
        for words in ("- [ ] **title**: still a default", '- [ ] **open to search engines**: noindex is set', '- [ ] **share picture**', '- [ ] **left over from a template**: lorem ipsum', f'{HOME}gone', '## Fine'):
            assert words in text, words
        page.evaluate("async () => { const l = app.workspace.getLeaf(false); const s = l.getViewState(); s.state.mode = 'preview'; await l.setViewState(s); }")
        page.wait_for_timeout(1500)
        page.screenshot(path=str(out / '2-note.png'))

        # From the note itself: its page is filled in, and nothing is written over.
        was, second, _ = check('')
        assert was == HOME and second != path and '(2)' in second, (was, second)

        # Nobody there: said in the note, and not held against the page.
        _, _, text = check('http://127.0.0.1:1/')
        assert "couldn't be read from here" in text and '- [ ]' not in text, text

        print('errors', errors[:5])
        assert not [e for e in errors if 'launch-readiness' in e]
        print('all fine')
finally:
    app.kill()
