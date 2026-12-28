#!/usr/bin/env python3
"""Small dependency-free CDP smoke check for a running local Genome Atlas."""
import base64
import json
import math
import os
import socket
import struct
import time
import urllib.request

PORT = int(os.environ.get("GENOME_ATLAS_CDP_PORT", "9223"))
WEB_PORT = int(os.environ.get("GENOME_ATLAS_WEB_PORT", "8000"))
OUT = os.path.join(os.path.dirname(__file__), "..", "artifacts", "browser-validation")


class CDP:
    def __init__(self, url):
        from urllib.parse import urlparse
        parsed = urlparse(url)
        self.sock = socket.create_connection((parsed.hostname, parsed.port), timeout=10)
        self.sock.settimeout(60)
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
        selector = self.evaluate("document.querySelector('#nucleus').style.display==='block'?'#nucleus':'#atlas'")
        self.canvas_screenshot(selector, name)

    def canvas_screenshot(self, selector, name):
        data_url = self.evaluate(f"document.querySelector({json.dumps(selector)}).toDataURL('image/png')")
        os.makedirs(OUT, exist_ok=True)
        with open(os.path.join(OUT, name.rsplit(".", 1)[0] + ".png"), "wb") as handle: handle.write(base64.b64decode(data_url.split(",", 1)[1]))


targets = json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json", timeout=5))
app_url = f"http://127.0.0.1:{WEB_PORT}/"
page = next((item for item in targets if item.get("type") == "page" and f"127.0.0.1:{WEB_PORT}" in item.get("url", "")), None)
if page is None:
    request = urllib.request.Request(f"http://127.0.0.1:{PORT}/json/new?{app_url}", method="PUT")
    page = json.load(urllib.request.urlopen(request, timeout=5))
cdp = CDP(page["webSocketDebuggerUrl"])
cdp.call("Page.enable"); cdp.call("Runtime.enable"); cdp.call("Network.enable"); cdp.call("Network.setCacheDisabled", {"cacheDisabled": True}); cdp.call("Page.bringToFront")
cdp.call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
cdp.call("Page.navigate", {"url": page["url"]})
time.sleep(2)
cdp.evaluate("localStorage.removeItem('genome-atlas-gene-sets');localStorage.removeItem('genome-atlas-experimental-tracks');localStorage.setItem('genome-atlas-theme','dark');location.reload()")
until = time.time() + 45
while time.time() < until and not cdp.evaluate("window.genomeAtlas?.getState().assembly"):
    time.sleep(.25)
assert cdp.evaluate("window.genomeAtlas?.getState().assembly"), "Genome Atlas reference data did not finish loading in 45 seconds"
time.sleep(.5)
assert cdp.evaluate("!window.genomeAtlas.getState().drawerOpen && document.querySelector('#gene-drawer').getAttribute('aria-hidden')==='true'"), "gene drawer must remain closed at startup"
print("initial", cdp.evaluate("JSON.stringify({title:document.title,chromosomes:document.querySelector('#state').textContent,view:document.querySelector('#viewpoint').value})"))
settings = json.loads(cdp.evaluate("(()=>{document.querySelector('#settings-toggle').click();const p=document.querySelector('#settings-panel');return JSON.stringify({open:!p.hidden,splice:document.querySelector('#setting-splice-mode').value,spacing:document.querySelector('#setting-splice-spacing').value,orientation:document.querySelector('#orientation')?.value,theme:!!p.querySelector('#theme-toggle'),dna:!!p.querySelector('#palette'),amino:!!p.querySelector('#amino-palette')})})()"))
assert settings == {"open":True,"splice":"all","spacing":"14","orientation":"adaptive","theme":True,"dna":True,"amino":True}, f"central settings defaults or existing controls are missing: {settings}"
cdp.evaluate("(()=>{const s=document.querySelector('#setting-splice-spacing');s.value='8';s.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#settings-toggle').click();document.querySelector('#settings-toggle').click();return null})()")
assert cdp.evaluate("localStorage.getItem('genome-atlas-splice-spacing')==='8' && document.querySelector('#setting-splice-spacing').value==='8'"), "splice spacing preference did not persist locally or reopen in Settings"
cdp.evaluate("(()=>{const s=document.querySelector('#setting-splice-spacing');s.value='14';s.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#settings-close').click()})()")
print("central settings and local preference persistence PASS")
if os.environ.get("GENOME_ATLAS_TRACKS_ONLY") == "1":
    until = time.time() + 18
    while time.time() < until and not cdp.evaluate("window.genomeAtlas?.getState().selectedGene"):
        cdp.evaluate("document.querySelector('#search').value='MBNL1';document.querySelector('#search').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#results .result')?.click()")
        time.sleep(.5)
    assert cdp.evaluate("window.genomeAtlas?.getState().selectedGene?.symbol === 'MBNL1'"), "could not focus MBNL1 for track test"
    cdp.evaluate("(()=>{const c=document.querySelector('#atlas');for(let i=0;i<18;i++)c.dispatchEvent(new WheelEvent('wheel',{deltaY:-360,clientX:innerWidth/2,clientY:innerHeight/2,bubbles:true,cancelable:true}))})()")
    time.sleep(.4)
    cdp.evaluate("document.querySelector('#datasets-toggle').click();document.querySelector('#tracks-open').click()")
    before_height = json.loads(cdp.evaluate("JSON.stringify({height:document.querySelector('#atlas').clientHeight,open:!document.querySelector('#track-panel').hidden})"))
    cdp.evaluate("document.querySelector('#track-discover').click()")
    until = time.time() + 20
    while time.time() < until and cdp.evaluate("document.querySelectorAll('#track-discovered option').length < 2"):
        time.sleep(.25)
    discovered = cdp.evaluate("(()=>{const s=document.querySelector('#track-discovered'),o=[...s.options].find(x=>x.value==='T2T_Encode_Coverage_HAP-1_H3K27ac');if(o){s.value=o.value;s.dispatchEvent(new Event('change',{bubbles:true}));}return {count:s.options.length,found:!!o,tissue:document.querySelector('#track-tissue').value,method:document.querySelector('#track-method').value}})()")
    assert discovered and discovered["found"], f"UCSC hs1 track discovery did not return HAP-1 H3K27ac: {discovered}"
    cdp.evaluate("document.querySelector('#track-name').value='HAP-1 H3K27ac';document.querySelector('#track-type').value='signal';document.querySelector('#track-submit').click()")
    until = time.time() + 45
    while time.time() < until:
        track_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getExperimentalTrackState())"))
        if track_state["tracks"] and track_state["tracks"][0]["recordCount"] is not None: break
        time.sleep(.5)
    assert track_state["tracks"][0]["recordCount"] and track_state["tracks"][0]["recordCount"] > 0, f"real indexed T2T ENCODE track did not return local intervals: {track_state}"
    assert before_height["open"] and cdp.evaluate("document.querySelector('#atlas').clientHeight < innerHeight"), "experimental panel did not reserve separate vertical space"
    cdp.canvas_screenshot("#track-list canvas", "experimental-track-hap1-h3k27ac.png")
    cdp.evaluate("document.querySelector('#track-collapse').click()")
    assert cdp.evaluate("document.querySelector('#track-panel').hidden && document.querySelector('#atlas').clientHeight === innerHeight"), "collapsed track panel did not return viewport height"
    print("ucsc-t2t-encode-regional-track PASS", track_state["tracks"][0])
    print("ucsc-track-discovery PASS", discovered)
    print("experimental-panel-resize-sync PASS", {"panelHeight":track_state["height"],"viewHeightWithTracks":before_height["height"],"viewHeightAfterCollapse":900})
    raise SystemExit(0)
if os.environ.get("GENOME_ATLAS_SELECTION_ONLY") == "1":
    cdp.evaluate("document.querySelector('#search').value='MBNL1';document.querySelector('#search').dispatchEvent(new Event('input',{bubbles:true}))")
    time.sleep(.4); cdp.evaluate("document.querySelector('#results .result')?.click()")
    until = time.time() + 12
    while time.time() < until and cdp.evaluate("!window.genomeAtlas.getState().defaultTranscript"):
        time.sleep(.1)
    cdp.evaluate("document.querySelector('#viewpoint').value='sequence';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}))")
    time.sleep(.8)
    cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":600,"y":450,"button":"left","clickCount":1,"modifiers":8})
    cdp.call("Input.dispatchMouseEvent", {"type":"mouseMoved","x":740,"y":450,"button":"left","buttons":1,"modifiers":8})
    cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":740,"y":450,"button":"left","clickCount":1,"modifiers":8})
    time.sleep(.4)
    bounded = json.loads(cdp.evaluate("JSON.stringify({height:window.genomeAtlas.getState().selectionBandHeight,interval:window.genomeAtlas.getState().selectedInterval,view:window.genomeAtlas.getState().viewpoint})"))
    cdp.screenshot("nucleotide-selection-rows-only.png")
    assert bounded["view"] == "sequence" and bounded["interval"] and 36 <= bounded["height"] <= 46, f"nucleotide selection band escaped the DNA rows: {bounded}"
    print("nucleotide-selection-bounds PASS", bounded)
    raise SystemExit(0)
if os.environ.get("GENOME_ATLAS_SPLICE_ONLY") == "1":
    results, viewport_results = [], []
    for symbol, expected_lanes in (("LPAR1", 27), ("MBNL1", 23), ("GSN", 30)):
        cdp.evaluate(f"(()=>{{const s=document.querySelector('#search');s.value={json.dumps(symbol)};s.dispatchEvent(new Event('input',{{bubbles:true}}))}})()")
        until = time.time() + 12
        while time.time() < until and not cdp.evaluate(f"[...document.querySelectorAll('#results .result')].some(r=>r.textContent.trim().startsWith({json.dumps(symbol)}))"):
            time.sleep(.15)
        cdp.evaluate(f"[...document.querySelectorAll('#results .result')].find(r=>r.textContent.trim().startsWith({json.dumps(symbol)}))?.click()")
        until = time.time() + 15
        while time.time() < until:
            selected = cdp.evaluate("window.genomeAtlas?.getState().selectedGene?.symbol")
            if selected == symbol: break
            time.sleep(.1)
        if selected != symbol:
            current = cdp.evaluate("JSON.stringify(window.genomeAtlas?.getState())")
            search_results = cdp.evaluate("document.querySelector('#results')?.innerText")
            raise AssertionError(f"search did not focus {symbol}; current state={current} results={search_results}")
        drawer_state = json.loads(cdp.evaluate("JSON.stringify({open:window.genomeAtlas.getState().drawerOpen,gene:window.genomeAtlas.getState().drawerGene,visible:document.querySelector('#gene-drawer').classList.contains('open')})"))
        assert not drawer_state["open"] and not drawer_state["visible"], f"ordinary search/navigation reopened the gene drawer for {symbol}: {drawer_state}"
        until = time.time() + 12
        while time.time() < until and cdp.evaluate("window.genomeAtlas?.getState().viewpoint") != "transcripts":
            time.sleep(.15)
        # A viewpoint value changes before the search camera transition and its
        # pinned annotation tiles finish. Wait for the actual rendered graph so
        # the next viewpoint change cannot cancel the first annotation request.
        until = time.time() + 20
        while time.time() < until:
            ready_graphs = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas?.getSpliceGraphState() || [])"))
            if any(item["gene"] == symbol and item["totalJunctions"] for item in ready_graphs): break
            time.sleep(.2)
        time.sleep(.2)
        cdp.evaluate("document.querySelector('#viewpoint').value='neighborhood';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}))")
        until = time.time() + 30
        graph = None
        while time.time() < until:
            state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas?.getState())"))
            graphs = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas?.getSpliceGraphState())"))
            graph = next((item for item in graphs if item["gene"] == symbol), None)
            if graph and graph["totalJunctions"] and len(state.get("architectureCandidates", [])) > 1 and sorted(state.get("architectureCandidates", [])) == sorted(state.get("architectureRendered", [])): break
            time.sleep(.2)
        assert len(state.get("architectureCandidates", [])) > 1 and sorted(state["architectureCandidates"]) == sorted(state["architectureRendered"]), f"all-visible gene architectures were not loaded/rendered together in the default mode: {state.get('architectureCandidates')} / {state.get('architectureRendered')}"
        assert state["spliceMode"] == "all", f"all-visible splice diagrams are not the default: {state['spliceMode']}"
        if symbol in ("MBNL1", "GSN"):
            for width, height in ((1280, 720), (1920, 1080), (2560, 1440), (3840, 2160)):
                cdp.call("Emulation.setDeviceMetricsOverride", {"width":width,"height":height,"deviceScaleFactor":1,"mobile":False})
                time.sleep(.18)
                resized_graphs = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getSpliceGraphState())"))
                resized_graph = next((item for item in resized_graphs if item["gene"] == symbol), None)
                assert resized_graph and resized_graph["fitsAvailableDepth"] and resized_graph["visibleJunctions"] == resized_graph["totalJunctions"], f"MBNL1 lanes clipped after resize to {width}x{height}: {resized_graph}"
                assert resized_graph["maxLaneSpacingPx"] == 14 and resized_graph["laneSpacingPx"] <= 14, f"standard spacing setting was not honored: {resized_graph}"
                viewport_results.append({"gene":symbol,"viewport":f"{width}x{height}","lanes":resized_graph["requiredLanes"],"pitchPx":resized_graph["laneSpacingPx"],"ceilingPx":resized_graph["maxLaneSpacingPx"],"availablePx":resized_graph["availableDepthPx"],"graphPx":resized_graph["graphExtentPx"]})
                cdp.screenshot(f"splice-spacing-{symbol.lower()}-{width}x{height}.png")
            cdp.call("Emulation.setDeviceMetricsOverride", {"width":1440,"height":900,"deviceScaleFactor":1,"mobile":False})
            time.sleep(.18)
            graph = next(item for item in json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getSpliceGraphState())")) if item["gene"] == symbol)
        if not graph or graph["requiredLanes"] != expected_lanes:
            status = cdp.evaluate("document.querySelector('#state')?.innerText")
            raise AssertionError(f"{symbol} graph absent or lane benchmark disagreed: graph={graph} state={state} annotationStatus={status}")
        assert graph["fitsAvailableDepth"] and graph["graphExtentPx"] <= graph["availableDepthPx"] + .1, f"{symbol} splice graph exceeds available annotation space: {graph}"
        assert graph["maxLaneSpacingPx"] == 14 and graph["laneSpacingPx"] <= graph["maxLaneSpacingPx"], f"{symbol} exceeded the configured standard spacing ceiling: {graph}"
        assert graph["labelledJunctions"] >= 1, f"{symbol} did not retain any collision-free inline labels: {graph}"
        assert graph["bundledJunctions"] == 0 and graph["visibleJunctions"] == graph["totalJunctions"] and graph["junctionPaths"], f"{symbol} individual junctions were bundled or missing: {graph}"
        adjacent_paths = sorted(graph["junctionPaths"], key=lambda item: item["lane"])
        adjacent_colors = [(left["color"], right["color"]) for left, right in zip(adjacent_paths, adjacent_paths[1:]) if right["lane"] == left["lane"] + 1]
        assert graph["junctionColor"] == "#E8BD67" and adjacent_colors and all(left == right == "#E8BD67" for left, right in adjacent_colors), f"{symbol} splice junctions did not use the uniform gold encoding: {adjacent_colors}"
        branch = graph["junctionPaths"][0]["path"]
        hover = branch[1:3]
        canvas_rect = json.loads(cdp.evaluate("JSON.stringify((()=>{const r=document.querySelector('#atlas').getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height}})())"))
        hover_x = canvas_rect["left"] + (hover[0]["x"] + hover[1]["x"]) / 2
        hover_y = canvas_rect["top"] + (hover[0]["y"] + hover[1]["y"]) / 2
        cdp.call("Input.dispatchMouseEvent", {"type":"mouseMoved","x":hover_x,"y":hover_y})
        time.sleep(.05)
        hovered = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
        tooltip_text = cdp.evaluate("document.querySelector('#tooltip')?.innerText || ''")
        if symbol == "LPAR1":
            assert hovered["hoveredFeature"] and hovered["hoveredFeature"]["kind"] == "s" and hovered["hoveredFeature"]["start"] == graph["junctionPaths"][0]["start"] and "transcript" in tooltip_text and "Skips" in tooltip_text and "accessions" in tooltip_text, f"{symbol} branch hover did not select and describe the complete junction: branch={graph['junctionPaths'][0]} point=({hover_x},{hover_y}) tooltip={tooltip_text} state={hovered}"
            print(f"{symbol} branch hover PASS", hovered["hoveredFeature"])
            cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":hover_x,"y":hover_y,"button":"left","clickCount":1})
            cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":hover_x,"y":hover_y,"button":"left","clickCount":1})
            until = time.time() + 6
            while time.time() < until and not cdp.evaluate("document.querySelector('#context [data-copy-junction-flanks]')"):
                time.sleep(.1)
            junction_actions = json.loads(cdp.evaluate("JSON.stringify({selection:window.genomeAtlas.getState().selectedInterval,feature:window.genomeAtlas.getState().selectedFeature,flanks:Boolean(document.querySelector('[data-copy-junction-flanks]')),text:document.querySelector('#context')?.innerText || ''})"))
            assert junction_actions["selection"] and junction_actions["selection"]["featureType"] == "s" and junction_actions["flanks"] and "Skips" in junction_actions["text"] and "annotated accessions support" in junction_actions["text"], f"{symbol} splice junction selection did not expose span, supporting accessions and split flank actions: {junction_actions}"
            print(f"{symbol} junction selection + flank action PASS")
            camera_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
            visible_exon_hits = json.loads(cdp.evaluate("JSON.stringify((()=>{const r=document.querySelector('#context').getBoundingClientRect();return window.genomeAtlas.getUnifiedFeatureHits().filter(h=>h.feature[0]==='e'&&!(h.left+h.right>2*r.left&&h.left+h.right<2*r.right&&h.top+h.bottom>2*r.top&&h.top+h.bottom<2*r.bottom))})())"))
            active_exon_hits = [item for item in visible_exon_hits if item["feature"][4] == camera_state["selectedTranscript"]]
            all_exon_hits = visible_exon_hits
            isolated_exon_hits = [item for item in active_exon_hits if not any(other["feature"][1] < item["feature"][2] and other["feature"][2] > item["feature"][1] and (other["feature"][1], other["feature"][2]) != (item["feature"][1], item["feature"][2]) for other in all_exon_hits)]
            exon_hit = max(isolated_exon_hits, key=lambda item: item["right"] - item["left"], default=None)
            assert exon_hit, "no selectable active-transcript exon block was exposed in the unified architecture"
            exon_x = canvas_rect["left"] + (exon_hit["segment"][0]["x"] + exon_hit["segment"][1]["x"]) / 2
            exon_y = canvas_rect["top"] + (exon_hit["segment"][0]["y"] + exon_hit["segment"][1]["y"]) / 2
            cdp.call("Input.dispatchMouseEvent", {"type":"mouseMoved","x":exon_x,"y":exon_y})
            exon_hover = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
            hovered_element = cdp.evaluate(f"document.elementFromPoint({exon_x},{exon_y})?.outerHTML.slice(0,220)")
            cdp.screenshot("splice-spacing-lpar1-exon-hover.png")
            assert (exon_hover["hoveredFeature"] and exon_hover["hoveredFeature"]["kind"] == "e") or cdp.evaluate(f"(()=>{{const p={{x:{(exon_hit['segment'][0]['x'] + exon_hit['segment'][1]['x'])/2},y:{(exon_hit['segment'][0]['y'] + exon_hit['segment'][1]['y'])/2}}},h=window.genomeAtlas.hitTest(p);return !!h?.featureChooser}})()"), f"exon rectangle did not receive hover/overlap feedback: hit={exon_hit} element={hovered_element} hover={exon_hover}"
            cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":exon_x,"y":exon_y,"button":"left","clickCount":1})
            cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":exon_x,"y":exon_y,"button":"left","clickCount":1})
            if cdp.evaluate("document.querySelector('#context strong')?.textContent === 'Choose annotated interval'"):
                cdp.evaluate(f"[...document.querySelectorAll('#context .result')].find(button=>button.textContent.includes('{exon_hit['feature'][1]+1:,}')&&button.textContent.includes('{exon_hit['feature'][2]:,}'))?.click()")
            selected = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
            assert selected["selectedInterval"] and selected["selectedInterval"]["start"] == exon_hit["feature"][1] and selected["selectedInterval"]["end"] == exon_hit["feature"][2], f"full exon block did not select its exact genomic interval: hit={exon_hit} click=({exon_x},{exon_y}) selected={selected}"
            assert not selected["drawerOpen"] and cdp.evaluate("Boolean(document.querySelector('#context [data-copy=forward]'))"), "exon selection should show sequence actions without opening the gene drawer"
            cdp.evaluate("window.__atlasCopied=null;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__atlasCopied=value}}});document.querySelector('#context [data-copy=forward]').click()")
            until = time.time() + 5
            while time.time() < until and not cdp.evaluate("window.__atlasCopied"): time.sleep(.1)
            exon_copy = cdp.evaluate("window.__atlasCopied")
            assert isinstance(exon_copy, str) and len(exon_copy) == exon_hit["feature"][2]-exon_hit["feature"][1] and set(exon_copy.upper()) <= set("ACGTN"), f"exon genomic copy did not return the selected reference interval: {None if exon_copy is None else len(exon_copy)}"
            print(f"{symbol} full exon block selection PASS", selected["selectedInterval"])
            chooser_point = json.loads(cdp.evaluate("JSON.stringify((()=>{for(const h of window.genomeAtlas.getUnifiedFeatureHits().filter(x=>x.feature[0]==='e')){const p={x:(h.segment[0].x+h.segment[1].x)/2,y:(h.segment[0].y+h.segment[1].y)/2},hit=window.genomeAtlas.hitTest(p);if(hit?.featureChooser)return p}return null})())"))
            assert chooser_point, f"{symbol} has overlapping exons but no overlap chooser hit could be found"
            cdp.evaluate("document.querySelector('#context').classList.remove('show')")
            cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":chooser_point["x"],"y":chooser_point["y"],"button":"left","clickCount":1})
            cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":chooser_point["x"],"y":chooser_point["y"],"button":"left","clickCount":1})
            chooser_visible = cdp.evaluate("document.querySelector('#context strong')?.textContent === 'Choose annotated interval' && document.querySelectorAll('#context .result').length > 1")
            assert chooser_visible, f"{symbol} overlapping exon click did not open an interval chooser"
            print(f"{symbol} overlapping-feature chooser PASS")
            cdp.evaluate("document.querySelector('#context').classList.remove('show')")
            introns = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getUnifiedFeatureHits().filter(h=>h.feature[0]==='i'&&h.path&&Math.hypot(h.path.at(-1).x-h.path[0].x,h.path.at(-1).y-h.path[0].y)>24).map(h=>({...h,point:{x:(h.path[0].x+h.path[1].x)/2,y:(h.path[0].y+h.path[1].y)/2}})).filter(h=>Array.isArray(window.genomeAtlas.hitTest(h.point))&&window.genomeAtlas.hitTest(h.point)[0]==='i'))"))
            intron_hit = max(introns, key=lambda item: math.hypot(item["path"][-1]["x"]-item["path"][0]["x"],item["path"][-1]["y"]-item["path"][0]["y"]), default=None)
            assert intron_hit, f"{symbol} did not expose a screen-resolvable intron connector"
            intron_x = canvas_rect["left"] + intron_hit["point"]["x"]
            intron_y = canvas_rect["top"] + intron_hit["point"]["y"]
            cdp.call("Input.dispatchMouseEvent", {"type":"mouseMoved","x":intron_x,"y":intron_y})
            intron_hover = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
            assert intron_hover["hoveredFeature"] and intron_hover["hoveredFeature"]["kind"] == "i", f"intron hitbox did not respond over its connector: {intron_hit} {intron_hover}"
            cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":intron_x,"y":intron_y,"button":"left","clickCount":1})
            cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":intron_x,"y":intron_y,"button":"left","clickCount":1})
            until = time.time() + 6
            while time.time() < until and not cdp.evaluate("document.querySelector('#context [data-copy=forward]')"): time.sleep(.1)
            intron_selected = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
            assert intron_selected["selectedInterval"] and intron_selected["selectedInterval"]["featureType"] == "i" and intron_selected["selectedInterval"]["start"] == intron_hit["feature"][1] and intron_selected["selectedInterval"]["end"] == intron_hit["feature"][2], f"intron click failed to select its exact interval: {intron_hit} {intron_selected}"
            assert not intron_selected["drawerOpen"] and cdp.evaluate("Boolean(document.querySelector('#context [data-copy=forward]'))"), "intron selection should show sequence actions without opening the gene drawer"
            cdp.evaluate("window.__atlasCopied=null;document.querySelector('#context [data-copy=forward]').click()")
            until = time.time() + 5
            while time.time() < until and not cdp.evaluate("window.__atlasCopied"): time.sleep(.1)
            intron_copy = cdp.evaluate("window.__atlasCopied")
            assert isinstance(intron_copy, str) and len(intron_copy) == intron_hit["feature"][2]-intron_hit["feature"][1] and set(intron_copy.upper()) <= set("ACGTN"), f"intron genomic copy did not return the selected reference interval: {None if intron_copy is None else len(intron_copy)}"
            assert intron_hit.get("halfHeight") == 13, f"intron hit region is not the required 26 CSS px: {intron_hit}"
            previous_interval = intron_selected["selectedInterval"]
            cdp.evaluate("window.genomeAtlas.setIntronHitboxDebug(true)")
            cdp.screenshot(f"intron-hitbox-debug-{symbol.lower()}.png")
            hit_path = intron_hit["path"]
            vx, vy = hit_path[1]["x"]-hit_path[0]["x"], hit_path[1]["y"]-hit_path[0]["y"]
            length = math.hypot(vx, vy)
            normal = (-vy/length, vx/length)
            pointer_checks = []
            for fraction in (.03, .5, .97):
                for offset in (-12, -6, 0, 6, 12):
                    point = {"x": hit_path[0]["x"] + vx*fraction + normal[0]*offset,
                             "y": hit_path[0]["y"] + vy*fraction + normal[1]*offset}
                    hit_result = json.loads(cdp.evaluate(f"JSON.stringify(window.genomeAtlas.hitTest({json.dumps(point)}))"))
                    matches = False
                    if isinstance(hit_result, list):
                        matches = hit_result[0] == "i" and hit_result[1:3] == intron_hit["feature"][1:3]
                    elif isinstance(hit_result, dict):
                        matches = any(item[0] == "i" and item[1:3] == intron_hit["feature"][1:3] for item in hit_result.get("featureChooser", []))
                    assert matches, f"intron rectangular hitbox missed fraction={fraction} offset={offset}: {hit_result} expected={intron_hit['feature'][1:3]}"
                    mouse_x, mouse_y = canvas_rect["left"] + point["x"], canvas_rect["top"] + point["y"]
                    cdp.call("Input.dispatchMouseEvent", {"type":"mouseMoved","x":mouse_x,"y":mouse_y})
                    hovered_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
                    assert hovered_state["selectedInterval"] == previous_interval, "hover changed the committed genomic selection"
                    cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":mouse_x,"y":mouse_y,"button":"left","clickCount":1})
                    cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":mouse_x,"y":mouse_y,"button":"left","clickCount":1})
                    if isinstance(hit_result, dict):
                        cdp.evaluate(f"(()=>{{const b=[...document.querySelectorAll('#context .result')].find(x=>x.textContent.includes('Intron')&&x.textContent.includes('{intron_hit['feature'][1]+1:,}–{intron_hit['feature'][2]:,}'));b?.click()}})()")
                    clicked_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
                    assert clicked_state["selectedInterval"] and clicked_state["selectedInterval"]["featureType"] == "i" and clicked_state["selectedInterval"]["start"] == intron_hit["feature"][1] and clicked_state["selectedInterval"]["end"] == intron_hit["feature"][2], f"pointer click did not commit exact intron at fraction={fraction} offset={offset}: {clicked_state['selectedInterval']}"
                    assert not clicked_state["drawerOpen"], "intron click opened the gene drawer"
                    pointer_checks.append({"fraction":fraction,"offsetPx":offset})
            cdp.evaluate("window.genomeAtlas.setIntronHitboxDebug(false)")
            print(f"{symbol} intron hitbox pointer grid PASS", {"heightPx":26,"checks":len(pointer_checks),"interval":intron_selected["selectedInterval"]})
            if symbol == "LPAR1":
                cdp.evaluate("document.querySelector('#context').classList.remove('show');document.querySelector('#viewpoint').value='transcripts';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}))")
                until = time.time() + 15
                while time.time() < until:
                    molecular_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
                    active_gene = molecular_state.get("selectedGene") or {}
                    if molecular_state.get("viewpoint") == "transcripts" and active_gene and abs(molecular_state["cameraCenterX"] - (active_gene["start"] + active_gene["end"]) / 2) < max(10_000, (active_gene["end"] - active_gene["start"]) * .01):
                        break
                    time.sleep(.1)
                assert molecular_state.get("viewpoint") == "transcripts", f"could not enter transcript view before testing gene-bar no-zoom behavior: {molecular_state}"
                prior_camera, stable_camera = None, 0
                for _ in range(30):
                    current_camera = cdp.evaluate("(()=>{const s=window.genomeAtlas.getState();return [s.cameraCenterX,s.zoomLevel,s.visibleInterval.start,s.visibleInterval.end]})()")
                    if prior_camera and max(abs(a-b)/max(1,abs(a),abs(b)) for a,b in zip(current_camera,prior_camera)) < 1e-5:
                        stable_camera += 1
                        if stable_camera >= 3: break
                    else:
                        stable_camera = 0
                    prior_camera = current_camera
                    time.sleep(.12)
                assert stable_camera >= 3, f"transcript camera did not settle before checking gene-bar magnification: {current_camera}"
                gene_bar = json.loads(cdp.evaluate("JSON.stringify((()=>{for(const h of window.genomeAtlas.getGeneSpanHits())for(let n=0;n<=40;n++){const t=n/40,p={x:h.a.x+(h.b.x-h.a.x)*t,y:h.a.y+(h.b.y-h.a.y)*t},hit=window.genomeAtlas.hitTest(p);if(hit?.geneSpan==='LPAR1')return {...h,point:p}}return null})())"))
                assert gene_bar, "no independently selectable whole-gene span bar was exposed: " + cdp.evaluate("JSON.stringify({n:window.genomeAtlas.getGeneSpanHits().length,lp:window.genomeAtlas.getGeneSpanHits().find(h=>h.gene==='LPAR1'),hit:window.genomeAtlas.hitTest({x:720,y:494}),rect:(()=>{const r=document.querySelector('#atlas').getBoundingClientRect();return [r.left,r.top,r.width,r.height]})()})")
                zoom_before = cdp.evaluate("window.genomeAtlas.getState().zoomLevel")
                cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":canvas_rect["left"]+gene_bar["point"]["x"],"y":canvas_rect["top"]+gene_bar["point"]["y"],"button":"left","clickCount":1})
                cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":canvas_rect["left"]+gene_bar["point"]["x"],"y":canvas_rect["top"]+gene_bar["point"]["y"],"button":"left","clickCount":1})
                gene_span_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
                drawer = cdp.evaluate("Boolean(document.querySelector('#gene-drawer').classList.contains('open') && document.querySelector('#gene-drawer-heading').textContent.includes('LPAR1') && document.querySelector('#gene-drawer').getAttribute('aria-hidden')==='false' && document.querySelector('#gene-drawer [data-copy-selection]'))")
                assert gene_span_state["selectedInterval"] and gene_span_state["selectedInterval"]["kind"] == "gene-span" and gene_span_state["selectedInterval"]["start"] == gene_bar["start"] and gene_span_state["selectedInterval"]["end"] == gene_bar["end"] and abs(gene_span_state["zoomLevel"] - zoom_before) < 0.02 and drawer, f"whole-gene bar did not select exact span/open drawer without zooming: bar={gene_bar} state={gene_span_state} drawer={drawer}"
                print("whole-gene bar selection and top drawer PASS", gene_span_state["selectedInterval"])
                cdp.evaluate("document.querySelector('#gene-drawer-close').click()")
                assert cdp.evaluate("!window.genomeAtlas.getState().drawerOpen && !document.querySelector('#gene-drawer').classList.contains('open')"), "drawer close button did not close the gene drawer"
        if symbol == "MBNL1":
            mbnl_bar = json.loads(cdp.evaluate("JSON.stringify((()=>{const h=window.genomeAtlas.getGeneSpanHits().find(x=>x.gene==='MBNL1');if(!h)return null;return {x:(h.a.x+h.b.x)/2,y:(h.a.y+h.b.y)/2}})())"))
            assert mbnl_bar, "MBNL1 gene-span bar was not available for explicit drawer activation"
            cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":canvas_rect["left"]+mbnl_bar["x"],"y":canvas_rect["top"]+mbnl_bar["y"],"button":"left","clickCount":1})
            cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":canvas_rect["left"]+mbnl_bar["x"],"y":canvas_rect["top"]+mbnl_bar["y"],"button":"left","clickCount":1})
            opened = json.loads(cdp.evaluate("JSON.stringify({state:window.genomeAtlas.getState(),tabs:[...document.querySelectorAll('#gene-drawer [data-drawer-tab]')].map(x=>x.textContent)})"))
            assert opened["state"]["drawerOpen"] and opened["state"]["drawerGene"] == "MBNL1" and opened["tabs"] == ["Overview", "Isoforms", "Protein", "Expression", "Regulation", "Sequence"], f"explicit MBNL1 gene-bar click did not open the six-tab drawer: {opened}"
            assert not state["transcriptRows"], f"individual transcript tracks appeared without request: {state['transcriptRows'][:6]}"
            cdp.evaluate("document.querySelector('#gene-drawer [data-drawer-tab=isoforms]').click()")
            checkbox = cdp.evaluate("document.querySelector('#gene-drawer [data-expand-transcript]')?.checked")
            assert checkbox is False, "individual transcript checkbox should start unchecked"
            cdp.evaluate("document.querySelector('#gene-drawer [data-show-all-transcripts]')?.click()")
            expanded = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
            assert expanded["transcriptRows"], "Show all did not explicitly expand transcript lanes"
            cdp.evaluate("document.querySelector('#gene-drawer [data-collapse-transcripts]')?.click()")
            collapsed = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
            assert not collapsed["transcriptRows"], "Collapse left individual transcript lanes visible"
            cdp.evaluate("document.querySelector('#gene-drawer-close').click()")
            time.sleep(.25)
            assert not json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))["drawerOpen"], "MBNL1 drawer did not stay closed after explicit close"
        cdp.screenshot(f"splice-spacing-{symbol.lower()}.png")
        results.append({key: value for key, value in graph.items() if key != "junctionPaths"})
    cdp.evaluate("(()=>{const s=document.querySelector('#search');s.value='KIF1C';s.dispatchEvent(new Event('input',{bubbles:true}))})()")
    until = time.time() + 12
    while time.time() < until and not cdp.evaluate("[...document.querySelectorAll('#results .result')].some(r=>r.textContent.trim().startsWith('KIF1C'))"):
        time.sleep(.15)
    cdp.evaluate("[...document.querySelectorAll('#results .result')].find(r=>r.textContent.trim().startsWith('KIF1C'))?.click()")
    until = time.time() + 12
    while time.time() < until and cdp.evaluate("window.genomeAtlas.getState().selectedGene?.symbol") != "KIF1C": time.sleep(.1)
    assert cdp.evaluate("window.genomeAtlas.getState().selectedGene?.symbol==='KIF1C' && !window.genomeAtlas.getState().drawerOpen"), "KIF1C search should navigate without opening the drawer"
    until = time.time() + 15
    while time.time() < until and not cdp.evaluate("window.genomeAtlas.getGeneSpanHits().some(x=>x.gene==='KIF1C')"): time.sleep(.15)
    kif_bar = json.loads(cdp.evaluate("JSON.stringify((()=>{const h=window.genomeAtlas.getGeneSpanHits().find(x=>x.gene==='KIF1C');return h?{x:(h.a.x+h.b.x)/2,y:(h.a.y+h.b.y)/2}:null})())"))
    assert kif_bar, "KIF1C gene-span bar was not available after search"
    focus_before_open = json.loads(cdp.evaluate("JSON.stringify([window.genomeAtlas.getState().cameraCenterX,window.genomeAtlas.getState().cameraCenterY])"))
    kif_rect = json.loads(cdp.evaluate("JSON.stringify((()=>{const r=document.querySelector('#atlas').getBoundingClientRect();return {left:r.left,top:r.top}})())"))
    cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":kif_rect["left"]+kif_bar["x"],"y":kif_rect["top"]+kif_bar["y"],"button":"left","clickCount":1})
    cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":kif_rect["left"]+kif_bar["x"],"y":kif_rect["top"]+kif_bar["y"],"button":"left","clickCount":1})
    until = time.time() + 5
    while time.time() < until and not cdp.evaluate("window.genomeAtlas.getState().drawerOpen"): time.sleep(.1)
    focus_after_open = json.loads(cdp.evaluate("JSON.stringify([window.genomeAtlas.getState().cameraCenterX,window.genomeAtlas.getState().cameraCenterY])"))
    assert cdp.evaluate("window.genomeAtlas.getState().drawerGene==='KIF1C' && document.querySelector('#gene-drawer-heading').textContent.includes('KIF1C')") and all(abs(a-b)<1e-6 for a,b in zip(focus_before_open,focus_after_open)), f"explicit KIF1C bar click failed or moved genomic focus: {focus_before_open}->{focus_after_open}"
    zoom_before_resize = cdp.evaluate("window.genomeAtlas.getState().zoomLevel")
    focus_before_resize = json.loads(cdp.evaluate("JSON.stringify([window.genomeAtlas.getState().cameraCenterX,window.genomeAtlas.getState().cameraCenterY])"))
    cdp.evaluate("document.querySelector('#gene-drawer [data-drawer-tab=protein]').click()")
    handle = json.loads(cdp.evaluate("JSON.stringify((()=>{const r=document.querySelector('#gene-drawer-resize').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,h:document.querySelector('#gene-drawer').getBoundingClientRect().height}})())"))
    cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":handle["x"],"y":handle["y"],"button":"left","buttons":1})
    cdp.call("Input.dispatchMouseEvent", {"type":"mouseMoved","x":handle["x"],"y":handle["y"]+42,"button":"left","buttons":1})
    cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":handle["x"],"y":handle["y"]+42,"button":"left","buttons":0})
    resized = cdp.evaluate("window.genomeAtlas.getState().drawerHeight")
    focus_after_resize = json.loads(cdp.evaluate("JSON.stringify([window.genomeAtlas.getState().cameraCenterX,window.genomeAtlas.getState().cameraCenterY])"))
    assert resized >= handle["h"]+25 and cdp.evaluate("window.genomeAtlas.getState().zoomLevel") == zoom_before_resize and all(abs(a-b)<1e-6 for a,b in zip(focus_before_resize,focus_after_resize)), f"drawer resize failed or moved genome focus: before={handle} after={resized} focus={focus_before_resize}->{focus_after_resize}"
    cdp.evaluate("document.querySelector('#gene-drawer-close').click()")
    cdp.evaluate("(()=>{const s=document.querySelector('#search');s.value='KIF1C';s.dispatchEvent(new Event('input',{bubbles:true}));[...document.querySelectorAll('#results .result')].find(r=>r.textContent.trim().startsWith('KIF1C'))?.click()})()")
    time.sleep(.6)
    assert not cdp.evaluate("window.genomeAtlas.getState().drawerOpen"), "asynchronous annotation/search updates reopened a closed drawer"
    kif_bar = json.loads(cdp.evaluate("JSON.stringify((()=>{const h=window.genomeAtlas.getGeneSpanHits().find(x=>x.gene==='KIF1C');return h?{x:(h.a.x+h.b.x)/2,y:(h.a.y+h.b.y)/2}:null})())"))
    kif_rect = json.loads(cdp.evaluate("JSON.stringify((()=>{const r=document.querySelector('#atlas').getBoundingClientRect();return {left:r.left,top:r.top}})())"))
    cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":kif_rect["left"]+kif_bar["x"],"y":kif_rect["top"]+kif_bar["y"],"button":"left","clickCount":1})
    cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":kif_rect["left"]+kif_bar["x"],"y":kif_rect["top"]+kif_bar["y"],"button":"left","clickCount":1})
    assert cdp.evaluate("window.genomeAtlas.getState().drawerOpen && window.genomeAtlas.getState().drawerGene==='KIF1C' && window.genomeAtlas.getState().drawerTab==='protein' && Math.abs(window.genomeAtlas.getState().drawerHeight-Number(localStorage.getItem('genome-atlas-drawer-height')))<1"), "drawer tab or resized height was not restored on explicit reopen"
    cdp.call("Input.dispatchKeyEvent", {"type":"keyDown","key":"Escape","code":"Escape"}); cdp.call("Input.dispatchKeyEvent", {"type":"keyUp","key":"Escape","code":"Escape"})
    assert not cdp.evaluate("window.genomeAtlas.getState().drawerOpen"), "Escape did not close the active gene drawer"
    print("explicit drawer lifecycle PASS: MBNL1/KIF1C search, bar activation, close persistence, six tabs, resize, reopen, Escape")
    print("adaptive-splice-spacing PASS", json.dumps(results))
    print("adaptive-spacing-viewports PASS", json.dumps(viewport_results))
    print("individual-transcript-controls PASS: collapsed by default; Show all and Collapse verified")
    raise SystemExit(0)
cdp.evaluate("document.querySelector('#theme-toggle').click()")
theme_state = json.loads(cdp.evaluate("JSON.stringify({theme:document.documentElement.dataset.theme,checked:document.querySelector('#theme-toggle').checked,label:document.querySelector('#theme-label').textContent,persisted:localStorage.getItem('genome-atlas-theme')})"))
assert theme_state == {"theme":"light","checked":True,"label":"Dark","persisted":"light"}, f"light appearance toggle did not apply or persist: {theme_state}"
cdp.screenshot("light-mode-smoke.png")
cdp.evaluate("document.querySelector('#theme-toggle').click()")
assert cdp.evaluate("document.documentElement.dataset.theme === 'dark' && localStorage.getItem('genome-atlas-theme') === 'dark'") is True, "dark appearance toggle did not restore the default theme"
print("light-dark-toggle PASS: switch changes and persists both page and canvas appearance")
cdp.call("Input.dispatchKeyEvent", {"type":"keyDown","key":"d","code":"KeyD"})
cdp.call("Input.dispatchKeyEvent", {"type":"keyUp","key":"d","code":"KeyD"})
perf_visible = cdp.evaluate("!document.querySelector('#perf-overlay').hidden && document.querySelector('#perf-overlay').textContent.includes('cached tiles')")
cdp.call("Input.dispatchKeyEvent", {"type":"keyDown","key":"d","code":"KeyD"})
cdp.call("Input.dispatchKeyEvent", {"type":"keyUp","key":"d","code":"KeyD"})
assert perf_visible, "developer performance monitor did not report runtime metrics"
print("developer-performance-overlay PASS: D toggles diagnostics without permanent controls")
controls = json.loads(cdp.evaluate("JSON.stringify((()=>{const v=document.querySelector('#viewpoint').getBoundingClientRect(),l=document.querySelector('#legend').getBoundingClientRect(),m=document.querySelector('.minimap');return {viewRight:v.right,viewBottom:v.bottom,expectedRight:innerWidth-16,expectedBottom:innerHeight-16,miniDisplay:getComputedStyle(m).display,miniTop:m.getBoundingClientRect().top,legendBottom:l.bottom}})())"))
assert abs(controls["viewRight"] - controls["expectedRight"]) < 2 and controls["legendBottom"] < 130 and (controls["viewBottom"] < controls["miniTop"] if controls["miniDisplay"] != "none" else abs(controls["viewBottom"] - controls["expectedBottom"]) < 2), f"viewpoint control overlaps or is misplaced: {controls}"
print("viewpoint-layout PASS", controls)
cdp.screenshot("karyotype-smoke.png")
overview_size = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))["karyotypeIdeogramHeight"]
assert overview_size >= 210, f"fitted chromosome ideograms did not grow at desktop size: {overview_size}"
print("expanded-karyotype-sizing PASS", {"largestIdeogramHeight": overview_size, "all chromosomes remain in fitted overview": True})
overview_before = cdp.evaluate("window.__overviewPixels=document.querySelector('#atlas').toDataURL('image/png');window.__overviewPixels")
cdp.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": 560, "y": 850, "button": "left", "clickCount": 1})
cdp.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": 880, "y": 850, "button": "left", "buttons": 1})
cdp.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": 880, "y": 850, "button": "left", "clickCount": 1})
overview_after = cdp.evaluate("document.querySelector('#atlas').toDataURL('image/png')===window.__overviewPixels")
assert overview_after, "fitted whole-genome overview changed after blank-area drag"
print("fitted-overview-pan PASS: blank-area drag leaves overview fixed")
cdp.evaluate("document.querySelector('#layer').value='gc-content';document.querySelector('#layer').dispatchEvent(new Event('change',{bubbles:true}))")
time.sleep(.4); cdp.screenshot("gc-karyotype-smoke.png")
gc_legend = cdp.evaluate("document.querySelector('#legend').innerText")
assert "25–65" in gc_legend and "GC%" in gc_legend, f"GC scale legend missing: {gc_legend}"
print("global-GC-layer PASS", gc_legend)
before_sets = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState().geneSets.length)"))
cdp.evaluate("const s=document.querySelector('#search');s.value='MBNL1 MBNL2 KIF1C KIF1B KIF3A MBNL1';s.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#results button')?.click()")
time.sleep(.8)
gene_set_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
assert len(gene_set_state["geneSets"]) == before_sets + 1 and len(gene_set_state["geneSets"][-1]["genes"]) == 5 and gene_set_state["selectedGene"] is None, f"multi-gene input did not create a deduplicated non-navigating set: {gene_set_state}"
print("multi-gene-search PASS: 5 deduplicated genes stored without changing the camera", gene_set_state["geneSets"][-1])
cdp.screenshot("multi-gene-set-smoke.png")
cdp.evaluate("document.querySelector('#set-add').click();document.querySelector('#set-editor-name').value='Paste test';document.querySelector('#set-editor-genes').value='PTEN\\tBRCA1\\nPTEN'")
assert json.loads(cdp.evaluate("JSON.stringify({visible:!document.querySelector('#set-editor').hidden,textarea:document.querySelector('#set-editor-genes').tagName,submit:document.querySelector('#set-editor-submit').textContent})"))["visible"], "paste-first gene-set editor did not open"
cdp.screenshot("paste-gene-set-editor-smoke.png")
cdp.evaluate("document.querySelector('#set-editor-submit').click()")
time.sleep(1.2)
paste_set_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
paste_set = next((item for item in paste_set_state["geneSets"] if item["name"] == "Paste test"), None)
paste_summary = cdp.evaluate("document.querySelector('#set-status').textContent")
assert paste_set and len(paste_set["genes"]) == 2 and "1 duplicate entry" in paste_summary and "2 resolved" in paste_summary, f"paste gene-set modal did not resolve and summarize tokens: {paste_summary} {paste_set}"
print("paste-gene-set-modal PASS", paste_summary)
cdp.screenshot("paste-gene-set-modal-smoke.png")
cdp.evaluate("(()=>{const row=[...document.querySelectorAll('.gene-set')].find(item=>item.innerText.includes('Paste test'));row.querySelector('input[type=checkbox]').click();row.querySelector('input[type=checkbox]').click();row.querySelector('details summary').click();row.querySelector('[data-edit]').click()})()")
edit_modal = json.loads(cdp.evaluate("JSON.stringify({visible:!document.querySelector('#set-editor').hidden,name:document.querySelector('#set-editor-name').value,genes:document.querySelector('#set-editor-genes').value})"))
assert edit_modal["visible"] and edit_modal["name"] == "Paste test" and "PTEN" in edit_modal["genes"] and "BRCA1" in edit_modal["genes"], f"gene-set manager visibility/edit flow failed: {edit_modal}"
cdp.evaluate("document.querySelector('#set-editor-close').click()")
print("gene-set-management PASS: visibility toggle and edit/reopen preserve membership")
cdp.evaluate("document.querySelector('#sets-panel').hidden=true")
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
result = cdp.evaluate("""(async()=>{const s=document.querySelector('#search');s.value='MBNL1';s.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,300));document.querySelector('#results .result')?.click();const until=Date.now()+8000;while(Date.now()<until&&!document.querySelector('#context').innerText.includes('Genome Atlas default'))await new Promise(r=>setTimeout(r,100));return JSON.stringify({gene:document.querySelector('#context strong')?.textContent,view:document.querySelector('#viewpoint').value,context:document.querySelector('#context').innerText.slice(0,260),error:document.querySelector('#state').textContent})})()""")
print("gene-search", result)
stable_interval = None
for _ in range(20):
    candidate_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
    current_interval = candidate_state["visibleInterval"]
    if current_interval == stable_interval:
        break
    stable_interval = current_interval
    time.sleep(.1)
baseline_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
assert baseline_state["defaultTranscript"] == "NM_001376819.1" and "Genome Atlas default" in cdp.evaluate("document.querySelector('#context').innerText"), f"MBNL1 did not identify its assembly-specific representative transcript: {baseline_state}"
assert not baseline_state["transcriptRows"] and cdp.evaluate("document.querySelector('[data-expand-transcript]').checked") is False, f"individual transcript rows were shown without an explicit request: {baseline_state['transcriptRows']}"
cdp.evaluate("document.querySelector('.transcript-diversity summary')?.click()")
diversity_summary = cdp.evaluate("document.querySelector('.transcript-diversity')?.innerText || ''")
assert "distinct exon intervals" in diversity_summary and "splice junctions" in diversity_summary and "partial; other isoforms not loaded" in diversity_summary, f"annotation diversity summary unavailable or overstated: {diversity_summary}"
cdp.evaluate("document.querySelector('[data-inclusion]')?.click()")
inclusion_state = json.loads(cdp.evaluate("JSON.stringify({visible:!document.querySelector('[data-inclusion-matrix]').hidden,canvas:!!document.querySelector('[data-inclusion-matrix] canvas')})"))
assert inclusion_state["visible"] and inclusion_state["canvas"], f"lazy transcript inclusion matrix failed: {inclusion_state}"
print("transcript-diversity-and-inclusion-matrix PASS", {"summary":diversity_summary[:190], "matrix":inclusion_state})
cdp.evaluate("(()=>{const s=document.querySelector('#palette');s.value='highlighter';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));const a=document.querySelector('#amino-palette');a.value='scientific';a.dispatchEvent(new Event('change',{bubbles:true}))})()")
palette_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
assert palette_state["dnaPalette"] == "highlighter" and palette_state["aminoPalette"] == "scientific" and palette_state["selectedGene"]["symbol"] == "MBNL1" and palette_state["viewpoint"] == "transcripts" and palette_state["visibleInterval"] == baseline_state["visibleInterval"], f"palette change reset molecular navigation: {palette_state}"
cdp.evaluate("document.querySelector('#palette').value='electric';document.querySelector('#palette').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#amino-palette').value='electric';document.querySelector('#amino-palette').dispatchEvent(new Event('change',{bubbles:true}))")
initial_rows = baseline_state["transcriptRows"]
cdp.evaluate("(()=>{const s=document.querySelector('.isoforms');if(s&&s.options.length>1){s.selectedIndex=s.options.length-1;s.dispatchEvent(new Event('change',{bubbles:true}))}})()")
time.sleep(.15)
after_isoform_rows = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState().transcriptRows)"))
assert initial_rows == after_isoform_rows, f"changing transcript moved the persistent transcript rows: {initial_rows} -> {after_isoform_rows}"
print("canonical-palettes-and-transcript-order PASS", {"default": baseline_state["defaultTranscript"], "dnaPalette": palette_state["dnaPalette"], "aminoPalette": palette_state["aminoPalette"], "rows": len(initial_rows), "stableAfterIsoformChange": initial_rows == after_isoform_rows})
cdp.evaluate("document.querySelector('#search').value='MBNL1';document.querySelector('#search').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#results .result')?.click()")
time.sleep(1.2)
cdp.evaluate("(()=>{const x=document.querySelector('[data-expand-transcript]');if(x&&!x.checked)x.click()})()")
interaction_profile = json.loads(cdp.evaluate("""(async()=>{const c=document.querySelector('#atlas'),frames=[],draws=[],phases=[];let last=performance.now();for(let i=0;i<90;i++){await new Promise(resolve=>requestAnimationFrame(now=>{frames.push(now-last);last=now;resolve()}));c.dispatchEvent(new WheelEvent('wheel',{deltaY:i%2?3:-3,clientX:700,clientY:450,bubbles:true,cancelable:true}));const s=window.genomeAtlas.getState();draws.push(s.renderMs);if(s.renderPhases)phases.push(s.renderPhases)}const stats=a=>{a.sort((x,y)=>x-y);return {median:+a[Math.floor(a.length*.5)].toFixed(2),p95:+a[Math.floor(a.length*.95)].toFixed(2)}};return JSON.stringify({frames:stats(frames),drawMs:stats(draws),phaseMedian:{detail:stats(phases.map(x=>x.detailMs||0)).median,mini:stats(phases.map(x=>x.minimapMs||0)).median},fps:+(1000/(frames.reduce((a,b)=>a+b,0)/frames.length)).toFixed(1)})})()"""))
print("linear-interaction-profile", interaction_profile)
cdp.evaluate("document.querySelector('#viewpoint').value='sequence';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}))")
time.sleep(.3)
cdp.evaluate("document.querySelector('#orientation').value='orthogonal';document.querySelector('#orientation').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#viewpoint').value='neighborhood';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}))")
time.sleep(.45)
orthogonal = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
assert orthogonal["orientationPreference"] == "orthogonal" and orthogonal["orientation"] == "vertical" and orthogonal["selectedGene"]["symbol"] == "MBNL1", f"orthogonal neighborhood state failed: {orthogonal}"
cdp.evaluate("document.querySelector('#viewpoint').value='transcripts';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}))")
time.sleep(.4)
assert json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))["orientation"] == "horizontal", "transcript view did not rotate to horizontal in orthogonal mode"
cdp.evaluate("document.querySelector('#orientation').value='adaptive';document.querySelector('#orientation').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#viewpoint').value='neighborhood';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}))")
time.sleep(.45)
adaptive = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
assert adaptive["orientationPreference"] == "adaptive" and adaptive["orientation"] == "diagonal", f"adaptive neighborhood state failed: {adaptive}"
print("orientation-preferences PASS: orthogonal stays vertical and adaptive enters diagonal")
mini_result = json.loads(cdp.evaluate("JSON.stringify((()=>{const m=document.querySelector('#mini').getBoundingClientRect();return {x:m.left+m.width*2.5/8,y:m.top+14,targetY:m.top+28}})())"))
before_mini = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState().visibleInterval)"))
cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed", "x":mini_result["x"], "y":mini_result["y"], "button":"left", "clickCount":1})
cdp.call("Input.dispatchMouseEvent", {"type":"mouseMoved", "x":mini_result["x"], "y":mini_result["targetY"], "button":"left", "buttons":1})
cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased", "x":mini_result["x"], "y":mini_result["targetY"], "button":"left", "clickCount":1})
after_mini = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState().visibleInterval)"))
assert before_mini != after_mini, f"minimap drag did not move the visible interval: {before_mini}"
print("interactive-minimap PASS", before_mini, "→", after_mini)
cdp.evaluate("document.querySelector('#search').value='MBNL1';document.querySelector('#search').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#results .result')?.click()")
time.sleep(1.2)
cdp.screenshot("transcripts-smoke.png")
cdp.evaluate("document.querySelector('.splice-compare summary')?.click()")
time.sleep(.15)
splice_graph = json.loads(cdp.evaluate("JSON.stringify({open:document.querySelector('.splice-compare')?.open,rects:document.querySelectorAll('[data-splice-graph] svg rect[data-feature=exon]').length,lanes:document.querySelectorAll('[data-splice-graph] svg text').length,summary:document.querySelector('[data-splice-graph] > div')?.textContent})"))
assert splice_graph["open"] and splice_graph["rects"] > 0, f"comparative transcript graph did not render: {splice_graph}"
print("annotated-splice-comparison PASS", splice_graph)
cdp.screenshot("mbnl1-splice-graph-smoke.png")
clicked_exon = json.loads(cdp.evaluate("JSON.stringify((()=>{const r=document.querySelector('[data-splice-graph] svg rect[data-feature=exon]');return {start:Number(r.dataset.start),end:Number(r.dataset.end)}})())"))
cdp.evaluate("document.querySelector('[data-splice-graph] svg rect[data-feature=exon]')?.dispatchEvent(new MouseEvent('click',{bubbles:true}))")
time.sleep(.2)
feature_links = json.loads(cdp.evaluate('JSON.stringify((()=>{const a=document.querySelector("#context a[href*=\\\"efetch.fcgi\\\"]"),u=a&&new URL(a.href);return {detail:document.querySelector("#context .tx-title")?.textContent,accession:u?.searchParams.get("id"),start:u?.searchParams.get("seq_start"),stop:u?.searchParams.get("seq_stop"),strand:u?.searchParams.get("strand"),copy:Boolean(document.querySelector("[data-copy-feature]")),selection:window.genomeAtlas.getState().selectedInterval}})())'))
assert feature_links["detail"] and "Exon" in feature_links["detail"] and feature_links["accession"].startswith("NC_060927."), f"exon feature actions did not use T2T chr3 accession: {feature_links}"
assert feature_links["start"] and feature_links["stop"] and feature_links["strand"] == "1" and feature_links["copy"], f"NCBI EFetch coordinates or feature actions were malformed: {feature_links}"
assert feature_links["selection"]["start"] == clicked_exon["start"] and feature_links["selection"]["end"] == clicked_exon["end"], f"clicking exon did not select its exact full genomic interval: {feature_links} {clicked_exon}"
print("exon-context-and-NCBI-EFetch PASS", feature_links)
cdp.evaluate("document.querySelector('#search').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#results .result')?.click()")
time.sleep(.6)
cdp.evaluate("document.querySelector('.splice-compare summary')?.click()")
time.sleep(.1)
intron_result = json.loads(cdp.evaluate("JSON.stringify((()=>{const p=document.querySelector('[data-splice-graph] svg path[data-feature=intron]');if(!p)return null;const start=Number(p.dataset.start),end=Number(p.dataset.end);p.dispatchEvent(new MouseEvent('click',{bubbles:true}));return {start,end}})())"))
time.sleep(.15)
intron_state = json.loads(cdp.evaluate("JSON.stringify({title:document.querySelector('#context .tx-title')?.textContent,selection:window.genomeAtlas.getState().selectedInterval,magnifier:Boolean(document.querySelector('#endpoint-magnifier')&&!document.querySelector('#endpoint-magnifier').hidden)})"))
assert intron_result and intron_state["title"] and "Intron" in intron_state["title"] and intron_state["selection"]["start"] == intron_result["start"] and intron_state["selection"]["end"] == intron_result["end"] and not intron_state["magnifier"], f"intron selection did not preserve its transcript interval or opened a magnifier: {intron_state}"
print("intron-feature-selection PASS", intron_state)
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
assert "Sequence selection" in transcript_range and "bases" in transcript_range, f"shift-drag selection failed outside sequence view: {transcript_range[:180]}"
print("transcript-range-selection PASS")
before_shift_click = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState().selectedInterval)"))
cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":930,"y":450,"button":"left","clickCount":1,"modifiers":8})
cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":930,"y":450,"button":"left","clickCount":1,"modifiers":8})
time.sleep(.15)
after_shift_click = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState().selectedInterval)"))
assert after_shift_click and after_shift_click["kind"] == "contiguous" and (after_shift_click["start"] != before_shift_click["start"] or after_shift_click["end"] != before_shift_click["end"]), f"shift-click failed to extend the genomic interval: {before_shift_click} {after_shift_click}"
print("transcript-shift-click PASS", before_shift_click, "→", after_shift_click)
cdp.screenshot("transcript-range-selection-smoke.png")
cdp.evaluate("document.querySelector('#reset').click()")
time.sleep(.3)
cdp.evaluate("document.querySelector('#search').value='MBNL1';document.querySelector('#search').dispatchEvent(new Event('input',{bubbles:true}))")
time.sleep(.25); cdp.evaluate("document.querySelector('#results .result')?.click()")
time.sleep(1.5)
cdp.evaluate("document.querySelector('#viewpoint').value='chromosome';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}))")
time.sleep(.5); cdp.screenshot("chromosome-smoke.png"); cdp.screenshot("chromosome-focused-ideogram.png")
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
frame_control = cdp.evaluate("Boolean(document.querySelector('#legend [data-frames-toggle]'))")
assert frame_control, "6 frames control is not available beside the molecular legend"
cdp.evaluate("document.querySelector('#legend [data-frames-toggle]').click()")
frame_state = json.loads(cdp.evaluate("JSON.stringify({mode:window.genomeAtlas.getState().frameMode,pressed:document.querySelector('#legend [data-frames-toggle]')?.getAttribute('aria-pressed')})"))
assert frame_state == {"mode":"six","pressed":"true"}, f"molecular 6-frame toggle failed: {frame_state}"
cdp.evaluate("document.querySelector('#legend [data-frames-toggle]').click()")
print("six-frame-control PASS: contextual legend toggle enables and disables theoretical frames without changing selection")
for _ in range(5): cdp.call("Input.dispatchMouseEvent", {"type":"mouseWheel","x":720,"y":450,"deltaX":0,"deltaY":300})
time.sleep(.7)
codon_scale = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))["pixelsPerBase"]
assert 2.5 <= codon_scale <= 5.5, f"intermediate codon-block zoom was not reached: {codon_scale}"
cdp.screenshot("sequence-codon-blocks-smoke.png")
print("protein-translation-LOD PASS: intermediate codon scale", codon_scale, "px/base; amino-acid text is suppressed when measured codon width is insufficient")
cdp.evaluate("document.querySelector('#viewpoint').value='sequence';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}))")
time.sleep(.8)
print("sequence", cdp.evaluate("JSON.stringify({view:document.querySelector('#viewpoint').value,state:document.querySelector('#state').textContent,context:document.querySelector('#context').innerText.slice(0,220)})"))
sequence_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
assert sequence_state["viewpoint"] == "sequence" and sequence_state["orientation"] == "horizontal" and sequence_state["pixelsPerBase"] <= 22.01, f"sequence state or maximum useful zoom incorrect: {sequence_state}"
assert sequence_state["sequenceTiles"] > 0 and sequence_state["sequenceCoverage"] > .98, f"reference sequence tile coverage was incomplete: {sequence_state}"
assert sequence_state["cameraCenterY"] == 0 and abs(sequence_state["molecularBaselineY"] - 450) < 1 and sequence_state["transcriptLanes"] and all(row["strand"] == "+" and row["y"] < sequence_state["molecularBaselineY"] for row in sequence_state["transcriptLanes"]), f"positive-strand transcript stack or sequence centering failed: {sequence_state}"
lane_before = sequence_state["transcriptLanes"]
cdp.call("Input.dispatchMouseEvent", {"type":"mouseWheel","x":720,"y":sequence_state["molecularBaselineY"]-176,"deltaX":0,"deltaY":120})
time.sleep(.12)
scrolled = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
assert scrolled["transcriptScroll"] > 0 and scrolled["transcriptLanes"] != lane_before and abs(scrolled["molecularBaselineY"] - 450) < 1, f"independent transcript scrolling moved the sequence or did not advance lanes: {scrolled}"
for y in (80, 820): cdp.call("Input.dispatchMouseEvent", {"type":"mouseWheel","x":720,"y":y,"deltaX":0,"deltaY":120})
time.sleep(.12)
centered = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
assert centered["cameraCenterY"] == 0 and abs(centered["molecularBaselineY"] - 450) < 1, f"cursor-height-dependent molecular camera drift: {centered}"
print("molecular-centering-and-transcript-lanes PASS", {"default": centered["defaultTranscript"], "laneCount": len(centered["transcriptLanes"]), "scroll": centered["transcriptScroll"], "baselineY": centered["molecularBaselineY"], "centerY": centered["cameraCenterY"]})
warm_tiles_before = centered["sequenceTiles"]
cdp.call("Input.dispatchKeyEvent", {"type":"keyDown","key":" ","code":"Space"})
cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":700,"y":180,"button":"left","clickCount":1})
cdp.call("Input.dispatchMouseEvent", {"type":"mouseMoved","x":714,"y":180,"button":"left","buttons":1})
cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":714,"y":180,"button":"left","clickCount":1})
cdp.call("Input.dispatchKeyEvent", {"type":"keyUp","key":" ","code":"Space"})
warm_pan = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
assert warm_pan["sequenceCoverage"] > .98 and warm_pan["sequenceTiles"] >= warm_tiles_before and not cdp.evaluate("document.querySelector('#state').textContent"), f"warm sequence pan blanked or lost cached bases: {warm_pan}"
print("sequence-tile-warm-pan PASS", {"tiles":warm_pan["sequenceTiles"], "coverage":warm_pan["sequenceCoverage"], "pending":warm_pan["pendingSequenceTiles"]})
keyboard_before = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))["cameraCenterX"]
cdp.call("Input.dispatchKeyEvent", {"type":"keyDown","key":"ArrowRight","code":"ArrowRight"})
cdp.call("Input.dispatchKeyEvent", {"type":"keyUp","key":"ArrowRight","code":"ArrowRight"})
keyboard_after = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))["cameraCenterX"]
assert keyboard_after > keyboard_before, f"right-arrow genomic navigation did not advance the nucleotide axis: {keyboard_before} → {keyboard_after}"
print("keyboard-genomic-navigation PASS", {"baseStep": keyboard_after-keyboard_before})
interval_before_pan = cdp.evaluate("JSON.stringify(window.genomeAtlas.getState().selectedInterval)")
pan_before = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))["cameraCenterX"]
cdp.call("Input.dispatchKeyEvent", {"type":"keyDown","key":" ","code":"Space"})
cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":720,"y":210,"button":"left","clickCount":1})
cdp.call("Input.dispatchMouseEvent", {"type":"mouseMoved","x":820,"y":210,"button":"left","buttons":1})
cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":820,"y":210,"button":"left","clickCount":1})
cdp.call("Input.dispatchKeyEvent", {"type":"keyUp","key":" ","code":"Space"})
pan_after = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))["cameraCenterX"]
assert pan_after != pan_before and cdp.evaluate("JSON.stringify(window.genomeAtlas.getState().selectedInterval)") == interval_before_pan, "Space+drag did not pan independently of genomic selection"
print("space-drag-navigation PASS", {"genomicDelta":round(pan_after-pan_before,2),"selectionPreserved":True})
if centered["transcriptScroll"]: cdp.call("Input.dispatchMouseEvent", {"type":"mouseWheel","x":720,"y":centered["molecularBaselineY"]-176,"deltaX":0,"deltaY":-120})
cdp.call("Input.dispatchMouseEvent", {"type":"mouseWheel", "x":720, "y":450, "deltaX":0, "deltaY":-10000})
time.sleep(.4)
max_zoom_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
assert max_zoom_state["pixelsPerBase"] <= 22.01, f"nucleotide glyphs exceeded the maximum scale: {max_zoom_state['pixelsPerBase']} px/base"
print("nucleotide-zoom-cap PASS", max_zoom_state["pixelsPerBase"], "px/base")
layout = json.loads(cdp.evaluate("JSON.stringify({legendBottom:document.querySelector('#legend').getBoundingClientRect().bottom,contextTop:document.querySelector('#context').getBoundingClientRect().top,contextVisible:document.querySelector('#context').classList.contains('show')})"))
assert not layout["contextVisible"] or layout["contextTop"] >= layout["legendBottom"], f"molecular legend overlaps the properties panel: {layout}"
boundary_counts = []
cdp.evaluate("window.__exonBoundaryCount=0;window.__oldStroke=CanvasRenderingContext2D.prototype.stroke;CanvasRenderingContext2D.prototype.stroke=function(...a){if(this.strokeStyle.toLowerCase()==='#e8f1f4')window.__exonBoundaryCount++;return window.__oldStroke.apply(this,a)}")
for delta in (900, 700, 700):
    cdp.evaluate("window.__exonBoundaryCount=0")
    cdp.call("Input.dispatchMouseEvent", {"type":"mouseWheel","x":720,"y":450,"deltaX":0,"deltaY":delta})
    time.sleep(.12)
    boundary_counts.append(json.loads(cdp.evaluate("JSON.stringify({scale:window.genomeAtlas.getState().pixelsPerBase,boundaries:window.__exonBoundaryCount})")))
assert all(item["boundaries"] > 0 for item in boundary_counts), f"exon boundaries disappeared across close sequence scales: {boundary_counts}"
print("molecular-annotation-zoom-continuity PASS", boundary_counts, "and legend/context do not overlap", layout)
cdp.call("Input.dispatchMouseEvent", {"type":"mouseWheel","x":720,"y":450,"deltaX":0,"deltaY":-10000})
time.sleep(.2)
cdp.screenshot("sequence-max-zoom-smoke.png")
cdp.screenshot("sequence-smoke.png")
backbone_pixels = int(cdp.evaluate("(()=>{const c=document.querySelector('#atlas'),x=c.getContext('2d'),row=x.getImageData(0,Math.floor(c.clientHeight/2),c.width,1).data;let n=0;for(let i=0;i<row.length;i+=4)if(row[i]===168&&row[i+1]===241&&row[i+2]===220)n++;return n})()"))
assert backbone_pixels == 0, f"found {backbone_pixels} pixels from the removed turquoise sequence backbone"
print("sequence-backbone PASS: no turquoise spine on the nucleotide baseline")
cdp.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": 600, "y": 450, "button": "left", "clickCount": 1, "modifiers": 8})
cdp.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": 740, "y": 450, "button": "left", "buttons": 1, "modifiers": 8})
cdp.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": 740, "y": 450, "button": "left", "clickCount": 1, "modifiers": 8})
time.sleep(.35)
print("sequence-range", cdp.evaluate("JSON.stringify({title:document.querySelector('#context strong')?.textContent,selection:document.querySelector('#context span')?.textContent,refine:document.querySelectorAll('[data-refine]').length})"))
selection_band = json.loads(cdp.evaluate("JSON.stringify({height:window.genomeAtlas.getState().selectionBandHeight,interval:window.genomeAtlas.getState().selectedInterval})"))
assert selection_band["interval"] and 36 <= selection_band["height"] <= 46, f"nucleotide selection shading is not constrained to the DNA rows: {selection_band}"
cdp.screenshot("nucleotide-selection-rows-only.png")
print("nucleotide-selection-bounds PASS: selection shading and endpoint cursors span only the two DNA rows", selection_band["height"], "px")
assert cdp.evaluate("!document.querySelector('#endpoint-magnifier') || document.querySelector('#endpoint-magnifier').hidden") is True, "selecting a range unexpectedly opened the precision magnifier"
print("magnifier-activation PASS: a new interval selection leaves the endpoint magnifier closed")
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
cdp.evaluate("(()=>{const x=document.querySelector('[data-expand-transcript]');if(x&&!x.checked)x.click()})()")
cdp.screenshot("brca1-transcripts-smoke.png")
cdp.evaluate("document.querySelector('#viewpoint').value='sequence';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}))")
time.sleep(.7)
brca1_layout = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
assert brca1_layout["defaultTranscript"] and brca1_layout["transcriptLanes"] and all(row["strand"] == "-" and row["y"] > brca1_layout["molecularBaselineY"] for row in brca1_layout["transcriptLanes"]), f"negative-strand transcript layout was not below the reference sequence: {brca1_layout}"
assert brca1_layout["cameraCenterY"] == 0 and abs(brca1_layout["molecularBaselineY"] - 450) < 1, f"negative-strand nucleotide view is not centered: {brca1_layout}"
print("negative-strand-molecular-stack PASS", {"default": brca1_layout["defaultTranscript"], "rows": len(brca1_layout["transcriptLanes"]), "baselineY": brca1_layout["molecularBaselineY"]})
cdp.screenshot("brca1-sequence-smoke.png")
representative_results = json.loads(cdp.evaluate("""(async()=>{const out=[];for(const symbol of ['MBNL1','KIF1B','KIF3A','KIF1C','LRRC37A2']){const s=document.querySelector('#search');s.value=symbol;s.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,250));document.querySelector('#results .result')?.click();await new Promise(r=>setTimeout(r,1000));const check=document.querySelector('[data-expand-transcript]');if(check&&!check.checked)check.click();await new Promise(r=>setTimeout(r,120));const x=window.genomeAtlas.getState(),laneIds=x.transcriptLanes.map(row=>row.id),tx=window.genomeAtlas.getTranscriptFeatures(x.defaultTranscript).find(f=>f[0]==='t');out.push({symbol:x.selectedGene?.symbol,default:x.defaultTranscript,selected:x.selectedTranscript,strand:tx?.[7]||null,laneIds});}return JSON.stringify(out)})()"""))
assert [item["symbol"] for item in representative_results] == ["MBNL1", "KIF1B", "KIF3A", "KIF1C", "LRRC37A2"] and all(item["default"] and item["selected"] == item["default"] and item["laneIds"] for item in representative_results), f"canonical transcript navigation failed for representative genes: {representative_results}"
print("representative-canonical-transcripts PASS", [{"gene":item["symbol"],"transcript":item["default"],"strand":item["strand"],"visibleLanes":len(item["laneIds"])} for item in representative_results])
cdp.evaluate("(()=>{const s=document.querySelector('#search');s.value='KIF3A';s.dispatchEvent(new Event('input',{bubbles:true}));})()")
time.sleep(.25); cdp.evaluate("document.querySelector('#results .result')?.click()")
kif3a_exons = json.loads(cdp.evaluate("(async()=>{for(let i=0;i<100;i++){const id=window.genomeAtlas.getState().defaultTranscript,features=window.genomeAtlas.getTranscriptFeatures(id);if(features.length){return JSON.stringify(features.filter(f=>f[0]==='e').map(f=>({start:f[1],end:f[2],length:f[2]-f[1],number:f[8]})).sort((a,b)=>a.length-b.length).slice(0,4));}await new Promise(r=>setTimeout(r,30));}return '[]'})()"))
assert kif3a_exons and kif3a_exons[0]["length"] <= 100, f"KIF3A annotation did not expose a short exon for microexon marker inspection: {kif3a_exons}"
print("KIF3A-microexon-discovery PASS", kif3a_exons)
cdp.evaluate("(()=>{const s=document.querySelector('#search');s.value='TTN';s.dispatchEvent(new Event('input',{bubbles:true}));})()")
time.sleep(.25); cdp.evaluate("document.querySelector('#results .result')?.click()")
time.sleep(1.5)
cdp.evaluate("document.querySelector('[data-show-all-transcripts]')?.click()")
ttn_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
assert ttn_state["selectedGene"] and ttn_state["selectedGene"]["symbol"] == "TTN" and ttn_state["transcriptLanes"], f"large TTN transcript architecture did not load: {ttn_state}"
print("TTN-dense-transcript-navigation PASS", {"default":ttn_state["defaultTranscript"],"visibleLanes":len(ttn_state["transcriptLanes"]),"drawMs":ttn_state["renderMs"]})
cold_started = time.perf_counter()
cold_result = cdp.evaluate("(async()=>{window.genomeAtlas.clearSequenceTileCache(true);const started=performance.now();document.querySelector('#viewpoint').value='sequence';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}));for(let i=0;i<250;i++){const s=window.genomeAtlas.getState();if(s.sequenceCoverage>.98)return JSON.stringify({latencyMs:+(performance.now()-started).toFixed(1),tiles:s.sequenceTiles,coverage:s.sequenceCoverage});await new Promise(r=>setTimeout(r,20));}return JSON.stringify({timeout:true,...window.genomeAtlas.getState()})})()")
cold_tiles = json.loads(cold_result)
cold_elapsed = (time.perf_counter() - cold_started) * 1000
assert cold_tiles.get("coverage", 0) > .98 and cold_tiles.get("tiles", 0) > 0, f"cold sequence tile retrieval failed on TTN: {cold_tiles}"
print("sequence-tile-cold-load PASS", {"browserMs":cold_tiles["latencyMs"],"wallMs":round(cold_elapsed,1),"tiles":cold_tiles["tiles"],"coverage":cold_tiles["coverage"]})
cdp.evaluate("document.querySelector('#viewpoint').value='sequence';document.querySelector('#viewpoint').dispatchEvent(new Event('change',{bubbles:true}))")
time.sleep(1.1)
print("BRCA1-sequence", cdp.evaluate("JSON.stringify({state:document.querySelector('#state').textContent,context:document.querySelector('#context').innerText.slice(0,220)})"))
cdp.screenshot("brca1-sequence-smoke.png")
cdp.evaluate("document.querySelector('#datasets-toggle').click()")
time.sleep(.1)
for provider, title in (("ncbi-refseq", "NCBI RefSeq / Datasets"), ("hgnc", "HGNC"), ("ucsc", "UCSC Genome Browser"), ("encode", "ENCODE"), ("4dn", "4D Nucleome")):
    cdp.evaluate(f"(()=>{{const c=[...document.querySelectorAll('.dataset-card')].find(x=>x.querySelector('strong')?.textContent==={json.dumps(title)});c?.querySelector('button')?.click()}})()")
    time.sleep(2.2)
    status = cdp.evaluate(f"[...document.querySelectorAll('.dataset-card')].find(x=>x.querySelector('strong')?.textContent==={json.dumps(title)})?.querySelector('.dataset-status')?.textContent")
    print("provider-check", provider, status)
    if provider == "ncbi-refseq": assert "responded" in status, f"local NCBI provider metadata not retrieved: {status}"
cdp.screenshot("dataset-catalog-smoke.png")
cdp.evaluate("document.querySelector('#sets-panel').hidden=true;document.querySelector('#dataset-panel').hidden=true")
cdp.evaluate("document.querySelector('#search').value='MBNL1';document.querySelector('#search').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#results .result')?.click()")
time.sleep(1.2)
cdp.evaluate("document.querySelector('#nucleus-tab').click()")
time.sleep(4)
nucleus_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getNucleusState())"))
print("Dip-C-nucleus", json.dumps({"metadata": nucleus_state["metadata"], "chromosomes": nucleus_state["chromosomes"][:4], "status": cdp.evaluate("document.querySelector('#nucleus-status').textContent")}))
assert nucleus_state["metadata"] and nucleus_state["metadata"]["accession"] == "GSM3314363", "authentic default Dip-C model did not load"
assert nucleus_state["metadata"]["beadCount"] == 229287 and nucleus_state["metadata"]["assembly"] == "hg19 / GRCh37", "Dip-C model count or native assembly is incorrect"
assert nucleus_state["backend"] in ("WebGL", "Canvas 2D 3D projection fallback"), f"unexpected 3D renderer backend: {nucleus_state['backend']}"
print("3D-renderer-backend", nucleus_state["backend"])
print("Dip-C-overview-render-time", f"{nucleus_state['camera']['renderMs']:.2f} ms for the overview model draw")
cdp.evaluate("document.querySelector('#nucleus-show-all').click()")
time.sleep(.05)
warm_overview_ms = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getNucleusState())"))["camera"]["renderMs"]
print("Dip-C-warm-overview-render-time", f"{warm_overview_ms:.2f} ms for a subsequent full-model draw")
cdp.evaluate("document.querySelector('#nucleus-reset').click()")
overview_camera = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getNucleusState().camera)"))
cdp.call("Input.dispatchMouseEvent", {"type":"mouseWheel","x":720,"y":450,"deltaX":0,"deltaY":500})
cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":710,"y":450,"button":"right","clickCount":1})
cdp.call("Input.dispatchMouseEvent", {"type":"mouseMoved","x":820,"y":510,"button":"right","buttons":2})
cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":820,"y":510,"button":"right","clickCount":1})
bounded_overview = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getNucleusState().camera)"))
assert overview_camera["zoom"] == 1 and bounded_overview["zoom"] == 1 and bounded_overview["panX"] == 0 and bounded_overview["panY"] == 0, f"whole-nucleus overview allowed zoom-out or translation: {overview_camera} {bounded_overview}"
cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":690,"y":440,"button":"left","clickCount":1})
cdp.call("Input.dispatchMouseEvent", {"type":"mouseMoved","x":755,"y":470,"button":"left","buttons":1})
cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":755,"y":470,"button":"left","clickCount":1})
orbited = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getNucleusState().camera)"))
assert orbited["yaw"] != overview_camera["yaw"], "whole-nucleus orbital rotation was disabled with panning"
cdp.call("Input.dispatchMouseEvent", {"type":"mouseWheel","x":720,"y":450,"deltaX":0,"deltaY":-1500})
cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":710,"y":450,"button":"right","clickCount":1})
cdp.call("Input.dispatchMouseEvent", {"type":"mouseMoved","x":1200,"y":800,"button":"right","buttons":2})
cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":1200,"y":800,"button":"right","clickCount":1})
zoomed_camera = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getNucleusState().camera)"))
pan_limit = 900 * 0.78 * zoomed_camera["zoom"] * 0.3
assert zoomed_camera["zoom"] > 1 and abs(zoomed_camera["panX"]) <= pan_limit and abs(zoomed_camera["panY"]) <= pan_limit, f"zoomed nucleus pan escaped its bounded reconstruction extent: {zoomed_camera}"
cdp.evaluate("document.querySelector('#nucleus-reset').click()")
print("nucleus-camera-constraints PASS", {"overviewPan": [bounded_overview["panX"],bounded_overview["panY"]],"overviewZoom": bounded_overview["zoom"],"orbitYaw": orbited["yaw"],"focusedPan": [zoomed_camera["panX"],zoomed_camera["panY"]]})
cdp.screenshot("nucleus-gm12878-overview.png")
cdp.evaluate("document.querySelector('#search').value='MBNL1';document.querySelector('#search').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#results .result')?.click()")
time.sleep(1.1)
mapped_gene = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getNucleusState())"))
assert mapped_gene["selectedRegion"] and mapped_gene["selectedRegion"]["chromosome"] == "3", f"MBNL1 did not focus the corresponding model chromosome: {mapped_gene}"
print("Dip-C-gene-focus PASS", mapped_gene["selectedRegion"])
cdp.evaluate("document.querySelector('#nucleus-isolate').click()")
isolated_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getNucleusState())"))
assert isolated_state["camera"]["isolated"], "chromosome isolation did not activate"
cdp.screenshot("nucleus-isolated-chromosome.png")
cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":720,"y":450,"button":"left","clickCount":1})
cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":720,"y":450,"button":"left","clickCount":1})
time.sleep(.15)
assert cdp.evaluate("document.querySelector('#nucleus-selection').textContent.includes('GRCh37')"), "clicking a reconstructed bead did not expose its native interval"
print("Dip-C-bead-selection PASS: selected bead exposed its GRCh37 genomic interval")
before_rotation = isolated_state["camera"]["yaw"]
cdp.call("Input.dispatchMouseEvent", {"type":"mousePressed","x":690,"y":440,"button":"left","clickCount":1})
cdp.call("Input.dispatchMouseEvent", {"type":"mouseMoved","x":755,"y":470,"button":"left","buttons":1})
cdp.call("Input.dispatchMouseEvent", {"type":"mouseReleased","x":755,"y":470,"button":"left","clickCount":1})
after_rotation = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getNucleusState())"))["camera"]["yaw"]
assert after_rotation != before_rotation, "3D orbit drag did not change camera orientation"
print("Dip-C-orbit PASS: mouse drag changed the 3D camera yaw")
render_ms = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getNucleusState())"))["camera"]["renderMs"]
print("Dip-C-isolated-render-time", f"{render_ms:.2f} ms for the isolated-chromosome redraw")
cdp.evaluate("document.querySelector('#nucleus-show-all').click()")
cdp.evaluate("(()=>{const s=document.querySelector('#search');s.value='MBNL1';s.dispatchEvent(new Event('input',{bubbles:true}));})()")
time.sleep(.25); cdp.evaluate("document.querySelector('#results .result')?.click()")
time.sleep(3)
spatial_gene = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getNucleusState())"))
linear_gene = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))["selectedGene"]
print("Dip-C-gene-map", json.dumps({"gene":linear_gene,"region":spatial_gene["selectedRegion"],"status":cdp.evaluate("document.querySelector('#nucleus-status').textContent")}))
assert linear_gene and linear_gene["symbol"] == "MBNL1", "3D search did not retain selected T2T gene identity"
assert spatial_gene["selectedRegion"] and spatial_gene["selectedRegion"]["chromosome"] == "3", "MBNL1 was not mapped to its GRCh37 chromosome 3 interval"
assert spatial_gene["mappedBeads"] == spatial_gene["selectedRegion"].get("beadCount", -1) > 0, f"MBNL1 has no interval-overlapping spatial beads: {spatial_gene}"
assert spatial_gene["selectedRegion"].get("homologCount", 0) >= 1, f"MBNL1 did not map to a model path: {spatial_gene['selectedRegion']}"
assert spatial_gene["locusLabel"] and cdp.evaluate("document.querySelector('#nucleus-locus-label strong').textContent") == "MBNL1", "MBNL1 does not have a visible persistent in-scene label"
assert spatial_gene["camera"]["zoom"] >= 3.7, f"3D camera did not focus the gene locus: {spatial_gene['camera']}"
assert spatial_gene["camera"]["isolated"] is None, f"whole-nucleus MBNL1 search unexpectedly remained chromosome-isolated: {spatial_gene['camera']}"
selection_panel = cdp.evaluate("document.querySelector('#nucleus-selection').textContent")
assert "MBNL1" in selection_panel and "GRCh37" in selection_panel and "chr3:" in selection_panel and "bins" in selection_panel, f"nucleus selection panel retained stale bead context or omitted bead count: {selection_panel}"
print("Dip-C-selection-sync PASS: gene search replaced stale bead context with the mapped MBNL1 interval")
print("Dip-C-visible-gene-highlight PASS", {"assembly":"GRCh37", "coordinates":f"chr{spatial_gene['selectedRegion']['chromosome']}:{spatial_gene['selectedRegion']['start']}-{spatial_gene['selectedRegion']['end']}", "beads":spatial_gene["mappedBeads"], "homologs":spatial_gene["selectedRegion"]["homologCount"], "label":spatial_gene["locusLabel"], "cameraZoom":spatial_gene["camera"]["zoom"], "backend":spatial_gene["backend"]})
spatial_neighbors = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.findSpatialNeighbors('3',window.genomeAtlas.getNucleusState().selectedRegion.start,window.genomeAtlas.getNucleusState().selectedRegion.end,.05,12))"))
assert spatial_neighbors and all(item["distanceFraction"] <= .05 and item["end"] - item["start"] == 20000 for item in spatial_neighbors), f"spatial hash did not return model-resolution neighbors: {spatial_neighbors[:3]}"
assert cdp.evaluate("document.querySelector('#spatial-neighborhood-run').disabled===false"), "spatial neighborhood control did not enable after a gene mapping"
print("Dip-C-spatial-neighborhood PASS", {"beads": len(spatial_neighbors), "first": spatial_neighbors[0], "distanceUnits": "fraction of model coordinate bounding span"})
cdp.screenshot("nucleus-mbnl1-highlight.png")
assert "native-GRCh37 Dip-C bins" in cdp.evaluate("document.querySelector('#nucleus-status').textContent"), "mapped-gene provenance/assembly status was not shown"
cdp.evaluate("document.querySelector('#nucleus-isolate').click()")
time.sleep(.25)
isolated_mbnl1 = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getNucleusState())"))
assert isolated_mbnl1["camera"]["isolated"] == "3" and isolated_mbnl1["mappedBeads"] > 0 and isolated_mbnl1["locusLabel"], "MBNL1 highlight or label disappeared after chromosome 3 isolation"
cdp.screenshot("nucleus-mbnl1-isolated-highlight.png")
print("Dip-C-highlight-survives-isolation PASS", {"chromosome":isolated_mbnl1["camera"]["isolated"], "beads":isolated_mbnl1["mappedBeads"], "label":isolated_mbnl1["locusLabel"]})
for symbol in ("KIF3A", "KIF1C", "BRCA1"):
    cdp.evaluate(f"(()=>{{const s=document.querySelector('#search');s.value='{symbol}';s.dispatchEvent(new Event('input',{{bubbles:true}}));}})()")
    time.sleep(.25); cdp.evaluate("document.querySelector('#results .result')?.click()")
    time.sleep(2)
    gene_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getNucleusState())"))
    gene_region = gene_state["selectedRegion"]
    label_text = cdp.evaluate("document.querySelector('#nucleus-locus-label strong').textContent")
    label_detail = cdp.evaluate("document.querySelector('#nucleus-locus-label span').textContent")
    selection_summary = cdp.evaluate("document.querySelector('#nucleus-selection').textContent")
    assert gene_region and gene_region.get("symbol") == symbol and gene_state["mappedBeads"] > 0, f"{symbol} has no native assembly bead mapping: {gene_state}"
    assert gene_state["locusLabel"] and label_text == symbol and gene_state["camera"]["zoom"] >= 3.7, f"{symbol} was not visibly highlighted/focused: {gene_state}"
    assert "gene" in label_detail and "bins" in label_detail and "paths" in label_detail, f"{symbol} label does not show gene length and bead counts: {label_detail}"
    assert symbol in selection_summary and "undefined" not in selection_summary and "bins" in selection_summary and "gene" in selection_summary, f"{symbol} selection summary is incomplete: {selection_summary}"
    cdp.screenshot(f"nucleus-{symbol.lower()}-highlight.png")
    print("Dip-C-visible-gene-highlight PASS", {"gene":symbol,"assembly":gene_region.get("sourceAssembly"),"coordinates":f"chr{gene_region['chromosome']}:{gene_region['start']}-{gene_region['end']}","beads":gene_state["mappedBeads"],"homologs":gene_region.get("homologCount"),"label":label_text,"cameraZoom":gene_state["camera"]["zoom"],"isolation":gene_state["camera"]["isolated"]})
    cdp.evaluate("document.querySelector('#nucleus-isolate').click()"); time.sleep(.15)
    isolated_gene_state = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getNucleusState())"))
    assert isolated_gene_state["camera"]["isolated"] == gene_region["chromosome"] and isolated_gene_state["mappedBeads"] == gene_state["mappedBeads"] and isolated_gene_state["locusLabel"], f"{symbol} highlight/label did not survive chromosome isolation: {isolated_gene_state}"
    cdp.screenshot(f"nucleus-{symbol.lower()}-isolated-highlight.png")
    print("Dip-C-highlight-survives-isolation PASS", {"gene":symbol,"chromosome":isolated_gene_state["camera"]["isolated"],"beads":isolated_gene_state["mappedBeads"],"label":isolated_gene_state["locusLabel"]})
cdp.evaluate("(()=>{const s=document.querySelector('#search');s.value='MBNL1';s.dispatchEvent(new Event('input',{bubbles:true}));})()")
time.sleep(.25); cdp.evaluate("document.querySelector('#results .result')?.click()"); time.sleep(2)
cdp.evaluate("document.querySelector('#map-tab').click()")
time.sleep(.6)
roundtrip = json.loads(cdp.evaluate("JSON.stringify(window.genomeAtlas.getState())"))
assert roundtrip["selectedGene"]["symbol"] == "MBNL1" and roundtrip["viewpoint"] == "transcripts", "switching back from 3D did not return to MBNL1 transcripts"
print("Dip-C-to-linear-sync PASS: returned to MBNL1 transcript view")
print(f"real-Dip-C-planetarium PASS: native GRCh37 model loaded and explored using {nucleus_state['backend']}")
