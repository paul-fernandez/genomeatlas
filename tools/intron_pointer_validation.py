#!/usr/bin/env python3
"""Pointer-driven intron hitbox checks against a running local Genome Atlas."""
import base64
import json
import math
import os
import socket
import struct
import time
import urllib.request

CDP_PORT = int(os.environ.get("GENOME_ATLAS_CDP_PORT", "9223"))
WEB_PORT = int(os.environ.get("GENOME_ATLAS_WEB_PORT", "8000"))


class CDP:
    def __init__(self, url):
        from urllib.parse import urlparse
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
        if len(data) < 126:
            head = bytes((0x81, 0x80 | len(data)))
        else:
            head = bytes((0x81, 0x80 | 126)) + struct.pack("!H", len(data))
        self.sock.sendall(head + mask + bytes(value ^ mask[i % 4] for i, value in enumerate(data)))
        while True:
            head = self.sock.recv(2)
            size = head[1] & 127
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

    def pointer(self, kind, x, y):
        params = {"type": kind, "x": x, "y": y}
        if kind == "mouseMoved":
            params.update({"button": "none", "buttons": 0})
        else:
            params.update({"button": "left", "clickCount": 1})
        self.call("Input.dispatchMouseEvent", params)

    def screenshot(self, path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        data = self.call("Page.captureScreenshot", {"format": "png", "fromSurface": True}).get("data")
        with open(path, "wb") as handle:
            handle.write(base64.b64decode(data))


targets = json.load(urllib.request.urlopen(f"http://127.0.0.1:{CDP_PORT}/json", timeout=5))
app_url = f"http://127.0.0.1:{WEB_PORT}/"
page = next((item for item in targets if item.get("type") == "page" and f"127.0.0.1:{WEB_PORT}" in item.get("url", "")), None)
if page is None:
    request = urllib.request.Request(f"http://127.0.0.1:{CDP_PORT}/json/new?{app_url}", method="PUT")
    page = json.load(urllib.request.urlopen(request, timeout=5))
cdp = CDP(page["webSocketDebuggerUrl"])
cdp.call("Page.enable")
cdp.call("Runtime.enable")
cdp.call("Page.bringToFront")
cdp.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": 2, "y": 2, "button": "left", "clickCount": 1})
cdp.call("Page.navigate", {"url": app_url})

def wait_for(predicate, timeout=25, message="condition"):
    until = time.time() + timeout
    while time.time() < until:
        value = cdp.evaluate(predicate)
        if value:
            return value
        time.sleep(.12)
    raise AssertionError(f"timed out waiting for {message}")


wait_for("window.genomeAtlas?.getState().assembly", message="viewer ready")
cdp.call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
cdp.evaluate("window.__atlasCopyCount=0;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__atlasCopied=value;window.__atlasCopyCount++}}})")
cdp.evaluate("window.__testPointerEvents=[];for(const type of ['pointermove','pointerdown','pointerup'])document.querySelector('#atlas').addEventListener(type,e=>window.__testPointerEvents.push({type,button:e.button,buttons:e.buttons,x:e.clientX,y:e.clientY}),true)")
reports = []

for symbol in ("LPAR1", "MBNL1", "BRCA1"):
    cdp.evaluate(f"(()=>{{const s=document.querySelector('#search');s.value={json.dumps(symbol)};s.dispatchEvent(new Event('input',{{bubbles:true}}))}})()")
    wait_for(f"[...document.querySelectorAll('#results .result')].some(r=>r.textContent.trim().startsWith({json.dumps(symbol)}))", message=f"{symbol} search result")
    cdp.evaluate(f"[...document.querySelectorAll('#results .result')].find(r=>r.textContent.trim().startsWith({json.dumps(symbol)}))?.click()")
    wait_for(f"window.genomeAtlas.getState().selectedGene?.symbol==={json.dumps(symbol)}", message=f"{symbol} focus")
    wait_for("window.genomeAtlas.getState().viewpoint==='transcripts'", message=f"{symbol} transcript camera settle")
    gene = cdp.evaluate("window.genomeAtlas.getState().selectedGene")
    for viewpoint in ("neighborhood", "transcripts", "sequence"):
        if viewpoint == "sequence":
            # Zoom into the real intron under the cursor. Selecting Sequence from
            # the menu centers a coding region and can leave that intron offscreen.
            current_hits = cdp.evaluate("window.genomeAtlas.getUnifiedFeatureHits().filter(h=>h.feature[0]==='i'&&h.feature[3]===window.genomeAtlas.getState().selectedGene.id&&h.path&&h.halfHeight===13)")
            zoom_target = max(current_hits, key=lambda hit: math.hypot(hit["path"][1]["x"]-hit["path"][0]["x"], hit["path"][1]["y"]-hit["path"][0]["y"]), default=None)
            assert zoom_target, f"{symbol} had no intron under the camera before nucleotide zoom"
            a, b = zoom_target["path"]
            x = a["x"] + (b["x"] - a["x"]) * .5
            y = a["y"] + (b["y"] - a["y"]) * .5
            rect = cdp.evaluate("(()=>{const r=document.querySelector('#atlas').getBoundingClientRect();return {left:r.left,top:r.top}})()")
            for _ in range(48):
                cdp.call("Input.dispatchMouseEvent", {"type":"mouseWheel","x":rect["left"]+x,"y":rect["top"]+y,"deltaY":-120,"deltaX":0})
            wait_for("window.genomeAtlas.getState().viewpoint==='sequence'", timeout=12, message=f"{symbol} nucleotide zoom at intron")
        else:
            cdp.evaluate(f"(()=>{{const v=document.querySelector('#viewpoint');v.value={json.dumps(viewpoint)};v.dispatchEvent(new Event('change',{{bubbles:true}}))}})()")
        wait_for(f"window.genomeAtlas.getState().viewpoint==={json.dumps(viewpoint)}", message=f"{symbol} {viewpoint} viewpoint")
        # Wait for architecture hits to be repainted after camera animation.
        wait_for("window.genomeAtlas.getUnifiedFeatureHits().some(h=>h.feature[0]==='i'&&h.feature[3]===window.genomeAtlas.getState().selectedGene.id&&h.halfHeight===13)", timeout=20, message=f"{symbol} {viewpoint} intron annotations")
        time.sleep(.85)
        hits = cdp.evaluate("window.genomeAtlas.getUnifiedFeatureHits().filter(h=>h.feature[0]==='i'&&h.feature[3]===window.genomeAtlas.getState().selectedGene.id&&h.path&&h.halfHeight===13).map(h=>({...h,span:Math.hypot(h.path[1].x-h.path[0].x,h.path[1].y-h.path[0].y)})).filter(h=>h.span>36)")
        target = min(hits, key=lambda hit: hit["span"], default=None)
        assert target, f"{symbol} {viewpoint} exposed no 26px intron target"
        rect = cdp.evaluate("(()=>{const r=document.querySelector('#atlas').getBoundingClientRect();return {left:r.left,top:r.top}})()")
        a, b = target["path"]
        vx, vy = b["x"] - a["x"], b["y"] - a["y"]
        length = math.hypot(vx, vy)
        normal = (-vy / length, vx / length)
        cdp.evaluate("window.genomeAtlas.setIntronHitboxDebug(true)")
        cdp.screenshot(os.path.join(os.path.dirname(__file__), "..", "artifacts", "browser-validation", f"intron-hitbox-debug-{symbol.lower()}-{viewpoint}.png"))
        for fraction in (.025, .5, .975):
            for offset in (-12, -6, 0, 6, 12):
                point = {"x": a["x"] + vx * fraction + normal[0] * offset, "y": a["y"] + vy * fraction + normal[1] * offset}
                resolved = cdp.evaluate(f"window.genomeAtlas.hitTest({json.dumps(point)})")
                choices = resolved.get("featureChooser", []) if isinstance(resolved, dict) else [resolved] if isinstance(resolved, list) else []
                assert any(feature and feature[0] == "i" and feature[1:3] == target["feature"][1:3] for feature in choices), f"missed hitbox at {symbol}/{viewpoint}, t={fraction}, perpendicular={offset}: {resolved}"
                x, y = rect["left"] + point["x"], rect["top"] + point["y"]
                before = cdp.evaluate("window.genomeAtlas.getState().selectedInterval")
                cdp.pointer("mouseMoved", x, y)
                hover = cdp.evaluate("window.genomeAtlas.getState()")
                assert hover["selectedInterval"] == before, f"hover changed committed sequence selection: before={before} after={hover['selectedInterval']} pointer={cdp.evaluate('JSON.stringify(window.__testPointerEvents.slice(-5))')}"
                if hover["hoveredFeature"]:
                    assert hover["hoveredFeature"]["kind"] == "i", f"wrong hover feature: {hover['hoveredFeature']}"
                should_click = (fraction, offset) in ((.025, -12), (.5, 0), (.975, 12))
                if should_click:
                    cdp.pointer("mousePressed", x, y)
                    cdp.pointer("mouseReleased", x, y)
                    if isinstance(resolved, dict):
                        cdp.evaluate(f"(()=>{{const b=[...document.querySelectorAll('#context .result')].find(x=>x.textContent.includes('{target['feature'][1]+1:,}–{target['feature'][2]:,}'));b?.click()}})()")
                    selected = cdp.evaluate("window.genomeAtlas.getState()")
                    assert selected["selectedInterval"] and selected["selectedInterval"]["featureType"] == "i" and selected["selectedInterval"]["start"] == target["feature"][1] and selected["selectedInterval"]["end"] == target["feature"][2], f"click failed exact interval: {selected['selectedInterval']} target={target['feature'][1:3]} point={point} events={cdp.evaluate('JSON.stringify(window.__testPointerEvents.slice(-4))')} element={cdp.evaluate(f'document.elementFromPoint({x},{y})?.id')} hit={cdp.evaluate(f'JSON.stringify(window.genomeAtlas.hitTest({json.dumps(point)}))')}"
                    assert not selected["drawerOpen"], "intron click opened gene information drawer"
                    wait_for(f"document.querySelector('#context')?.innerText.includes('{target['feature'][1]+1:,}–{target['feature'][2]:,}')", timeout=10, message="matching intron sequence properties")
        cdp.evaluate("window.genomeAtlas.setIntronHitboxDebug(false)")
        wait_for("Boolean(document.querySelector('#context [data-copy=forward]'))", message="sequence properties panel")
        cdp.evaluate("window.__atlasCopied=null;document.querySelector('#context details').open=true")
        copy_rect = cdp.evaluate("(()=>{const r=document.querySelector('#context .intron-copy-actions [data-copy=forward]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()")
        cdp.evaluate("window.__atlasButtonClicked=false;document.querySelector('#context .intron-copy-actions [data-copy=forward]').addEventListener('click',()=>window.__atlasButtonClicked=true)")
        cdp.pointer("mouseMoved", copy_rect["x"], copy_rect["y"])
        cdp.pointer("mousePressed", copy_rect["x"], copy_rect["y"])
        cdp.pointer("mouseReleased", copy_rect["x"], copy_rect["y"])
        try:
            copied = wait_for("window.__atlasCopied", timeout=30, message="copied intron sequence")
        except AssertionError as error:
            diagnostics = cdp.evaluate("JSON.stringify({context:document.querySelector('#context')?.innerText,style:(()=>{const c=document.querySelector('#context'),s=getComputedStyle(c);return {class:c.className,inline:c.getAttribute('style'),z:s.zIndex,position:s.position,pointer:s.pointerEvents,transform:s.transform}})(),canvas:(()=>{const s=getComputedStyle(document.querySelector('#atlas'));return {z:s.zIndex,position:s.position,transform:s.transform}})(),button:document.querySelector('#context [data-copy=forward]')?.outerHTML,rect:(()=>{const r=document.querySelector('#context [data-copy=forward]')?.getBoundingClientRect();return r&&[r.x,r.y,r.width,r.height]})(),stack:(()=>{const r=document.querySelector('#context .intron-copy-actions [data-copy=forward]').getBoundingClientRect();return document.elementsFromPoint(r.x+r.width/2,r.y+r.height/2).slice(0,5).map(e=>[e.tagName,e.id,e.className,getComputedStyle(e).zIndex])})(),buttonClicked:window.__atlasButtonClicked,clipboard:typeof navigator.clipboard?.writeText,copyCount:window.__atlasCopyCount,selected:window.genomeAtlas.getState().selectedInterval})")
            raise AssertionError(f"{error}; copy diagnostics={diagnostics}")
        assert len(copied) == target["feature"][2] - target["feature"][1], f"copy returned {len(copied)} bases for {target['feature'][2]-target['feature'][1]} bp"
        copy_count = cdp.evaluate("window.__atlasCopyCount")
        reverse_rect = cdp.evaluate("(()=>{const r=document.querySelector('#context .intron-copy-actions [data-copy=reverse]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()")
        cdp.pointer("mouseMoved", reverse_rect["x"], reverse_rect["y"])
        cdp.pointer("mousePressed", reverse_rect["x"], reverse_rect["y"])
        cdp.pointer("mouseReleased", reverse_rect["x"], reverse_rect["y"])
        wait_for(f"window.__atlasCopyCount>{copy_count}", timeout=30, message="copied intron reverse complement")
        reverse_copied = cdp.evaluate("window.__atlasCopied")
        expected_reverse = copied.translate(str.maketrans("ACGTN", "TGCAN"))[::-1]
        assert reverse_copied == expected_reverse, f"reverse complement mismatch for {symbol}/{viewpoint}"
        report = {"gene": symbol, "strand": target["feature"][7], "viewpoint": viewpoint, "interval": target["feature"][1:3], "verticalBandPx": 26, "pointerChecks": 15, "retained": target["retained"], "retainedIntronHitCount": sum(1 for hit in hits if hit["retained"]), "overlappingIntronIntervalCount": len({(hit["feature"][1], hit["feature"][2]) for hit in hits}), "copyBases": len(copied), "reverseComplement": "PASS"}
        reports.append(report)
        print("INTRON POINTER PASS", json.dumps(report))

print("INTRON POINTER GRID COMPLETE", json.dumps(reports))
