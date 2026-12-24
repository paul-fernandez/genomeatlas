#!/usr/bin/env python3
"""Small dependency-free CDP smoke check for a running local Genome Atlas."""
import base64
import json
import os
import socket
import struct
import time
import urllib.request

PORT = int(os.environ.get("GENOME_ATLAS_CDP_PORT", "9223"))
OUT = os.path.join(os.path.dirname(__file__), "..", "artifacts", "browser-validation")


class CDP:
    def __init__(self, url):
        from urllib.parse import urlparse
        parsed = urlparse(url)
        self.sock = socket.create_connection((parsed.hostname, parsed.port), timeout=10)
        key = base64.b64encode(os.urandom(16)).decode()
        self.sock.sendall((f"GET {parsed.path} HTTP/1.1\r\nHost: {parsed.netloc}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
        response = self.sock.recv(4096)
        if not response.startswith(b"HTTP/1.1 101"):
            raise RuntimeError(response.decode(errors="replace"))
        self.ident = 0

    def send(self, value):
        data = json.dumps(value).encode(); mask = os.urandom(4); size = len(data)
        head = bytes([0x81, 0x80 | size]) if size < 126 else bytes([0x81, 0x80 | 126]) + struct.pack("!H", size)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
        self.sock.sendall(head + mask + masked)

    def receive(self):
        head = self.sock.recv(2)
        if not head: raise RuntimeError("Chrome closed CDP socket")
        size = head[1] & 127
        if size == 126: size = struct.unpack("!H", self.sock.recv(2))[0]
        elif size == 127: size = struct.unpack("!Q", self.sock.recv(8))[0]
        mask = self.sock.recv(4) if head[1] & 128 else None
        data = b""
        while len(data) < size: data += self.sock.recv(size - len(data))
        if mask: data = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
        return json.loads(data)

    def call(self, method, params=None):
        self.ident += 1; ident = self.ident
        self.send({"id": ident, "method": method, "params": params or {}})
        while True:
            msg = self.receive()
            if msg.get("id") == ident:
                if "error" in msg: raise RuntimeError(msg["error"])
                return msg.get("result", {})

    def evaluate(self, expression):
        result = self.call("Runtime.evaluate", {"expression": expression, "awaitPromise": True, "returnByValue": True, "userGesture": True})
        return result.get("result", {}).get("value")

    def screenshot(self, name):
        image = self.call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
        os.makedirs(OUT, exist_ok=True)
        with open(os.path.join(OUT, name), "wb") as handle: handle.write(base64.b64decode(image))


targets = json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json", timeout=5))
page = next(item for item in targets if item.get("type") == "page" and "127.0.0.1:8013" in item.get("url", ""))
cdp = CDP(page["webSocketDebuggerUrl"])
cdp.call("Page.enable"); cdp.call("Runtime.enable")
cdp.call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
cdp.call("Page.navigate", {"url": page["url"]})
time.sleep(2)
print("initial", cdp.evaluate("JSON.stringify({title:document.title,chromosomes:document.querySelector('#state').textContent,view:document.querySelector('#viewpoint').value})"))
controls = json.loads(cdp.evaluate("JSON.stringify((()=>{const v=document.querySelector('#viewpoint').getBoundingClientRect(),l=document.querySelector('#legend').getBoundingClientRect(),m=document.querySelector('.minimap');return {viewRight:v.right,viewBottom:v.bottom,expectedRight:innerWidth-16,expectedBottom:innerHeight-16,miniDisplay:getComputedStyle(m).display,miniTop:m.getBoundingClientRect().top,legendBottom:l.bottom}})())"))
assert abs(controls["viewRight"] - controls["expectedRight"]) < 2 and controls["legendBottom"] < 130 and (controls["viewBottom"] < controls["miniTop"] if controls["miniDisplay"] != "none" else abs(controls["viewBottom"] - controls["expectedBottom"]) < 2), f"viewpoint control overlaps or is misplaced: {controls}"
print("viewpoint-layout PASS", controls)
cdp.screenshot("karyotype-smoke.png")
overview_before = cdp.call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
cdp.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": 560, "y": 850, "button": "left", "clickCount": 1})
cdp.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": 880, "y": 850, "button": "left", "buttons": 1})
cdp.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": 880, "y": 850, "button": "left", "clickCount": 1})
overview_after = cdp.call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
assert overview_before == overview_after, "fitted whole-genome overview changed after blank-area drag"
print("fitted-overview-pan PASS: blank-area drag leaves overview fixed")
cdp.evaluate("document.querySelector('#layer').value='gc-content';document.querySelector('#layer').dispatchEvent(new Event('change',{bubbles:true}))")
time.sleep(.4); cdp.screenshot("gc-karyotype-smoke.png")
gc_legend = cdp.evaluate("document.querySelector('#legend').innerText")
assert "25–65" in gc_legend and "GC%" in gc_legend, f"GC scale legend missing: {gc_legend}"
print("global-GC-layer PASS", gc_legend)
cdp.evaluate("document.querySelector('#layer').value='cytobands';document.querySelector('#layer').dispatchEvent(new Event('change',{bubbles:true}))")
cdp.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": 90, "y": 200})
cdp.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": 90, "y": 200, "button": "left", "clickCount": 1})
cdp.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": 90, "y": 200, "button": "left", "clickCount": 1})
time.sleep(.1); cdp.screenshot("chromosome-transition-smoke.png")
focused_controls = json.loads(cdp.evaluate("JSON.stringify((()=>{const v=document.querySelector('#viewpoint').getBoundingClientRect(),m=document.querySelector('.minimap').getBoundingClientRect();return {viewBottom:v.bottom,miniTop:m.top,viewRight:v.right,miniRight:m.right}})())"))
assert focused_controls["viewBottom"] < focused_controls["miniTop"] and abs(focused_controls["viewRight"] - focused_controls["miniRight"]) < 2, f"focused viewpoint overlaps minimap: {focused_controls}"
print("focused-viewpoint-layout PASS", focused_controls)
cdp.call("Input.dispatchMouseEvent", {"type": "mouseWheel", "x": 720, "y": 450, "deltaX": 0, "deltaY": -140})
cdp.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": 720, "y": 450, "button": "left", "clickCount": 1})
cdp.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": 730, "y": 460, "button": "left", "buttons": 1})
cdp.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": 730, "y": 460, "button": "left", "clickCount": 1})
time.sleep(.2); cdp.screenshot("zoom-pan-smoke.png")
cdp.evaluate("document.querySelector('#reset').click()")
time.sleep(.4)
result = cdp.evaluate("""(async()=>{const s=document.querySelector('#search');s.value='MBNL1';s.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,300));document.querySelector('#results .result')?.click();await new Promise(r=>setTimeout(r,1800));return JSON.stringify({gene:document.querySelector('#context strong')?.textContent,view:document.querySelector('#viewpoint').value,context:document.querySelector('#context').innerText.slice(0,260),error:document.querySelector('#state').textContent})})()""")
print("gene-search", result)
cdp.screenshot("transcripts-smoke.png")
cdp.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": 1000, "y": 389})
cdp.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": 1000, "y": 389, "button": "left", "clickCount": 1})
cdp.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": 1000, "y": 389, "button": "left", "clickCount": 1})
time.sleep(.2)
exon_context = cdp.evaluate("JSON.stringify({title:document.querySelector('#context strong')?.textContent,detail:document.querySelector('#context .tx-title')?.textContent,gcButton:Boolean(document.querySelector('[data-gc-junction]'))})")
print("exon-selection-and-GC-profile-entry", exon_context)
if '"gcButton":true' in exon_context:
    cdp.evaluate("document.querySelector('[data-gc-junction]').click()")
    time.sleep(.4)
    print("exon-GC-profile", cdp.evaluate("document.querySelector('[data-gc-profile]')?.innerText.slice(0,300)"))
cdp.evaluate("document.querySelector('#reset').click()")
time.sleep(.3)
cdp.evaluate("document.querySelector('#search').value='MBNL1';document.querySelector('#search').dispatchEvent(new Event('input',{bubbles:true}))")
time.sleep(.25); cdp.evaluate("document.querySelector('#results .result')?.click()")
time.sleep(1.5)
cdp.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": 650, "y": 450, "button": "left", "clickCount": 1, "modifiers": 8})
cdp.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": 790, "y": 450, "button": "left", "buttons": 1, "modifiers": 8})
cdp.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": 790, "y": 450, "button": "left", "clickCount": 1, "modifiers": 8})
time.sleep(.3)
transcript_range = cdp.evaluate("document.querySelector('#context').innerText")
assert "Genomic DNA selection" in transcript_range, f"shift-drag selection failed outside sequence view: {transcript_range[:180]}"
print("transcript-range-selection PASS")
cdp.screenshot("transcript-range-selection-smoke.png")
cdp.evaluate("document.querySelector('#reset').click()")
time.sleep(.3)
cdp.evaluate("document.querySelector('#search').value='MBNL1';document.querySelector('#search').dispatchEvent(new Event('input',{bubbles:true}))")
time.sleep(.25); cdp.evaluate("document.querySelector('#results .result')?.click()")
time.sleep(1.5)
cdp.evaluate("document.querySelector('#viewpoint').value='chromosome';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}))")
time.sleep(.5); cdp.screenshot("chromosome-smoke.png")
cdp.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": 720, "y": 450})
cdp.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": 720, "y": 450, "button": "left", "clickCount": 1})
cdp.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": 720, "y": 450, "button": "left", "clickCount": 1})
print("regional-catalog", cdp.evaluate("JSON.stringify({title:document.querySelector('#context strong')?.textContent,summary:document.querySelector('#context span')?.textContent,items:document.querySelectorAll('.region-catalog .result').length})"))
cdp.evaluate("document.querySelector('#viewpoint').value='neighborhood';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}))")
time.sleep(.4); cdp.screenshot("neighborhood-smoke.png")
cdp.evaluate("document.querySelector('#layer').value='gc-content';document.querySelector('#layer').dispatchEvent(new Event('change',{bubbles:true}))")
time.sleep(1.2); cdp.screenshot("gc-neighborhood-smoke.png")
assert not cdp.evaluate("document.querySelector('#state').textContent"), "fine-resolution GC rendering showed a retrieval error"
print("neighborhood-GC PASS: visible interval loaded without an error")
cdp.evaluate("document.querySelector('#layer').value='cytobands';document.querySelector('#layer').dispatchEvent(new Event('change',{bubbles:true}))")
cdp.evaluate("document.querySelector('#viewpoint').value='transcripts';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}))")
time.sleep(.4); cdp.screenshot("transcripts-smoke.png")
cdp.evaluate("document.querySelector('#viewpoint').value='sequence';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}))")
time.sleep(1.2)
print("sequence", cdp.evaluate("JSON.stringify({view:document.querySelector('#viewpoint').value,state:document.querySelector('#state').textContent,context:document.querySelector('#context').innerText.slice(0,220)})"))
cdp.screenshot("sequence-smoke.png")
backbone_pixels = int(cdp.evaluate("(()=>{const c=document.querySelector('#atlas'),x=c.getContext('2d'),row=x.getImageData(0,Math.floor(c.clientHeight/2),c.width,1).data;let n=0;for(let i=0;i<row.length;i+=4)if(row[i]===168&&row[i+1]===241&&row[i+2]===220)n++;return n})()"))
assert backbone_pixels == 0, f"found {backbone_pixels} pixels from the removed turquoise sequence backbone"
print("sequence-backbone PASS: no turquoise spine on the nucleotide baseline")
cdp.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": 600, "y": 450, "button": "left", "clickCount": 1, "modifiers": 8})
cdp.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": 740, "y": 450, "button": "left", "buttons": 1, "modifiers": 8})
cdp.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": 740, "y": 450, "button": "left", "clickCount": 1, "modifiers": 8})
time.sleep(.35)
print("sequence-range", cdp.evaluate("JSON.stringify({title:document.querySelector('#context strong')?.textContent,selection:document.querySelector('#context span')?.textContent,refine:document.querySelectorAll('[data-refine]').length})"))
cdp.evaluate("document.querySelector('[data-refine=start]')?.click()")
time.sleep(.35)
print("start-magnifier", cdp.evaluate("JSON.stringify({visible:!document.querySelector('#endpoint-magnifier')?.hidden,bases:document.querySelectorAll('.magnifier-base').length,active:document.querySelector('.endpoint-magnifier header strong')?.textContent})"))
cdp.screenshot("start-magnifier-smoke.png")
before_start = cdp.evaluate("document.querySelector('#context').innerText")
cdp.call("Input.dispatchKeyEvent", {"type": "keyDown", "key": "ArrowRight", "code": "ArrowRight"})
cdp.call("Input.dispatchKeyEvent", {"type": "keyUp", "key": "ArrowRight", "code": "ArrowRight"})
time.sleep(.15)
after_start = cdp.evaluate("document.querySelector('#context').innerText")
if before_start == after_start: raise AssertionError("ArrowRight did not refine the active start endpoint")
print("start-endpoint-keyboard", "PASS: active start endpoint changed")
start_after_refine = after_start
cdp.evaluate("document.querySelector('[data-refine=end]')?.click()")
time.sleep(.25)
print("end-magnifier", cdp.evaluate("JSON.stringify({visible:!document.querySelector('#endpoint-magnifier')?.hidden,active:document.querySelector('.endpoint-magnifier header strong')?.textContent,bases:document.querySelectorAll('.magnifier-base').length})"))
before_end = cdp.evaluate("document.querySelector('#context').innerText")
cdp.call("Input.dispatchKeyEvent", {"type": "keyDown", "key": "ArrowRight", "code": "ArrowRight"})
cdp.call("Input.dispatchKeyEvent", {"type": "keyUp", "key": "ArrowRight", "code": "ArrowRight"})
time.sleep(.15)
after_end = cdp.evaluate("document.querySelector('#context').innerText")
if before_end == after_end: raise AssertionError("ArrowRight did not refine the active end endpoint")
if after_end == start_after_refine: raise AssertionError("end endpoint refinement did not update the selected interval")
print("end-endpoint-keyboard", "PASS: active end endpoint changed independently")
cdp.evaluate("document.querySelector('[data-close]')?.click()")
cdp.evaluate("document.querySelector('#search').value='chr13:40500000-40500100';document.querySelector('#search').dispatchEvent(new Event('input',{bubbles:true}))")
time.sleep(.2); cdp.evaluate("document.querySelector('#results .result')?.click()")
time.sleep(.5); cdp.evaluate("document.querySelector('#viewpoint').value='neighborhood';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}))")
time.sleep(.5)
cdp.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": 720, "y": 450})
cdp.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": 720, "y": 450, "button": "left", "clickCount": 1})
cdp.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": 720, "y": 450, "button": "left", "clickCount": 1})
time.sleep(.1)
print("chr13-q14.11", cdp.evaluate("JSON.stringify({title:document.querySelector('#context strong')?.textContent,summary:document.querySelectorAll('#context > span')[1]?.textContent,genes:document.querySelectorAll('.region-catalog .result').length})"))
cdp.screenshot("chr13-q14.11-catalog-smoke.png")
result = cdp.evaluate("""(async()=>{const s=document.querySelector('#search');s.value='MIR8079';s.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,250));document.querySelector('#results .result')?.click();await new Promise(r=>setTimeout(r,1000));document.querySelector('#viewpoint').value='sequence';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,700));return JSON.stringify({gene:document.querySelector('#context strong')?.textContent,summary:document.querySelector('#context span')?.textContent,proteinButton:Boolean(document.querySelector('[data-copy-protein]')),frameControl:document.querySelector('[data-frames]')?.textContent})})()""")
print("MIR8079-noncoding", result)
cdp.screenshot("mir8079-sequence-smoke.png")
result = cdp.evaluate("""(async()=>{const s=document.querySelector('#search');s.value='BRCA1';s.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,250));document.querySelector('#results .result')?.click();await new Promise(r=>setTimeout(r,1200));return JSON.stringify({gene:document.querySelector('#context strong')?.textContent,view:document.querySelector('#viewpoint').value,summary:document.querySelector('#context span')?.textContent})})()""")
print("negative-strand-search", result)
cdp.screenshot("brca1-transcripts-smoke.png")
cdp.evaluate("document.querySelector('#viewpoint').value='sequence';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}))")
time.sleep(1.1)
print("BRCA1-sequence", cdp.evaluate("JSON.stringify({state:document.querySelector('#state').textContent,context:document.querySelector('#context').innerText.slice(0,220)})"))
cdp.screenshot("brca1-sequence-smoke.png")
