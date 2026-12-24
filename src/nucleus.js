const CHR_COLORS = ["#71d7bb", "#8eaee5", "#d8a1c5", "#e4bd74", "#77aeb8", "#c38fd5", "#e88772", "#90bf76", "#cf9b69", "#8ba0d1", "#c7c46f", "#d287a4", "#79c1ad", "#a99bd1", "#d6a969", "#74a9cc", "#c9867b", "#9fbd87", "#b28bc0", "#d8aa82", "#78b9c0", "#d68daf", "#9bafe2", "#c1aa6c"];

export function parseDipC(text) {
  const groups = new Map();
  for (const line of text.split(/\r?\n/)) {
    const fields = line.trim().split(/\s+/);
    if (fields.length < 5 || fields[0].startsWith("#")) continue;
    const [chrom, pos, xs, ys, zs] = fields, bp = Number(pos), x = Number(xs), y = Number(ys), z = Number(zs);
    if (!Number.isFinite(bp + x + y + z)) continue;
    const key = chrom.replace(/^chr/i, "");
    let points = groups.get(key);
    if (!points) groups.set(key, points = []);
    points.push({ bp, x, y, z });
  }
  for (const points of groups.values()) points.sort((a, b) => a.bp - b.bp);
  if (!groups.size) throw new Error("No Dip-C rows found. Expected chromosome, position, x, y, z columns.");
  return groups;
}
function resolutionBp(value) {
  const match = value.match(/([\d.]+)\s*(kb|mb|bp)?/i);
  if (!match) return 20000;
  const n = Number(match[1]), unit = (match[2] || "bp").toLowerCase();
  return n * (unit === "mb" ? 1e6 : unit === "kb" ? 1e3 : 1);
}

async function readModelFile(file) {
  if (!file.name.endsWith(".gz")) return file.text();
  if (!("DecompressionStream" in globalThis)) throw new Error("This browser cannot decompress .gz files. Choose the uncompressed .3dg file.");
  const stream = file.stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

export function createNucleusCanvas(canvas) {
  const ctx = canvas.getContext("2d"), camera = { yaw: .35, pitch: -.2, zoom: 1, panX: 0, panY: 0, drag: null };
  let chromosomes = null, metadata = null;

  function load(groups, details) {
    chromosomes = groups;
    metadata = details;
    camera.yaw = .35; camera.pitch = -.2; camera.zoom = 1; camera.panX = 0; camera.panY = 0;
    render();
  }
  async function loadFile(file, details) {
    if (!file) return;
    load(parseDipC(await readModelFile(file)), { ...details, fileName: file.name });
  }

  function render() {
    const rect = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    if (!rect.width || !rect.height) return;
    canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = rect.width, h = rect.height;
    ctx.fillStyle = "#090d12"; ctx.fillRect(0, 0, w, h);
    if (!chromosomes) {
      ctx.textAlign = "center"; ctx.fillStyle = "#e7edf2"; ctx.font = "600 18px system-ui";
      ctx.fillText("No reconstructed genome is loaded", w / 2, h / 2 - 24);
      ctx.fillStyle = "#aab7c0"; ctx.font = "13px system-ui";
      ctx.fillText("Choose a published Dip-C .3dg file to inspect its reported coordinates.", w / 2, h / 2 + 4);
      ctx.fillText("No chromosome positions or nuclear boundary are inferred from sequence alone.", w / 2, h / 2 + 27);
      return;
    }
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const points of chromosomes.values()) for (const p of points) {
      for (const [i, value] of [p.x, p.y, p.z].entries()) { min[i] = Math.min(min[i], value); max[i] = Math.max(max[i], value); }
    }
    const center = min.map((v, i) => (v + max[i]) / 2), span = Math.max(...min.map((v, i) => max[i] - v), 1);
    const scale = Math.min(w, h) * .39 / span * camera.zoom, cx = w / 2 + camera.panX, cy = h / 2 + camera.panY;
    const cyaw = Math.cos(camera.yaw), syaw = Math.sin(camera.yaw), cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
    const project = p => {
      const x = (p.x - center[0]) * scale, y = (p.y - center[1]) * scale, z = (p.z - center[2]) * scale;
      const rx = x * cyaw - z * syaw, rz = x * syaw + z * cyaw, ry = y * cp - rz * sp, depth = y * sp + rz * cp;
      return { x: cx + rx, y: cy + ry, depth };
    };
    const ordered = [...chromosomes].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
    let ci = 0; const gapLimit = resolutionBp(metadata.resolution) * 2.5;
    for (const [name, points] of ordered) {
      const color = CHR_COLORS[ci++ % CHR_COLORS.length];
      ctx.beginPath(); let started = false, previous = null;
      for (const point of points) {
        const p = project(point);
        if (!previous || point.bp - previous.bp > gapLimit) { if (started) ctx.stroke(); ctx.beginPath(); ctx.moveTo(p.x, p.y); started = true; }
        else ctx.lineTo(p.x, p.y);
        previous = point;
      }
      ctx.strokeStyle = color + "d8"; ctx.lineWidth = 1.6; ctx.stroke();
      if (points.length) {
        const p = project(points[Math.floor(points.length / 2)]);
        ctx.fillStyle = color; ctx.font = "11px system-ui"; ctx.textAlign = "left"; ctx.fillText(`chr${name}`, p.x + 4, p.y - 3);
      }
    }
    ctx.textAlign = "left"; ctx.fillStyle = "#d9e4e9"; ctx.font = "12px system-ui";
    ctx.fillText(`${metadata.accession} · ${metadata.sample} · ${metadata.assembly} · ${metadata.resolution}`, 18, 28);
    ctx.fillStyle = "#9eacb5"; ctx.fillText("Dip-C inferred coordinates · model units · no calibrated nuclear boundary", 18, 47);
  }
  canvas.addEventListener("pointerdown", event => { canvas.setPointerCapture(event.pointerId); camera.drag = { x: event.clientX, y: event.clientY, pan: event.shiftKey || event.button === 2 }; });
  canvas.addEventListener("pointermove", event => {
    if (!camera.drag || !chromosomes) return;
    const dx = event.clientX - camera.drag.x, dy = event.clientY - camera.drag.y;
    if (camera.drag.pan) { camera.panX += dx; camera.panY += dy; }
    else { camera.yaw += dx * .008; camera.pitch = Math.max(-1.2, Math.min(1.2, camera.pitch + dy * .008)); }
    camera.drag.x = event.clientX; camera.drag.y = event.clientY; render();
  });
  canvas.addEventListener("pointerup", () => { camera.drag = null; });
  canvas.addEventListener("contextmenu", event => event.preventDefault());
  canvas.addEventListener("wheel", event => { event.preventDefault(); camera.zoom = Math.max(.2, Math.min(8, camera.zoom * Math.exp(-event.deltaY * .001))); render(); }, { passive: false });
  new ResizeObserver(render).observe(canvas);
  render();
  return { render, loadFile, get metadata() { return metadata; } };
}
