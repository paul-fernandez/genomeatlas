import { stackLabels } from "./mirna.js?v=views-c-20261231";
const escape = text => String(text).replace(/[&<>"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);
const short = name => name.replace(/^hsa-/, "");
const help = ["Where microRNAs can switch the gene down", "MicroRNAs bind the end of the messenger RNA, after the protein-coding part, and reduce how much protein is made.", "Above the bar: the microRNA has been shown in experiments to act on this gene. Below: predicted only.", "Every site is a TargetScan prediction that is conserved between species. Experiments usually test the microRNA, not the exact site. Click a site to see it on the map."];

/** The 3′ UTR of one transcript with its microRNA sites. `utrs` are { id, label, length, junctions, sites: [{ name, offset, size, score, tested, start, end }] }. */
export function renderRegulation(target, { symbol, color, utrs, tested, selected, openSite, sources }) {
  const root = document.createElement("div"); root.className = "xp mir";
  root.innerHTML = `<section data-figure="mirna"><header><h3>MicroRNA sites in the 3′ UTR</h3><button type="button" class="xp-help" aria-label="What this chart shows">?</button><small></small><div class="xp-tools">${utrs.length > 1 ? `<select class="tool" aria-label="Isoform">${utrs.map((utr, i) => `<option value="${i}">${escape(utr.label)} · ${utr.length.toLocaleString()} nt</option>`).join("")}</select>` : ""}</div></header><div class="xp-plot"></div><p class="mir-more"></p><p class="xp-source">${sources.map(({ name, url }) => `<a href="${escape(url)}" target="_blank" rel="noreferrer">${escape(name)}</a>`).join(" · ")}</p></section>`;
  root.querySelector(".xp-source").prepend("Source: "); target.replaceChildren(root);
  const tip = document.createElement("div"); tip.className = "protein-tip glass"; tip.hidden = true; tip.popover = "manual"; root.append(tip);
  const plot = root.querySelector(".xp-plot"), note = root.querySelector("header small"), more = root.querySelector(".mir-more"), select = root.querySelector("select");
  let current = Math.max(0, utrs.findIndex(utr => utr.id === selected)), width = 0;
  function showTip(x, y, title, lines, explain) {
    tip.replaceChildren(Object.assign(document.createElement("strong"), { textContent: title }), ...lines.map(text => Object.assign(document.createElement("div"), { textContent: text })));
    tip.classList.toggle("xp-explain", Boolean(explain)); tip.hidden = false; if (!tip.matches(":popover-open")) tip.showPopover();
    tip.style.left = `${Math.max(6, Math.min(innerWidth - tip.offsetWidth - 6, x + 12))}px`; tip.style.top = `${y + 16 + tip.offsetHeight > innerHeight ? y - tip.offsetHeight - 10 : y + 16}px`;
  }
  const hide = () => { tip.hidden = true; };
  function draw() {
    const utr = utrs[current]; width = root.clientWidth; if (!width) return;
    const left = 8, span = width - 22, x = offset => left + offset / utr.length * span, line = 15, bar = 16;
    const sites = utr.sites.map((site, i) => ({ ...site, i, at: x(site.offset + site.size / 2), text: site.name })), sides = [true, false].map(up => { const items = sites.filter(site => Boolean(site.tested.length) === up).sort((a, b) => b.score - a.score);
      for (const item of items) { item.width = item.text.length * 6.1; item.x = Math.max(0, Math.min(width - item.width - 4, item.at - item.width / 2)); } return { up, items, lines: stackLabels(items, 9) }; });
    const top = sides[0].items.length ? sides[0].lines * line + 12 : 4, bottom = top + bar, step = [100, 200, 500, 1000, 2000, 5000].find(value => span / (utr.length / value) > 70) || 10000;
    const low = sides[1].items.length ? sides[1].lines * line + 10 : 0, height = bottom + low + 24;
    const pin = ({ up, lines }) => item => { const y = up ? top - 10 - item.line * line : bottom + 18 + item.line * line;
      return `<g class="mir-site ${up ? "tested" : "predicted"}" data-site="${item.i}" tabindex="0" role="button" aria-label="${escape(item.name)}"><rect x="${x(item.offset).toFixed(1)}" y="${top}" width="${Math.max(2.5, item.size / utr.length * span).toFixed(1)}" height="${bar}"/>${item.line < 0 ? "" : `<text x="${item.x.toFixed(1)}" y="${y}">${escape(item.text)}</text>`}</g>`; };
    const marks = Array.from({ length: Math.floor(utr.length / step) + 1 }, (_, i) => i * step).filter(value => !value || (utr.length - value) / utr.length * span > 75);
    plot.innerHTML = `<svg width="${width - 2}" height="${height}" role="img" aria-label="3 prime UTR of ${escape(utr.label)} with ${sites.length} microRNA sites"><rect x="${left}" y="${top}" width="${span}" height="${bar}" rx="3" fill="${color}" opacity=".55"/>${utr.junctions.map(offset => `<path class="mir-junction" d="M${x(offset)} ${top - 3}v${bar + 6}"/>`).join("")}${sides.map(side => side.items.map(item => { const up = side.up, edge = up ? top : bottom, end = item.line < 0 ? edge + (up ? -7 : 7) : up ? top - 7 - item.line * line : bottom + 8 + item.line * line; return `<path class="mir-pin ${up ? "tested" : ""}" d="M${item.at.toFixed(1)} ${edge}V${end}"/>`; }).join("")).join("")}${sides.map(side => side.items.sort((a, b) => b.line - a.line).map(pin(side)).join("")).join("")}
      ${marks.map(value => `<text class="xp-tick" x="${x(value)}" y="${height - 4}" text-anchor="${value ? "middle" : "start"}">${value ? value.toLocaleString() : "Stop codon"}</text>`).join("")}<text class="xp-tick" x="${left + span}" y="${height - 4}" text-anchor="end">${utr.length.toLocaleString()} nt</text></svg>`;
    const known = sites.filter(site => site.tested.length).length; note.textContent = sites.length ? `${known} of ${sites.length} sites belong to microRNAs reported to act on ${symbol}` : `No conserved sites in this 3′ UTR`;
    // Reported microRNAs without a site in the figure.
    const drawn = new Set(sites.flatMap(site => site.tested)), rest = tested.filter(name => !drawn.has(name)); more.replaceChildren();
    if (rest.length) { const text = document.createElement("span"), list = count => { text.textContent = `Also reported in experiments, without a conserved site here: ${rest.slice(0, count).map(short).join(", ")}`; }; list(12); more.append(text);
      if (rest.length > 12) more.append(" ", Object.assign(document.createElement("button"), { type: "button", className: "xp-link", textContent: `${rest.length - 12} more`, onclick(event) { list(Infinity); event.currentTarget.remove(); } })); }
  }
  const siteOf = event => { const node = event.target.closest?.("[data-site]"); return node && utrs[current].sites[node.dataset.site]; };
  plot.onpointermove = event => { const site = siteOf(event); if (!site) { hide(); return; }
    showTip(event.clientX, event.clientY, site.name, [`Base ${(site.offset + 1).toLocaleString()} of the 3′ UTR`, site.tested.length ? `Reported to act on ${symbol}: ${site.tested.map(short).join(", ")}` : "Predicted only", `TargetScan score ${site.score} of 100`]); };
  plot.onpointerleave = hide; plot.onclick = event => { const site = siteOf(event); if (site) { hide(); openSite(site, utrs[current]); } };
  plot.onkeydown = event => { if (event.key === "Enter" || event.key === " ") { const site = siteOf(event); if (site) { event.preventDefault(); openSite(site, utrs[current]); } } };
  const button = root.querySelector(".xp-help"), explain = () => { const box = button.getBoundingClientRect(); showTip(box.left - 8, box.bottom - 8, help[0], help.slice(1), true); };
  button.onpointerenter = button.onfocus = button.onclick = explain; button.onpointerleave = button.onblur = hide;
  if (select) { select.value = String(current); select.onchange = () => { current = Number(select.value); draw(); }; }
  new ResizeObserver(() => { if (root.clientWidth && root.clientWidth !== width) draw(); }).observe(root); draw();
}
