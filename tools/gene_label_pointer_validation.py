"""Exercise distinct rendered label targets using real Chrome pointer events."""
from pathlib import Path

# Reuse the local CDP connection and pointer helpers from the interaction suite.
source = Path("tools/interaction_regression_validation.py").read_text()
exec(source.split('wait_for("window.genomeAtlas?.getState().assembly"', 1)[0])
wait_for("window.genomeAtlas?.getState().assembly", label="viewer ready")
cdp.call("Emulation.setEmulatedMedia", {"features": [{"name":"prefers-reduced-motion","value":"reduce"}]})
cdp.evaluate("window.genomeAtlas.setGeneLabelHitboxDebug(true)")
seen = set()
coverage = set()
for index in range(50):
    cdp.evaluate("""(() => {
      if (document.querySelector('#gene-drawer').classList.contains('open')) document.querySelector('#gene-drawer-close').click();
      const v=document.querySelector('#viewpoint'); v.value='chromosome'; v.dispatchEvent(new Event('change'));
    })()""")
    wait_for("genomeAtlas.getState().viewpoint==='chromosome' && genomeAtlas.getGeneLabelHits().length>50")
    if index % 2:
        rect = cdp.evaluate("document.querySelector('#atlas').getBoundingClientRect().toJSON()")
        cdp.call("Input.dispatchMouseEvent", {"type":"mouseWheel","x":rect["width"]/2,"y":rect["height"]/2,"deltaX":0,"deltaY":-250})
        time.sleep(.12)
    targets = cdp.evaluate("""(() => {
      const c=document.querySelector('#atlas'),r=c.getBoundingClientRect();
      return genomeAtlas.getGeneLabelHits().map(h=>({...h,x:(h.left+h.right)/2,y:(h.top+h.bottom)/2}))
        .filter(h=>document.elementFromPoint(r.left+h.x,r.top+h.y)===c)
        .map(h=>({...h,x:h.x+r.left,y:h.y+r.top}));
    })()""")
    targets = [h for h in targets if h["id"] not in seen]
    hit = min(targets, key=lambda h: ((index % 2, h["side"], h["column"]) in coverage, h["column"]))
    if index in (0, 1):
        data = cdp.call("Page.captureScreenshot", {"format":"png"})["data"]
        Path(f"artifacts/browser-validation/gene-label-hitboxes-{index}.png").write_bytes(base64.b64decode(data))
    cdp.pointer("mouseMoved", hit["x"], hit["y"])
    assert cdp.evaluate("document.querySelector('#tooltip:not([hidden]) strong')?.textContent") == hit["gene"], hit
    click(hit["x"], hit["y"])
    wait_for(f"genomeAtlas.getState().selectedGene?.id==={json.dumps(hit['id'])} && genomeAtlas.getState().drawerGene==={json.dumps(hit['gene'])}", timeout=3, label=f"click {hit['gene']}")
    seen.add(hit["id"])
    coverage.add((index % 2, hit["side"], hit["column"]))
    print(index + 1, hit["gene"], sorted(coverage), flush=True)
