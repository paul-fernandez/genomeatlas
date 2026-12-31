/** Expanded isoforms of one gene: a scrollable layer on the map that shares its genomic x axis. */
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const TRACK_HEADER = 24;
const PANEL = TRACK_HEADER + 2, COMFORTABLE = 20, TIGHTEST = 4.5, OTHER_STRAND = 130;

/**
 * Fits every row between the gene and the edge of the map. The axis first moves away from the
 * track, then rows tighten, and only then is the list split into pages. `near` is the distance from
 * the axis that the gene's own annotation occupies, `inset` what the toolbar covers at the far edge.
 */
export function isoformTrackLayout({ count, mapHeight, near, inset = 0, tightest = TIGHTEST }) {
  const half = mapHeight / 2, room = half - near - inset - 6, wanted = count * COMFORTABLE + TRACK_HEADER;
  // The other strand gives up more of its space only when a crowded locus leaves almost none.
  let limit = Math.max(0, half - OTHER_STRAND);
  if (room + limit < Math.min(wanted, 220)) limit = Math.max(0, half - 60);
  const shift = clamp(wanted - room, 0, limit), available = Math.max(TRACK_HEADER + 40, room + shift);
  const pitch = clamp((available - TRACK_HEADER) / Math.max(1, count), tightest, COMFORTABLE), height = Math.min(available, count * pitch + TRACK_HEADER);
  return { shift, pitch, height, pages: count * pitch + TRACK_HEADER > height + .5 };
}

/**
 * Packs the isoform panels of one strand so that none overlap. Offsets run outward from the gene annotation.
 * A panel's `left` and `right` include its name column, so two panels share a height only when they are fully apart.
 * Heights include the panel's own border.
 * All panels get the same height limit, the largest that fits. Each then grows into free space beyond it.
 * `fixed` boxes, such as the minimap, push away the panels that could not end before them.
 * `blocks` must be in placement order. Panels that cannot fit are returned in `omitted`, lowest `priority` first.
 */
export function packIsoformTracks(blocks, room, { tightest = TIGHTEST, gap = 6, fixed = [] } = {}) {
  const full = block => PANEL + block.count * COMFORTABLE;
  const least = block => Math.min(full(block), PANEL + Math.min(block.count, 3) * Math.max(tightest, 11));
  const across = (a, b) => a.left < b.right + gap && b.left < a.right + gap;
  const blocking = block => fixed.filter(box => across(block, box) && block.left + (block.least || 0) + gap > box.left);
  const place = (list, limit, skip = false) => {
    const placed = [];
    for (const block of list) {
      const height = Math.min(full(block), Math.max(limit, least(block))), near = [...placed.filter(other => across(block, other)), ...blocking(block)].sort((a, b) => a.offset - b.offset);
      let offset = 0;
      for (const other of near) if (offset + height + gap > other.offset && offset < other.offset + other.height + gap) offset = other.offset + other.height + gap;
      if (offset + height > room) { if (skip) continue; return null; }
      placed.push({ ...block, offset, height });
    }
    return placed;
  };
  let list = blocks, best = place(list, 0);
  if (!best) { best = place(blocks.toSorted((a, b) => b.priority - a.priority), 0, true); list = best.map(({ offset, height, ...block }) => block); }
  for (let low = 0, high = Math.ceil(Math.max(0, room)); high - low > 1;) {
    const limit = (low + high) >> 1, tried = place(list, limit);
    if (tried) { best = tried; low = limit; } else high = limit;
  }
  for (const block of best.toSorted((a, b) => b.offset - a.offset)) {
    const ceiling = best.reduce((edge, other) => other !== block && other.offset > block.offset && across(block, other) ? Math.min(edge, other.offset - gap) : edge,
      blocking(block).reduce((edge, box) => box.offset > block.offset ? Math.min(edge, box.offset - gap) : edge, room));
    block.height = Math.min(full(block), ceiling - block.offset);
    block.pitch = clamp((block.height - PANEL) / Math.max(1, block.count), tightest, COMFORTABLE);
    block.pages = block.count * block.pitch + PANEL > block.height + .5;
  }
  const kept = new Set(best.map(block => block.id));
  return { placed: best, omitted: blocks.filter(block => !kept.has(block.id)), extent: best.reduce((far, block) => Math.max(far, block.offset + block.height), 0) };
}

/** Moves the axis toward the strand with room to spare. `up` and `down` are the rooms at the centre and the heights wanted. */
export function balanceIsoformTracks(up, down, limits) {
  const spareUp = up.room - up.wanted, spareDown = down.room - down.wanted, total = up.room + down.room;
  let shift = 0;
  if (spareUp + spareDown >= 0) shift = spareUp < 0 ? -spareUp : spareDown < 0 ? spareDown : 0;
  else {
    const floor = side => Math.min(side.wanted, Math.max(total / 4, Math.min(70, total / 2)));
    shift = clamp(total * up.wanted / (up.wanted + down.wanted), floor(up), total - floor(down)) - up.room;
  }
  return clamp(shift, limits.min, Math.max(limits.min, limits.max));
}

/** One row per protein. A group shows its selected transcript, or its first; groups in `open` list every member. */
export function groupIsoformRows(rows, open = new Set(), selected = null) {
  const out = [];
  for (let start = 0, band = false; start < rows.length;) {
    let end = start + 1;
    while (rows[start].group && rows[end]?.group === rows[start].group) end++;
    const members = rows.slice(start, end), key = rows[start].group; band = !band;
    if (members.length === 1) out.push({ ...members[0], band });
    else if (open.has(key)) members.forEach((row, i) => out.push({ ...row, band, label: i ? row.label : `▾ ${row.label}`, toggle: i ? null : key }));
    else out.push({ ...(members.find(row => row.id === selected) || members[0]), band, count: members.length, toggle: key,
      label: `▸ ${members[0].label.replace(/^(Noncoding) \d+$/, "$1").replace(/(\d)[a-z]+$/, "$1").replace(/ [a-z]+$/, "")} ×${members.length}` });
    start = end;
  }
  return out;
}

/** One label per row, or one per protein when rows are too tight. Labels never overlap; pinned rows go first. */
export function isoformTrackLabels(rows, pitch, pinned = []) {
  const labels = [], place = (y, text, row) => { if (labels.every(label => Math.abs(label.y - y) >= 11)) labels.push({ y, text, row }); };
  for (const row of pinned) if (rows[row]) place((row + .5) * pitch, rows[row].label, row);
  for (let start = 0; start < rows.length;) {
    let end = start + 1;
    while (rows[start].sequence && !rows[start].count && rows[end]?.sequence === rows[start].sequence) end++;
    if (pitch >= 11 || end === start + 1) for (let row = start; row < end; row++) place((row + .5) * pitch, rows[row].label, row);
    else place((start + end) / 2 * pitch, `${rows[start].label}–${rows[end - 1].label.match(/[a-z]+$/)?.[0] || ""}`, start);
    start = end;
  }
  return labels;
}

/** The panel of one gene. `draw(model)` takes its current rows, projection and colors. */
function createIsoformTrack({ map, hover, pick, toggleGroup, setGrouped, close }) {
  const element = document.createElement("div"); element.className = "isoform-track";
element.innerHTML = '<header><span></span><button type="button" class="isoform-track-group"></button><button type="button" title="Earlier isoforms">▲</button><button type="button" title="Later isoforms">▼</button><button type="button" title="Hide isoforms on map" aria-label="Hide isoforms on map">×</button></header><div class="isoform-track-rows"><div><canvas></canvas></div></div>';
  map.after(element);
  const title = element.querySelector("span"), scroller = element.querySelector(".isoform-track-rows"), sizer = scroller.firstElementChild, canvas = element.querySelector("canvas"), ctx = canvas.getContext("2d");
  let current = null, hovered = -1, revealed = null, press = null;
  const [groupButton, earlier, later, closeButton] = element.querySelectorAll("button");
  closeButton.onclick = () => close(current); groupButton.onclick = () => setGrouped(!current.grouped);
  // Keeps two rows of the last page in view.
  const page = direction => { scroller.scrollTop += direction * (scroller.clientHeight - 2 * current.layout.pitch); };
  earlier.onclick = () => page(-1); later.onclick = () => page(1);
  scroller.addEventListener("scroll", () => { paint(); showPlace(); }, { passive: true });

  function showPlace() {
    if (!current) return;
    const { rows, layout, noun, name } = current, total = rows.length, first = Math.floor(scroller.scrollTop / layout.pitch + .5) + 1, last = Math.min(total, Math.floor((scroller.scrollTop + scroller.clientHeight) / layout.pitch + .01));
    title.textContent = `${name ? `${name} · ` : ""}${layout.pages ? `${first}–${last} of ` : ""}${total} ${noun}`;
    earlier.hidden = later.hidden = !layout.pages; earlier.disabled = first <= 1; later.disabled = last >= total;
  }
  function paint() {
    if (!current) return;
    const { rows, layout, x, left, labelWidth, labelsRight, colors, theme, selected, outline } = current, { pitch } = layout;
    const width = scroller.clientWidth, height = scroller.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2), top = scroller.scrollTop, from0 = labelsRight ? 0 : labelWidth, to0 = labelsRight ? width - labelWidth : width;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); canvas.style.width = `${width}px`; canvas.style.height = `${height}px`; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, width, height);
    const first = Math.max(0, Math.floor(top / pitch)), last = Math.min(rows.length, Math.ceil((top + height) / pitch));
    const chosen = rows.findIndex(row => row.id === selected), bar = clamp(pitch - 1.5, 3, 11);
    for (let i = first; i < last; i++) {
      const row = rows[i], y = i * pitch - top, middle = y + pitch / 2;
      if (row.band) { ctx.fillStyle = theme.band; ctx.fillRect(0, y, width, pitch); }
      if (i === chosen || i === hovered) { ctx.fillStyle = i === chosen ? theme.selected : theme.hover; ctx.fillRect(0, y, width, pitch); }
      const a = x(row.start) - left, b = x(row.end) - left;
      ctx.globalAlpha = pitch < 10 ? .4 : .8; ctx.fillStyle = theme.intron; ctx.fillRect(Math.max(from0, a), middle - .5, Math.max(0, Math.min(to0, b) - Math.max(from0, a)), 1); ctx.globalAlpha = 1;
      for (const part of row.parts) {
        const from = x(part.start) - left, to = Math.max(from + 1.5, x(part.end) - left);
        if (to < from0 || from > to0) continue;
        const half = (part.kind === "utr5" || part.kind === "utr3" ? .55 : 1) * bar / 2;
        ctx.fillStyle = colors[part.kind] || theme.intron; ctx.fillRect(Math.max(-2, from), middle - half, Math.min(width + 2, to) - Math.max(-2, from), 2 * half);
      }
      if (outline && i === chosen) {
        const from = Math.max(-4, x(outline.start) - left), to = Math.min(width + 4, x(outline.end) - left);
        ctx.strokeStyle = theme.outline; ctx.lineWidth = 1.5; ctx.strokeRect(from - 1, middle - bar / 2 - 1, Math.max(3, to - from + 2), bar + 2);
      }
    }
    ctx.fillStyle = theme.background; ctx.fillRect(labelsRight ? to0 : 0, 0, labelWidth, height);
    ctx.font = `${clamp(pitch - 1, 10, 11)}px system-ui`; ctx.textBaseline = "middle"; ctx.textAlign = labelsRight ? "left" : "right";
    for (const label of isoformTrackLabels(rows, pitch, [hovered, chosen])) {
      const y = clamp(label.y, Math.min(6, rows.length * pitch / 2), Math.max(rows.length * pitch - 6, rows.length * pitch / 2)) - top; if (y < -8 || y > height + 8) continue;
      ctx.fillStyle = label.row === chosen ? theme.accent : label.row === hovered ? theme.ink : theme.muted; ctx.fillText(label.text, labelsRight ? to0 + 9 : labelWidth - 9, y);
    }
  }
  function hitAt(event) {
    if (!current) return null;
    const box = scroller.getBoundingClientRect(), index = Math.floor((event.clientY - box.top + scroller.scrollTop) / current.layout.pitch), row = current.rows[index];
    if (!row || event.clientX > box.left + scroller.clientWidth) return null;
    const inside = event.clientX - box.left, onLabel = current.labelsRight ? inside > scroller.clientWidth - current.labelWidth : inside < current.labelWidth;
    const at = inside + current.left, bp = current.bp(at);
    const part = onLabel ? null : row.parts.find(item => { const from = current.x(item.start), to = Math.max(from + 1.5, current.x(item.end)); return at >= from - 1.5 && at <= to + 1.5; });
    return { index, row, part, onLabel, bp: part ? clamp(bp, part.start, part.end - 1) : bp };
  }
  const forward = (type, event) => map.dispatchEvent(new (type === "wheel" ? WheelEvent : PointerEvent)(type, event));
  // The wheel always belongs to the genome. Long lists have the page buttons, the scrollbar and the arrow keys.
  scroller.addEventListener("wheel", event => { event.preventDefault(); forward("wheel", event); }, { passive: false });
  scroller.addEventListener("pointerdown", event => { if (event.button === 0 && event.offsetX <= scroller.clientWidth) press = event; });
  scroller.addEventListener("pointermove", event => {
    if (press && event.buttons & 1 && Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) > 6) {
      const start = press; press = null; hover(null); forward("pointerdown", start); return;
    }
    const hit = hitAt(event), index = hit?.index ?? -1;
    scroller.style.cursor = hit ? "pointer" : "default";
    if (index !== hovered) { hovered = index; paint(); }
    hover(hit, event.clientX, event.clientY, current);
  });
  scroller.addEventListener("pointerleave", () => { press = null; hovered = -1; hover(null); paint(); });
  scroller.addEventListener("pointerup", event => { if (!press) return; press = null; const hit = hitAt(event); if (!hit) return; if (hit.onLabel && hit.row.toggle) { hover(null); toggleGroup(hit.row.toggle, current); return; } revealed = hit.row.id; pick(hit, current); });

  const visibleIds = () => current ? current.rows.slice(Math.floor(scroller.scrollTop / current.layout.pitch), Math.ceil((scroller.scrollTop + scroller.clientHeight) / current.layout.pitch)).map(row => row.id) : [];

  return { element,
    visibleIds,
    lanes: () => {
      if (!current) return [];
      const top = scroller.getBoundingClientRect().top - map.getBoundingClientRect().top - scroller.scrollTop, shown = new Set(visibleIds());
      return current.rows.flatMap((row, lane) => shown.has(row.id) ? [{ id: row.id, strand: row.transcript[7], lane, y: top + (lane + .5) * current.layout.pitch }] : []);
    },
    /** The transcript `direction` rows from the selected one, or null at either end. */
    step(direction) {
      if (!current) return null;
      const at = current.rows.findIndex(row => row.id === current.selected);
      return current.rows[at < 0 ? 0 : at + direction]?.id || null;
    },
    remove() { if (hovered >= 0) hover(null); element.remove(); },
    draw(next) {
      const opened = !current; current = next;
      element.dataset.gene = next.key;
      Object.assign(element.style, { left: `${next.box.left}px`, top: `${next.box.top}px`, width: `${next.box.width}px`, height: `${next.layout.height + 2}px` });
      // Buttons stay clear of controls that float over the header.
      element.firstElementChild.style.paddingRight = `${4 + (next.headerInset || 0)}px`;
      groupButton.hidden = !next.canGroup; groupButton.textContent = next.grouped ? "Show every transcript" : "One row per protein";
      scroller.classList.toggle("scrolls", next.layout.pages); sizer.style.height = `${next.rows.length * next.layout.pitch}px`;
      if (opened || !next.layout.pages) scroller.scrollTop = 0;
      if (opened) revealed = null;
      if (revealed !== next.selected) {
        revealed = next.selected;
        const row = next.rows.findIndex(item => item.id === next.selected), y = row * next.layout.pitch;
        if (row >= 0 && (y < scroller.scrollTop || y + next.layout.pitch > scroller.scrollTop + scroller.clientHeight)) scroller.scrollTop = y - scroller.clientHeight / 2;
      }
      paint(); showPlace();
    } };
}

/** One panel per gene. `models()` returns { tracks, notes }; a note says which genes had no room on a strand. */
export function createIsoformTracks({ map, models, ...actions }) {
  const tracks = new Map(), notes = [];
  return {
    get shown() { return tracks.size > 0; },
    visibleIds: () => [...tracks.values()].flatMap(track => track.visibleIds()),
    lanes: () => [...tracks.values()].flatMap(track => track.lanes()),
    step: (key, direction) => tracks.get(key)?.step(direction) || null,
    draw() {
      const next = models(), keys = new Set(next.tracks.map(model => model.key));
      for (const [key, track] of tracks) if (!keys.has(key)) { track.remove(); tracks.delete(key); }
      for (const model of next.tracks) {
        if (!tracks.has(model.key)) tracks.set(model.key, createIsoformTrack({ map, ...actions }));
        tracks.get(model.key).draw(model);
      }
      while (notes.length > next.notes.length) notes.pop().remove();
      next.notes.forEach((note, i) => {
        if (!notes[i]) { notes[i] = document.createElement("div"); notes[i].className = "isoform-track-note"; map.after(notes[i]); }
        if (notes[i].textContent !== note.text) notes[i].textContent = note.text;
        notes[i].title = note.title; Object.assign(notes[i].style, { left: `${note.left}px`, top: `${note.top}px` });
      });
      document.body.classList.toggle("isoform-track-above", next.cardBelow);
    } };
}
