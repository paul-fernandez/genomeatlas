#!/usr/bin/env python3
"""Pointer-driven regression checks for gene navigation, drawer and feature selection."""
import base64
import json
import os
from pathlib import Path
import socket
import struct
import time
import urllib.request
from urllib.parse import urlparse

CDP_PORT = int(os.environ.get("GENOME_ATLAS_CDP_PORT", "9223"))
WEB_PORT = int(os.environ.get("GENOME_ATLAS_WEB_PORT", "8001"))


class CDP:
    def __init__(self, url):
        parsed = urlparse(url)
        self.sock = socket.create_connection((parsed.hostname, parsed.port), timeout=10)
        self.sock.settimeout(60)
        key = base64.b64encode(os.urandom(16)).decode()
        self.sock.sendall((f"GET {parsed.path} HTTP/1.1\r\nHost: {parsed.netloc}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
        if not self.sock.recv(4096).startswith(b"HTTP/1.1 101"):
            raise RuntimeError("Chrome DevTools websocket did not upgrade")
        self.ident = 0

    def call(self, method, params=None):
        self.ident += 1
        ident = self.ident
        data = json.dumps({"id": ident, "method": method, "params": params or {}}).encode()
        mask = os.urandom(4)
        head = bytes((0x81, 0x80 | len(data))) if len(data) < 126 else bytes((0x81, 0x80 | 126)) + struct.pack("!H", len(data))
        self.sock.sendall(head + mask + bytes(value ^ mask[i % 4] for i, value in enumerate(data)))
        while True:
            frame = self.sock.recv(2)
            size = frame[1] & 127
            if size == 126:
                size = struct.unpack("!H", self.sock.recv(2))[0]
            elif size == 127:
                size = struct.unpack("!Q", self.sock.recv(8))[0]
            payload = b""
            while len(payload) < size:
                payload += self.sock.recv(size - len(payload))
            message = json.loads(payload)
            if message.get("id") == ident:
                if "error" in message:
                    raise RuntimeError(message["error"])
                return message.get("result", {})

    def evaluate(self, source):
        result = self.call("Runtime.evaluate", {"expression": source, "awaitPromise": True, "returnByValue": True, "userGesture": True})
        if result.get("exceptionDetails"):
            raise RuntimeError(result["exceptionDetails"])
        return result.get("result", {}).get("value")

    def pointer(self, kind, x, y, button="left"):
        params = {"type": kind, "x": x, "y": y, "button": button, "clickCount": 1}
        if kind == "mouseMoved":
            params.update({"button": "none", "buttons": 0})
        self.call("Input.dispatchMouseEvent", params)


targets = json.load(urllib.request.urlopen(f"http://127.0.0.1:{CDP_PORT}/json", timeout=5))
url = f"http://127.0.0.1:{WEB_PORT}/"
page = next((item for item in targets if item.get("type") == "page" and url in item.get("url", "")), None)
if page is None:
    page = json.load(urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{CDP_PORT}/json/new?{url}", method="PUT"), timeout=5))
cdp = CDP(page["webSocketDebuggerUrl"])
cdp.call("Page.enable"); cdp.call("Runtime.enable"); cdp.call("Network.enable"); cdp.call("Network.setCacheDisabled", {"cacheDisabled": True}); cdp.call("Page.bringToFront")


def wait_for(expression, timeout=30, label="condition"):
    end = time.time() + timeout
    while time.time() < end:
        value = cdp.evaluate(expression)
        if value:
            return value
        time.sleep(.12)
    raise AssertionError(f"timed out waiting for {label}")


def click(x, y):
    cdp.pointer("mouseMoved", x, y)
    cdp.pointer("mousePressed", x, y)
    cdp.pointer("mouseReleased", x, y)


def click_element(selector):
    rect = cdp.evaluate(f"(()=>{{const r=document.querySelector({json.dumps(selector)}).getBoundingClientRect();return {{x:r.left+r.width/2,y:r.top+r.height/2}}}})()")
    click(rect["x"], rect["y"])


wait_for("window.genomeAtlas?.getState().assembly", label="viewer ready")
results = []

cdp.evaluate("window.genomeAtlas.setIntronHitboxDebug(true);window.__interactionEvents=[];for(const t of ['pointerdown','pointerup'])document.querySelector('#atlas').addEventListener(t,e=>{const r=document.querySelector('#atlas').getBoundingClientRect(),p={x:e.clientX-r.left,y:e.clientY-r.top};window.__interactionEvents.push({t,p,hit:window.genomeAtlas.hitTest(p)})},true)")
for symbol in os.environ.get("GENOME_ATLAS_SYMBOLS", "MBNL1,GSN,PARP8,KIF1C,KIF3A,KCNH3,BRCA1,LPAR1").split(","):
    cdp.evaluate("document.querySelector('#reset').click();window.__interactionEvents=[]")
    search = cdp.evaluate("(()=>{const r=document.querySelector('#search').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()")
    click(search["x"], search["y"])
    cdp.evaluate("document.querySelector('#search').value=''")
    cdp.call("Input.insertText", {"text": symbol})
    wait_for(f"[...document.querySelectorAll('#results .result')].some(r=>r.textContent.trim().startsWith({json.dumps(symbol)}))", label=f"{symbol} search result")
    cdp.call("Input.dispatchKeyEvent", {"type": "keyDown", "key": "Enter", "code": "Enter"})
    cdp.call("Input.dispatchKeyEvent", {"type": "keyUp", "key": "Enter", "code": "Enter"})
    wait_for(f"window.genomeAtlas.getState().selectedGene?.symbol==={json.dumps(symbol)}", label=f"{symbol} search navigation")
    assert not cdp.evaluate("window.genomeAtlas.getState().drawerOpen"), f"search opened drawer for {symbol}"

    cdp.evaluate("(()=>{const v=document.querySelector('#viewpoint');v.value='chromosome';v.dispatchEvent(new Event('change',{bubbles:true}))})()")
    wait_for("(()=>{const s=window.genomeAtlas.getState();return s.viewpoint==='chromosome'&&s.visibleInterval.end-s.visibleInterval.start>50_000_000})()", timeout=15, label=f"{symbol} chromosome camera range")
    prior = None
    stable = 0
    for _ in range(30):
        camera = cdp.evaluate("(()=>{const s=window.genomeAtlas.getState();return [s.cameraCenterX,s.zoomLevel,s.visibleInterval.start,s.visibleInterval.end]})()")
        if prior and max(abs(a-b) / max(1, abs(a), abs(b)) for a, b in zip(camera, prior)) < 1e-5:
            stable += 1
            if stable >= 3: break
        else: stable = 0
        prior = camera
        time.sleep(.12)
    assert stable >= 3, f"{symbol} chromosome camera did not settle: {camera}"
    fit = cdp.evaluate("(()=>{const s=window.genomeAtlas.getState(),r=document.querySelector('#atlas').getBoundingClientRect();return {ratio:s.pixelsPerBase*s.chromosomeLength/r.height,labels:window.genomeAtlas.getGeneLabelHits(),rect:r.toJSON()}})()")
    assert .75 <= fit["ratio"] <= .85, f"{symbol} chromosome fit outside 75–85%: {fit['ratio']:.3f}"
    screenshot = cdp.call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})
    Path(f"artifacts/browser-validation/chromosome-restored-{symbol.lower()}.png").write_bytes(base64.b64decode(screenshot["data"]))
    columns = sorted({hit["column"] for hit in fit["labels"]})
    print("CHROMOSOME FIT AND LABELS", symbol, json.dumps({"heightRatio": round(fit["ratio"], 3), "visibleLabels": len(fit["labels"]), "columns": columns}), flush=True)
    point = wait_for(f"(()=>{{const g=window.genomeAtlas.getState().selectedGene?.symbol,h=window.genomeAtlas.getGeneLabelHits().find(x=>x.gene===g);if(!h)return null;return {{x:(h.left+h.right)/2,y:(h.top+h.bottom)/2}}}})()", label=f"{symbol} chromosome gene label")
    canvas = cdp.evaluate("document.querySelector('#atlas').getBoundingClientRect().toJSON()")
    before_hit = cdp.evaluate(f"window.genomeAtlas.hitTest({json.dumps(point)})")
    overlaps = cdp.evaluate(f"(()=>{{const p={json.dumps(point)};return window.genomeAtlas.getGeneLabelHits().filter(h=>p.x>=h.left&&p.x<=h.right&&p.y>=h.top&&p.y<=h.bottom)}})()")
    print("GENE CLICK TARGET", symbol, json.dumps({"point":point,"hit":before_hit,"overlappingLabels":overlaps}), flush=True)
    click(canvas["left"] + point["x"], canvas["top"] + point["y"])
    absolute_x, absolute_y = canvas["left"] + point["x"], canvas["top"] + point["y"]
    print("GENE CLICK DEBUG", symbol, json.dumps({"absolute": [absolute_x, absolute_y], "rect": cdp.evaluate("document.querySelector('#atlas').getBoundingClientRect().toJSON()"), "element": cdp.evaluate(f"(()=>{{const e=document.elementFromPoint({absolute_x},{absolute_y});return e?{{id:e.id,tag:e.tagName,className:e.className}}:null}})()"), "state": cdp.evaluate("(()=>{const s=window.genomeAtlas.getState();return {selected:s.selectedGene?.symbol,drawer:s.drawerOpen,drawerGene:s.drawerGene,view:s.viewpoint,center:s.cameraCenterX,interval:s.visibleInterval}})()"), "events": cdp.evaluate("window.__interactionEvents")}), flush=True)
    wait_for(f"window.genomeAtlas.getState().drawerOpen&&window.genomeAtlas.getState().drawerGene==={json.dumps(symbol)}", label=f"{symbol} click drawer")
    wait_for(f"(()=>{{const s=window.genomeAtlas.getState(),g=s.selectedGene;return s.viewpoint==='transcripts'&&Math.abs(s.cameraCenterX-(g.start+g.end)/2)<Math.max(10000,(g.end-g.start)*.01)}})()", timeout=15, label=f"{symbol} architecture camera centering")
    state = cdp.evaluate("window.genomeAtlas.getState()")
    assert state["viewpoint"] == "transcripts", f"gene click did not navigate to transcript architecture: {symbol}: {state['viewpoint']}"
    interval = state["visibleInterval"]
    gene = cdp.evaluate("window.genomeAtlas.getState().selectedGene")
    center_error = abs((interval["start"] + interval["end"]) / 2 - (gene["start"] + gene["end"]) / 2)
    assert center_error < max(10_000, (interval["end"] - interval["start"]) * .08), f"{symbol} architecture not centered: error={center_error}"
    drawer_rect = cdp.evaluate("document.querySelector('#gene-drawer').getBoundingClientRect().toJSON()")
    canvas_rect = cdp.evaluate("document.querySelector('#atlas').getBoundingClientRect().toJSON()")
    assert abs(canvas_rect["top"] - drawer_rect["bottom"]) < 2, f"{symbol} camera viewport not measured below drawer"

    before_zoom = state["zoomLevel"]
    wait_for(f"window.genomeAtlas.getGeneSpanHits().some(h=>h.gene==={json.dumps(symbol)})", label=f"{symbol} gene span after drawer resize")
    span = cdp.evaluate(f"window.genomeAtlas.getGeneSpanHits().find(h=>h.gene==={json.dumps(symbol)})")
    assert span, f"{symbol} missing gene bar at transcript view"
    click(canvas_rect["left"] + (span["a"]["x"] + span["b"]["x"]) / 2, canvas_rect["top"] + (span["a"]["y"] + span["b"]["y"]) / 2)
    wait_for(f"window.genomeAtlas.getState().drawerOpen&&window.genomeAtlas.getState().drawerGene==={json.dumps(symbol)}", label=f"{symbol} transcript gene bar")
    assert abs(cdp.evaluate("window.genomeAtlas.getState().zoomLevel") - before_zoom) < .02, f"{symbol} gene bar changed transcript zoom"

    hits = cdp.evaluate(f"window.genomeAtlas.getUnifiedFeatureHits().filter(h=>h.feature[3]===window.genomeAtlas.getState().selectedGene.id&&['e','i'].includes(h.feature[0])&&(h.segment||h.path))")
    def select_rendered_feature(hit, kind):
        expected = hit["feature"]
        path = hit.get("path") or hit.get("segment")
        point = {"x": (path[0]["x"] + path[1]["x"]) / 2, "y": (path[0]["y"] + path[1]["y"]) / 2}
        cdp.evaluate("document.querySelector('#context').classList.remove('show')")
        rect = cdp.evaluate("document.querySelector('#atlas').getBoundingClientRect().toJSON()")
        click(rect["left"] + point["x"], rect["top"] + point["y"])
        condition = f"(()=>{{const s=window.genomeAtlas.getState().selectedInterval;return s?.featureType==={json.dumps(kind)}&&s.start==={expected[1]}&&s.end==={expected[2]}&&!window.genomeAtlas.getState().drawerOpen}})()"
        if not cdp.evaluate(condition):
            row = cdp.evaluate(f"(()=>{{const a={json.dumps(f'{expected[1]+1:,}')},b={json.dumps(f'{expected[2]:,}')},e=[...document.querySelectorAll('#context .result')].find(x=>x.textContent.includes(a)&&x.textContent.includes(b));if(!e)return null;const r=e.getBoundingClientRect();return {{x:r.left+r.width/2,y:r.top+r.height/2}}}})()")
            if row:
                click(row["x"], row["y"])
        if not cdp.evaluate(condition):
            print("FEATURE RESOLUTION DEBUG", symbol, kind, json.dumps({"expected":expected,"point":point,"hit":cdp.evaluate(f"window.genomeAtlas.hitTest({json.dumps(point)})"),"state":cdp.evaluate("window.genomeAtlas.getState()"),"context":cdp.evaluate("document.querySelector('#context').innerText")}), flush=True)
        wait_for(condition, label=f"{symbol} {kind} mouse selection and interval chooser")
        return expected

    intron_hit = next((hit for hit in hits if hit["feature"][0] == "i" and hit.get("path")), None)
    exon_hit = next((hit for hit in hits if hit["feature"][0] == "e" and hit.get("segment")), None)
    if intron_hit:
        select_rendered_feature(intron_hit, "i")
        direct_actions = cdp.evaluate("Boolean(document.querySelector('#context .intron-copy-actions [data-copy=forward]')&&document.querySelector('#context .intron-copy-actions [data-copy=reverse]'))")
        assert direct_actions, f"{symbol} intron actions not visible immediately"
    if exon_hit:
        hits = cdp.evaluate(f"window.genomeAtlas.getUnifiedFeatureHits().filter(h=>h.feature[3]===window.genomeAtlas.getState().selectedGene.id&&h.feature[0]==='e'&&h.segment)")
        exon_hit = hits[0] if hits else exon_hit
        select_rendered_feature(exon_hit, "e")
        expected_interval = cdp.evaluate("window.genomeAtlas.getState().selectedInterval")
        for viewpoint in ("sequence", "transcripts", "neighborhood"):
            cdp.evaluate(f"(()=>{{const v=document.querySelector('#viewpoint');v.value={json.dumps(viewpoint)};v.dispatchEvent(new Event('change',{{bubbles:true}}))}})()")
            time.sleep(.38)
            retained = cdp.evaluate("window.genomeAtlas.getState().selectedInterval")
            assert retained and retained["start"] == expected_interval["start"] and retained["end"] == expected_interval["end"], f"{symbol} selection lost while navigating to {viewpoint}: {retained}"
            if viewpoint == "sequence":
                rect = cdp.evaluate("document.querySelector('#atlas').getBoundingClientRect().toJSON()")
                x, y = rect["left"] + rect["width"] * .88, rect["top"] + rect["height"] * .12
                cdp.pointer("mouseMoved", x, y); cdp.pointer("mousePressed", x, y); cdp.pointer("mouseMoved", x + 28, y + 8); cdp.pointer("mouseReleased", x + 28, y + 8)
                after_pan = cdp.evaluate("({s:window.genomeAtlas.getState(),properties:document.querySelector('#context').classList.contains('show')})")
                assert after_pan["s"]["selectedInterval"]["start"] == expected_interval["start"] and after_pan["s"]["selectedInterval"]["end"] == expected_interval["end"], f"{symbol} selection changed during panning"
                assert after_pan["properties"], f"{symbol} sequence properties closed during panning"
                screenshot = cdp.call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})
                Path(f"artifacts/browser-validation/selection-persistent-{symbol.lower()}.png").write_bytes(base64.b64decode(screenshot["data"]))
        # Leave molecular views through an explicit chromosome zoom-out; both
        # the committed feature and sequence-properties panel should clear.
        cdp.evaluate("(()=>{const v=document.querySelector('#viewpoint');v.value='chromosome';v.dispatchEvent(new Event('change',{bubbles:true}))})()")
        wait_for("!window.genomeAtlas.getState().selectedInterval&&!window.genomeAtlas.getState().selectedFeature&&!document.querySelector('#context').classList.contains('show')", label=f"{symbol} molecular selection clear at chromosome scale")

    # Reopen deliberately, then prove wheel/pan do not dismiss; a stationary
    # empty-canvas click does.
    state = cdp.evaluate("window.genomeAtlas.getState()")
    if not state["drawerOpen"]:
        time.sleep(.4)  # Let the chromosome transition finish before targeting rendered text.
        label = wait_for(f"window.genomeAtlas.getGeneLabelHits().find(h=>h.gene==={json.dumps(symbol)})", label=f"{symbol} label after zoom-out")
        rect = cdp.evaluate("document.querySelector('#atlas').getBoundingClientRect().toJSON()")
        click(rect["left"] + (label["left"] + label["right"]) / 2, rect["top"] + (label["top"] + label["bottom"]) / 2)
        wait_for("window.genomeAtlas.getState().drawerOpen", label=f"{symbol} drawer reopen")
    rect = cdp.evaluate("document.querySelector('#atlas').getBoundingClientRect().toJSON()")
    cdp.call("Input.dispatchMouseEvent", {"type": "mouseWheel", "x": rect["left"] + rect["width"] / 2, "y": rect["top"] + rect["height"] / 2, "deltaY": -80, "deltaX": 0})
    assert cdp.evaluate("window.genomeAtlas.getState().drawerOpen"), f"wheel unexpectedly dismissed {symbol} drawer"
    x, y = rect["left"] + rect["width"] * .84, rect["top"] + rect["height"] * .82
    cdp.pointer("mouseMoved", x, y); cdp.pointer("mousePressed", x, y); cdp.pointer("mouseMoved", x + 24, y + 12); cdp.pointer("mouseReleased", x + 24, y + 12)
    assert cdp.evaluate("window.genomeAtlas.getState().drawerOpen"), f"pan unexpectedly dismissed {symbol} drawer"
    empty = wait_for("(()=>{const c=document.querySelector('#atlas'),r=c.getBoundingClientRect();for(let fy=.12;fy<.96;fy+=.08)for(let fx=.08;fx<.94;fx+=.08){const p={x:r.width*fx,y:r.height*fy};if(document.elementFromPoint(r.left+p.x,r.top+p.y)===c&&window.genomeAtlas.hitTest(p)===null)return {x:r.left+p.x,y:r.top+p.y}}return null})()", label=f"{symbol} empty canvas target")
    click(empty["x"], empty["y"])
    wait_for("!window.genomeAtlas.getState().drawerOpen", label=f"{symbol} empty canvas dismiss")
    results.append({"gene": symbol, "searchDrawerClosed": True, "geneNameNavigation": "PASS", "drawerViewportCentering": "PASS", "featureSelection": "PASS" if intron_hit and exon_hit else "PARTIAL" if intron_hit or exon_hit else "NOT TESTED", "wheelAndPanKeepDrawerOpen": True, "emptyClickCloses": True})
    print("GENE INTERACTION PASS", json.dumps(results[-1]), flush=True)

print("INTERACTION REGRESSION GRID COMPLETE", json.dumps(results))
