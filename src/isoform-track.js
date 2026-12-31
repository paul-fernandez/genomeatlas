/** Expanded isoforms of one gene: a scrollable layer on the map that shares its genomic x axis. */
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const TRACK_HEADER = 24;
const COMFORTABLE = 20, TIGHTEST = 4.5, OTHER_STRAND = 130;

/**
 * Fits every row between the gene and the edge of the map. The axis first moves away from the
 * track, then rows tighten, and only then does the list scroll. `near` is the distance from the
 * axis that the gene's own annotation occupies.
 */
export function isoformTrackLayout({ count, mapHeight, near, tightest = TIGHTEST }) {
  const room = mapHeight / 2 - near - 6, wanted = count * COMFORTABLE + TRACK_HEADER;
  const shift = clamp(wanted - room, 0, Math.max(0, mapHeight / 2 - OTHER_STRAND));
  const available = Math.max(TRACK_HEADER + 40, room + shift), pitch = clamp((available - TRACK_HEADER) / Math.max(1, count), tightest, COMFORTABLE);
  const height = Math.min(available, count * pitch + TRACK_HEADER);
  return { shift, pitch, height, scrolls: count * pitch + TRACK_HEADER > height + .5 };
}

/** One label per row, or one per protein when rows are too tight. Labels never overlap; pinned rows go first. */
export function isoformTrackLabels(rows, pitch, pinned = []) {
  const labels = [], place = (y, text, row) => { if (labels.every(label => Math.abs(label.y - y) >= 11)) labels.push({ y, text, row }); };
  for (const row of pinned) if (rows[row]) place((row + .5) * pitch, rows[row].label, row);
  for (let start = 0; start < rows.length;) {
    let end = start + 1;
    while (rows[start].sequence && rows[end]?.sequence === rows[start].sequence) end++;
    if (pitch >= 11 || end === start + 1) for (let row = start; row < end; row++) place((row + .5) * pitch, rows[row].label, row);
    else place((start + end) / 2 * pitch, `${rows[start].label}–${rows[end - 1].label.match(/[a-z]+$/)?.[0] || ""}`, start);
    start = end;
  }
  return labels;
}

/** `model()` returns the current rows, projection and colors, or null while the track is closed. */
export function createIsoformTrack({ map, model, hover, pick, close }) {
  const element = document.createElement("div"); element.id = "isoform-track"; element.hidden = true;
  element.innerHTML = '<header><span></span><button type="button" title="Hide isoforms on map" aria-label="Hide isoforms on map">×</button></header><div class="isoform-track-rows" tabindex="0"><div><canvas></canvas></div></div>';
  map.after(element);
  const title = element.querySelector("span"), scroller = element.querySelector(".isoform-track-rows"), sizer = scroller.firstElementChild, canvas = element.querySelector("canvas"), ctx = canvas.getContext("2d");
  let current = null, hovered = -1, revealed = null, press = null;
  element.querySelector("button").onclick = close;
  scroller.addEventListener("scroll", () => paint(), { passive: true });

  function paint() {
    if (!current) return;
    const { rows, layout, x, left, labelWidth, colors, theme, selected, outline } = current, { pitch } = layout;
    const width = scroller.clientWidth, height = scroller.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2), top = scroller.scrollTop;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); canvas.style.width = `${width}px`; canvas.style.height = `${height}px`; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, width, height);
    const first = Math.max(0, Math.floor(top / pitch)), last = Math.min(rows.length, Math.ceil((top + height) / pitch));
    const chosen = rows.findIndex(row => row.id === selected), bar = clamp(pitch - 1.5, 3, 11);
    for (let i = first; i < last; i++) {
      const row = rows[i], y = i * pitch - top, middle = y + pitch / 2;
      if (row.band) { ctx.fillStyle = theme.band; ctx.fillRect(0, y, width, pitch); }
      if (i === chosen || i === hovered) { ctx.fillStyle = i === chosen ? theme.selected : theme.hover; ctx.fillRect(0, y, width, pitch); }
      const a = x(row.start) - left, b = x(row.end) - left;
      ctx.globalAlpha = pitch < 10 ? .4 : .8; ctx.fillStyle = theme.intron; ctx.fillRect(Math.max(labelWidth, a), middle - .5, Math.min(width, b) - Math.max(labelWidth, a), 1); ctx.globalAlpha = 1;
      for (const part of row.parts) {
        const from = x(part.start) - left, to = Math.max(from + 1.5, x(part.end) - left);
        if (to < labelWidth || from > width) continue;
        const half = (part.kind === "utr5" || part.kind === "utr3" ? .55 : 1) * bar / 2;
        ctx.fillStyle = colors[part.kind] || theme.intron; ctx.fillRect(Math.max(-2, from), middle - half, Math.min(width + 2, to) - Math.max(-2, from), 2 * half);
      }
      if (outline && i === chosen) {
        const from = Math.max(-4, x(outline.start) - left), to = Math.min(width + 4, x(outline.end) - left);
        ctx.strokeStyle = theme.outline; ctx.lineWidth = 1.5; ctx.strokeRect(from - 1, middle - bar / 2 - 1, Math.max(3, to - from + 2), bar + 2);
      }
    }
    ctx.fillStyle = theme.background; ctx.fillRect(0, 0, labelWidth, height);
    ctx.font = `${clamp(pitch - 1, 10, 11)}px system-ui`; ctx.textBaseline = "middle"; ctx.textAlign = "right";
    for (const label of isoformTrackLabels(rows, pitch, [hovered, chosen])) {
      const y = label.y - top; if (y < -8 || y > height + 8) continue;
      ctx.fillStyle = label.row === chosen ? theme.accent : label.row === hovered ? theme.ink : theme.muted; ctx.fillText(label.text, labelWidth - 9, y);
    }
  }
  function hitAt(event) {
    if (!current) return null;
    const box = scroller.getBoundingClientRect(), index = Math.floor((event.clientY - box.top + scroller.scrollTop) / current.layout.pitch), row = current.rows[index];
    if (!row || event.clientX > box.left + scroller.clientWidth) return null;
    const at = event.clientX - box.left + current.left, bp = current.bp(at);
    const part = event.clientX - box.left < current.labelWidth ? null : row.parts.find(item => { const from = current.x(item.start), to = Math.max(from + 1.5, current.x(item.end)); return at >= from - 1.5 && at <= to + 1.5; });
    return { index, row, part, bp: part ? clamp(bp, part.start, part.end - 1) : bp };
  }
  const forward = (type, event) => map.dispatchEvent(new (type === "wheel" ? WheelEvent : PointerEvent)(type, event));
  scroller.addEventListener("wheel", event => {
    // A short list leaves the wheel to the map. In a scrolling list, Ctrl or a sideways swipe still reaches the map.
    if (current?.layout.scrolls && !event.ctrlKey && Math.abs(event.deltaY) >= Math.abs(event.deltaX)) return;
    event.preventDefault(); forward("wheel", event);
  }, { passive: false });
  scroller.addEventListener("pointerdown", event => { if (event.button === 0 && event.offsetX <= scroller.clientWidth) press = event; });
  scroller.addEventListener("pointermove", event => {
    if (press && event.buttons & 1 && Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) > 4) {
      const start = press; press = null; hover(null); forward("pointerdown", start); return;
    }
    const hit = hitAt(event), index = hit?.index ?? -1;
    scroller.style.cursor = hit ? "pointer" : "default";
    if (index !== hovered) { hovered = index; paint(); }
    hover(hit, event.clientX, event.clientY);
  });
  scroller.addEventListener("pointerleave", () => { press = null; hovered = -1; hover(null); paint(); });
  scroller.addEventListener("pointerup", event => { if (!press) return; press = null; const hit = hitAt(event); if (hit) { revealed = hit.row.id; pick(hit); } });

  const visibleIds = () => current ? current.rows.slice(Math.floor(scroller.scrollTop / current.layout.pitch), Math.ceil((scroller.scrollTop + scroller.clientHeight) / current.layout.pitch)).map(row => row.id) : [];

  return { element,
    visibleIds,
    lanes: () => {
      if (!current) return [];
      const top = scroller.getBoundingClientRect().top - map.getBoundingClientRect().top - scroller.scrollTop, shown = new Set(visibleIds());
      return current.rows.flatMap((row, lane) => shown.has(row.id) ? [{ id: row.id, strand: row.transcript[7], lane, y: top + (lane + .5) * current.layout.pitch }] : []);
    },
    draw() {
      const next = model();
      document.body.classList.toggle("isoform-track-above", Boolean(next?.up));
      if (!next) { if (current) hover(null); current = null; hovered = -1; revealed = null; element.hidden = true; return; }
      const opened = !current || current.key !== next.key; current = next;
      element.hidden = false;
      Object.assign(element.style, { left: `${next.box.left}px`, top: `${next.box.top}px`, width: `${next.box.width}px`, height: `${next.layout.height}px` });
      title.textContent = next.title;
      scroller.classList.toggle("scrolls", next.layout.scrolls); sizer.style.height = `${next.rows.length * next.layout.pitch}px`;
      if (opened) { scroller.scrollTop = 0; revealed = null; }
      if (revealed !== next.selected) {
        revealed = next.selected;
        const row = next.rows.findIndex(item => item.id === next.selected), y = row * next.layout.pitch;
        if (row >= 0 && (y < scroller.scrollTop || y + next.layout.pitch > scroller.scrollTop + scroller.clientHeight)) scroller.scrollTop = y - scroller.clientHeight / 2;
      }
      paint();
    } };
}
