"""Check that a real pointer click selects the displayed feature interval."""
from pathlib import Path

source = Path("tools/interaction_regression_validation.py").read_text()
exec(source.split('wait_for("window.genomeAtlas?.getState().assembly"', 1)[0])
wait_for("genomeAtlas?.getState().assembly")
for symbol in ("MBNL1", "GSN", "PARP8", "LPAR1", "chr12:65,479,540-65,804,882"):
    cdp.evaluate(f"""(() => {{
      document.querySelector('#reset').click();
      const input = document.querySelector('#search'); input.value = {json.dumps(symbol)};
      input.dispatchEvent(new Event('input', {{bubbles:true}}));
    }})()""")
    try:
        wait_for("Boolean(document.querySelector('#results button'))", timeout=5, label=symbol)
        cdp.evaluate("document.querySelector('#results button').click()")
        wait_for("genomeAtlas.getState().chromosome", timeout=8)
        time.sleep(.4)
        for view in ("neighborhood", "transcripts", "sequence"):
            if not cdp.evaluate("genomeAtlas.getState().selectedGene"):
                print("NOT TESTED", symbol, "coordinate-only view has no focused gene", flush=True)
                break
            cdp.evaluate(f"document.querySelector('#viewpoint').value='{view}'; document.querySelector('#viewpoint').dispatchEvent(new Event('change'))")
            time.sleep(.5)
            wait_for("genomeAtlas.getUnifiedFeatureHits().some(h=>h.feature[3]===genomeAtlas.getState().selectedGene?.id)", timeout=12, label=f"{symbol} {view} annotations")
            for kind in ("e", "i", "s"):
                point = cdp.evaluate(f"""(() => {{
                  const c=document.querySelector('#atlas'),r=c.getBoundingClientRect();
                  for(const h of genomeAtlas.getUnifiedFeatureHits()) {{
                    const f=h.feature, p=h.path||h.segment;
                    if(f[0]!=='{kind}' || f[3]!==genomeAtlas.getState().selectedGene.id || !p) continue;
                    for(let i=1;i<p.length;i++) {{
                      const x=(p[i-1].x+p[i].x)/2,y=(p[i-1].y+p[i].y)/2;
                      if(document.elementFromPoint(r.left+x,r.top+y)!==c) continue;
                      const hit=genomeAtlas.hitTest({{x,y}});
                      if(Array.isArray(hit)&&hit.slice(0,4).every((v,j)=>v===f[j])) return {{x:r.left+x,y:r.top+y,start:f[1],end:f[2]}};
                    }}
                  }}
                }})()""")
                if not point:
                    print("NOT TESTED", symbol, view, kind, flush=True)
                    continue
                click(point["x"], point["y"])
                wait_for(f"""(()=>{{const s=genomeAtlas.getState().selectedInterval;return s?.featureType==='{kind}'&&s.start==={point['start']}&&s.end==={point['end']}}})()""", timeout=2)
                print("PASS", symbol, view, kind, point["start"], point["end"], flush=True)
    except (AssertionError, RuntimeError) as error:
        print("FAIL", symbol, error, flush=True)
