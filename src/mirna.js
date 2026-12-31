/** MicroRNA sites in the 3′ UTR. No DOM, no requests. */
/** 3′ UTR parts of a transcript in genome order, after the stop codon. Empty when it is noncoding. */
export function utr3Parts(features, minus) {
  const coding = features.filter(feature => feature[0] === "c" || feature[0] === "z"); if (!coding.length) return [];
  const start = Math.min(...coding.map(feature => feature[1])), end = Math.max(...coding.map(feature => feature[2]));
  return features.filter(feature => feature[0] === "e").map(([, from, to]) => minus ? [from, Math.min(to, start)] : [Math.max(from, end), to]).filter(([from, to]) => to > from).sort((a, b) => a[0] - b[0]);
}
/** Base of the UTR, counted from 0 after the stop codon, or null outside of it. */
export function utrOffset(parts, minus, at) {
  let before = 0;
  for (const [start, end] of minus ? [...parts].reverse() : parts) { if (at >= start && at < end) return before + (minus ? end - 1 - at : at - start); before += end - start; }
  return null;
}
/** Finds a GRCh37 site on this genome by the sequence around it. `source` and `regions` are { start, dna } of the top strand. */
export function placeSite(start, end, source, regions) {
  for (const flank of [12, 25, 45]) {
    const word = source.dna.slice(Math.max(0, start - flank - source.start), end + flank - source.start); if (word.length < end - start + 2 * flank) return null;
    const found = regions.flatMap(region => { const at = region.dna.indexOf(word); return at < 0 ? [] : region.dna.indexOf(word, at + 1) >= 0 ? [null, null] : [region.start + at + flank]; });
    if (found.length === 1) return [found[0], found[0] + end - start];
    if (!found.length) return null;
  }
  return null;
}
const parsedNames = new Map(), parse = name => { if (!parsedNames.has(name)) parsedNames.set(name, readName(name)); return parsedNames.get(name); };
const readName = name => /^(?:[a-z]{3}-)?(let|mir)-(\d+)([a-z]*)(?:-\d+(?![\dp]))?(?:-([35])p)?/i.exec(name);
/** TargetScan names families, "miR-130-3p/301-3p/454-3p" or "miR-200bc-3p/429"; miRTarBase names single microRNAs, "hsa-miR-130b-3p". */
export function familyMembers(family, tested) {
  const members = family.replace(/\.\d+$/, "").split("/").map((part, i) => parse(/^(let|mir)-/i.test(part) ? part : `miR-${part}`)).filter(Boolean);
  return tested.filter(name => { const one = parse(name); return one && members.some(([, kind, number, letters, arm]) => kind.toLowerCase() === one[1].toLowerCase() && number === one[2] && (!letters || (letters.length > 1 ? letters.includes(one[3]) && one[3] !== "" : letters === one[3])) && (!arm || !one[4] || arm === one[4])); });
}
/** TargetScan lists variants of one microRNA, "miR-101-3p.1" and ".2", as sites one base apart. They become one, with the better score. */
export function mergeSites(sites) {
  const out = []; for (const site of [...sites].sort((a, b) => b.score - a.score)) { const name = site.name.replace(/\.\d+(?=$|\/)/g, ""); if (!out.some(other => other.name === name && Math.abs(other.start - site.start) <= 2)) out.push({ ...site, name }); }
  return out.sort((a, b) => a.start - b.start);
}
/** Lines of labels, so that none covers another. Items need `x` and `width`; the ones that matter most come first. */
export function stackLabels(items, limit) {
  const lines = []; for (const item of items) { let line = 0; while (line < limit && (lines[line] || []).some(other => item.x < other.x + other.width + 6 && other.x < item.x + item.width + 6)) line++; item.line = line < limit ? line : -1; if (item.line >= 0) (lines[line] ||= []).push(item); }
  return lines.length;
}

const pairs = { AU: 1, UA: 1, GC: 1, CG: 1, GU: 2, UG: 2 }, complementRna = { A: "U", U: "A", G: "C", C: "G" };
// Turner 2004 stacks, written 5′-ab-3′ over 3′-cd-5′ as "abcd".
const stacks = { AAUU: -.93, AUUA: -1.1, UAAU: -1.33, CUGA: -2.08, CAGU: -2.11, GUCA: -2.24, GACU: -2.35, CGGC: -2.36, GGCC: -3.26, GCCG: -3.42 };
const stack = (a, b, c, d) => stacks[a + b + c + d] ?? stacks[d + c + b + a] ?? -(.4 + [a + c, b + d].filter(pair => pairs[pair] === 1).length * .3 + [a + c, b + d].filter(pair => pair === "GC" || pair === "CG").length * .5);
const bulge = [0, 3.8, 2.8, 3.2, 3.6, 4, 4.4, 4.6, 4.7, 4.8, 4.9, 5, 5.1], inner = [0, 0, .8, 1.6, 1.1, 2, 2, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3, 3];
/**
 * Pairs a microRNA with its site. `target` is the message 5′ to 3′ and `near` where the site begins in it. The seed (bases 2–7) must match
 * exactly; the rest is the arrangement with the lowest estimated energy. Returns null when the seed does not fit.
 */
export function duplex(mirna, target, near) {
  const seed = [...mirna.slice(1, 7)].reverse().map(base => complementRna[base]).join(""); let at = -1;
  for (let i = target.indexOf(seed); i >= 0; i = target.indexOf(seed, i + 1)) if (Math.abs(i - near) <= 3 && (at < 0 || Math.abs(i - near) < Math.abs(at - near))) at = i;
  if (at < 0) return null;
  const found = [2, 3, 4, 5, 6, 7].map(base => [base - 1, at + 7 - base]), eighth = at > 0 && pairs[mirna[7] + target[at - 1]] === 1, adenine = target[at + 6] === "A"; if (eighth) found.push([7, at - 1]);
  const root = found.at(-1), nodes = [{ i: root[0], j: root[1], energy: 0, from: null }]; let best = nodes[0], bestEnergy = 0;
  for (let i = root[0] + 1; i < mirna.length; i++) for (let j = root[1] - 1; j >= Math.max(0, root[1] - 34); j--) {
    const kind = pairs[mirna[i] + target[j]]; if (!kind) continue; let least = null;
    for (const node of nodes) {
      const a = i - node.i - 1, b = node.j - j - 1; if (a < 0 || b < 0 || a > 8 || b > 12) continue;
      let cost; if (!a && !b) cost = stack(mirna[node.i], mirna[i], target[node.j], target[j]);
      else { cost = a && b ? inner[Math.min(16, a + b)] + .6 * Math.abs(a - b) + (kind === 2 || /[AU]/.test(mirna[i]) ? .7 : 0) : bulge[Math.min(12, a + b)] + (a + b === 1 ? stack(mirna[node.i], mirna[i], target[node.j], target[j]) : 0); if (node === nodes[0]) cost = Math.min(cost, 3); }
      const energy = node.energy + cost; if (!least || energy < least.energy) least = { i, j, energy, from: node };
    }
    if (!least) continue; nodes.push(least); const ended = least.energy + (kind === 2 || /[AU]/.test(mirna[i]) ? .45 : 0); if (ended < bestEnergy) { best = least; bestEnergy = ended; }
  }
  const rest = []; for (let node = best; node.from; node = node.from) rest.unshift([node.i, node.j]); found.push(...rest);
  const columns = [], add = (t, m, kind) => columns.unshift({ t: t === null ? "" : target[t] || "", m: m === null ? "" : mirna[m] || "", base: m === null ? null : m + 1, kind });
  if (at + 6 < target.length) add(at + 6, 0, adenine ? "anchor" : "loose"); else add(null, 0, "loose");
  found.forEach(([i, j], n) => { if (n) { const [pi, pj] = found[n - 1], a = i - pi - 1, b = pj - j - 1, size = Math.max(a, b); for (let k = 0; k < size; k++) add(k < b ? pj - 1 - k : null, k < a ? pi + 1 + k : null, "loop"); } add(j, i, pairs[mirna[i] + target[j]] === 1 ? "pair" : "wobble"); });
  const [li, lj] = found.at(-1); for (let k = 1; k <= Math.max(2, mirna.length - 1 - li); k++) add(lj - k >= 0 ? lj - k : null, li + k < mirna.length ? li + k : null, "loose");
  const paired = new Set(found.map(([i]) => i + 1)), first = rest[0]; let gap = null; if (first && (first[0] - root[0] > 1 || root[1] - first[1] > 1)) gap = { mirna: first[0] - root[0] - 1, target: root[1] - first[1] - 1 };
  return { type: eighth && adenine ? "8mer" : eighth ? "7mer-m8" : adenine ? "7mer-A1" : "6mer", columns, energy: bestEnergy, extra: rest.length, gap, supplementary: [13, 14, 15, 16].filter(base => paired.has(base)).length };
}

/** Poly(A) signals by how common they are in human genes. */
export const polyASignals = ["AAUAAA", "AUUAAA", "UAUAAA", "AGUAAA", "AAUACA", "CAUAAA", "AAUAUA", "GAUAAA", "AAUGAA", "AAGAAA", "ACUAAA", "AAUAGA", "UUUAAA"];
/** Elements around a cleavage site. `rna` runs 5′ to 3′ and is cut after index `cut` − 1. Ranges are [start, end) in `rna`. */
export function polyAElements(rna, cut) {
  let signal = null; const zone = rna.slice(Math.max(0, cut - 45), Math.max(0, cut - 4)), shift = Math.max(0, cut - 45);
  for (const motif of polyASignals) { const at = zone.lastIndexOf(motif); if (at >= 0) { signal = { motif, start: shift + at, end: shift + at + 6 }; break; } }
  const all = (pattern, from, to) => [...rna.slice(from, to).matchAll(pattern)].map(match => ({ start: from + match.index, end: from + match.index + match[0].length }));
  return { signal, upstream: all(/UGUA/g, Math.max(0, cut - 90), signal ? signal.start : cut - 4), downstream: all(/U*GU(?:GU|U)+U*|U{4,}/g, cut, Math.min(rna.length, cut + 40)) };
}

const same = 40;
/**
 * The 3′ UTRs that a gene can really have. Annotated ones that end within 40 bases of each other are one. A computer-predicted one counts only
 * when messages are cut at its end. A cut that takes at least 5% of the reads inside a UTR makes a shorter one, shown once, for the first UTR that holds it. `cuts` is null until known.
 */
export function possibleUtrs(utrs, cuts, minus) {
  const near = (a, b) => Math.abs(a - b) <= same, endOf = utr => minus ? utr.parts[0][0] : utr.parts.at(-1)[1], startOf = utr => (minus ? utr.parts.map(([a, b]) => [b, a]).reverse() : utr.parts).flat().slice(0, -1).join(), out = [];
  for (const utr of [...utrs].sort((a, b) => Number(Boolean(a.predicted)) - Number(Boolean(b.predicted)))) { const twin = out.find(other => startOf(other) === startOf(utr) && near(endOf(other), endOf(utr))); if (twin) twin.ids = [...twin.ids, ...utr.ids]; else out.push({ ...utr, ids: [...utr.ids] }); }
  const measured = cuts?.length > 0, curated = out.some(utr => !utr.predicted), kept = out.filter(utr => !utr.predicted || !curated || (measured ? cuts.some(cut => near(cut.position, endOf(utr))) : cuts !== null));
  const shorter = []; if (measured) for (const utr of kept) for (const cut of cuts.filter(item => item.share >= .05).sort((a, b) => minus ? b.position - a.position : a.position - b.position)) {
    const length = utr.offsetOf(cut.position - (minus ? 0 : 1)); if (length === null || near(cut.position, endOf(utr))) continue; const size = length + 1, parts = utr.parts.map(([a, b]) => minus ? [Math.max(a, cut.position), b] : [a, Math.min(b, cut.position)]).filter(([a, b]) => b > a), next = { ...utr, id: `${utr.id}:${cut.position}`, short: true, from: utr, parts, length: size, rna: utr.rna.slice(0, size), sites: utr.sites.filter(site => site.offset + site.size <= size), offsetOf: place => { const offset = utr.offsetOf(place); return offset !== null && offset < size ? offset : null; } };
    if (![...kept, ...shorter].some(other => near(endOf(other), cut.position) && (other.short || startOf(other) === startOf(next)))) shorter.push(next);
  }
  return [...kept, ...shorter];
}

/** Genes that a mature microRNA is cut from, by symbol: miR-218-5p from MIR218-1 and MIR218-2, miR-26a-1-3p only from MIR26A1. */
export function originSymbols(name, symbols) {
  const [, kind, number, letter, copy] = /^(let|miR)-(\d+)([a-z]*)(?:-(\d+)(?!p))?(?:-[35]p)?$/i.exec(short0(name)) || []; if (!kind) return [];
  const stem = `MIR${kind.toLowerCase() === "let" ? "LET" : ""}${number}${letter.toUpperCase()}`, pattern = new RegExp(`^${stem}(?:-?(${copy || "\\d+"}))${copy ? "" : "?"}$`);
  return symbols.filter(symbol => { const match = pattern.exec(symbol); return match && (letter || !match[1] || symbol === `${stem}-${match[1]}`); }).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}
const short0 = name => name.replace(/^hsa-/, "");

/** Gene symbol of a miRBase hairpin: hsa-mir-19b-2 is MIR19B2, hsa-mir-218-1 is MIR218-1, hsa-let-7a-1 is MIRLET7A1. */
export function hairpinSymbol(name) {
  const [, kind, number, letter, copy] = /^hsa-(let|mir)-(\d+)([a-z]*)(?:-(\d+))?$/i.exec(name) || []; return kind ? `MIR${kind.toLowerCase() === "let" ? "LET" : ""}${number}${letter.toUpperCase()}${copy ? `${letter ? "" : "-"}${copy}` : ""}` : "";
}
/** Columns of a hairpin from its open end to its loop: { a, b, i, j, paired } with bases of the 5′ and the 3′ side and their positions. */
export function hairpinColumns(sequence, brackets) {
  const partner = new Array(sequence.length).fill(-1), open = []; [...brackets].forEach((mark, i) => { if (mark === "(") open.push(i); else if (mark === ")") { const other = open.pop(); if (other !== undefined) { partner[i] = other; partner[other] = i; } } });
  const out = [], put = (i, j, paired) => out.push({ a: i === null ? "" : sequence[i], b: j === null ? "" : sequence[j], i, j, paired }); let i = 0, j = sequence.length - 1;
  while (i <= j) {
    let left = i, right = j; while (left <= j && partner[left] < 0) left++; while (right >= i && partner[right] < 0) right--;
    if (left > j || partner[left] !== right) { // The loop, or a branched part, is shared between both sides.
      const rest = j - i + 1, half = Math.ceil(rest / 2); for (let k = 0; k < half; k++) put(i + k, j - k > i + k ? j - k : null, false); break; }
    for (let k = 0, size = Math.max(left - i, j - right); k < size; k++) put(i + k < left ? i + k : null, j - k > right ? j - k : null, false);
    put(left, right, true); i = left + 1; j = right - 1;
  }
  return out;
}
/**
 * Targets of one mature microRNA. `reported` are genes from experiments and `sites` is a Map from TargetScan family to a Map of gene to { count, score }.
 * Genes with both come first, then the reported ones, then the predicted ones by score.
 */
export function targetList(name, reported, families) {
  const genes = new Map(reported.map(gene => [gene, { gene, reported: true, count: 0, score: 0 }]));
  for (const [family, list] of families) if (familyMembers(family, [name]).length) for (const [gene, { count, score }] of list) { const row = genes.get(gene) || { gene, reported: false, count: 0, score: 0 }; row.count += count; row.score = Math.max(row.score, score); genes.set(gene, row); }
  const rank = row => row.reported && row.count ? 0 : row.reported ? 1 : 2; return [...genes.values()].sort((a, b) => rank(a) - rank(b) || b.score - a.score || b.count - a.count || a.gene.localeCompare(b.gene, "en", { numeric: true }));
}

/**
 * Places GRCh37 sites on this genome without that genome's sequence: a site is where its seed match lies, shifted by the same distance as its
 * neighbors. `sites` are { name, start, end }, `seedsOf` gives the mature sequences of a family. A site that stays ambiguous has no `at`.
 */
export function placeBySeed(sites, seedsOf, regions, minus) {
  const dna = text => text.replaceAll("U", "T"), flip = { A: "T", C: "G", G: "C", T: "A" }, back = text => [...text].reverse().map(base => flip[base]).join(""), cache = new Map();
  // `frame` is where the microRNA begins against miRBase: TargetScan also lists variants that start one base earlier or later.
  const matches = (name, long, frame) => { const list = [];
    for (const mature of new Set(seedsOf(name).map(sequence => frame < 0 ? `N${dna(sequence).slice(0, 7)}` : dna(sequence).slice(frame, frame + 8)))) { const seed = minus ? mature.slice(1, 7) : back(mature.slice(1, 7)), eighth = minus ? mature[7] : flip[mature[7]], one = minus ? "T" : "A"; for (const region of regions) for (let i = region.dna.indexOf(seed); i >= 0; i = region.dna.indexOf(seed, i + 1)) { const m8 = region.dna[minus ? i + 6 : i - 1] === eighth, a1 = region.dna[minus ? i - 1 : i + 6] === one; if (long && !(m8 && a1) || !long && !m8 && !a1) continue; for (const back of long ? [1] : m8 && a1 ? [0, 1] : [(minus ? !m8 : m8) ? 1 : 0]) list.push(region.start + i - back); } }
    return list; };
  const shiftsOf = (site, frames) => { const long = site.end - site.start >= 8, key = `${site.name}:${long}:${frames}`; if (!cache.has(key)) cache.set(key, [...new Set(frames.flatMap(frame => matches(site.name, long, frame)))]); return cache.get(key).map(at => at - site.start); };
  const options = sites.map(site => shiftsOf(site, [0]));
  // The shift that explains most sites, then outward from the sites that it settles.
  const votes = new Map(); options.forEach(list => list.forEach(shift => votes.set(shift, (votes.get(shift) || 0) + 1))); const main = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0]; if (main === undefined) return sites.map(site => ({ ...site }));
  const shifts = sites.map((_, i) => options[i].includes(main) ? main : null), order = sites.map((_, i) => i).sort((a, b) => sites[a].start - sites[b].start);
  // A variant lies exactly where its nearest settled neighbor puts it. This comes before a shift of its own, which would be a base off.
  const variants = () => order.forEach((i, n) => { if (shifts[i] !== null) return; const near = [order.slice(0, n).findLast(k => shifts[k] !== null), order.slice(n + 1).find(k => shifts[k] !== null)].filter(k => k !== undefined).sort((a, b) => Math.abs(sites[a].start - sites[i].start) - Math.abs(sites[b].start - sites[i].start)), choices = shiftsOf(sites[i], [0, 1, -1]); for (const k of near) if (choices.includes(shifts[k])) { shifts[i] = shifts[k]; break; } });
  variants();
  for (let round = 0; round < sites.length; round++) { let best = null; order.forEach((i, n) => { if (shifts[i] !== null || !options[i].length) return; const known = [order.slice(0, n).findLast(k => shifts[k] !== null), order.slice(n + 1).find(k => shifts[k] !== null)].filter(k => k !== undefined); for (const k of known) { const far = Math.abs(sites[k].start - sites[i].start), ranked = options[i].map(shift => [Math.abs(shift - shifts[k]), shift]).sort((a, b) => a[0] - b[0]), room = 12 + far * .06; if (ranked[0][0] <= room && (!ranked[1] || ranked[1][0] > ranked[0][0] * 3 + 6) && (!best || ranked[0][0] < best[0])) best = [ranked[0][0], i, ranked[0][1]]; } }); if (!best) break; shifts[best[1]] = best[2]; }
  variants();
  return sites.map((site, i) => shifts[i] === null ? { ...site } : { ...site, at: [site.start + shifts[i], site.end + shifts[i]] });
}

/**
 * Seed matches in a noncoding RNA, where no conservation is known. `families` are conserved microRNA families with their mature sequences. Only 8mers
 * count in long RNAs; in those under 3,000 bases also 7mer-m8. Returns { name, offset, size, members } by position.
 */
export function seedSites(rna, families) {
  const short = rna.length < 3000, out = [], seen = new Set(), flip = { A: "U", U: "A", G: "C", C: "G" };
  for (const { name, members } of families) for (const seed of new Set(members.map(([, sequence]) => sequence.slice(1, 8)))) { const match = [...seed].reverse().map(base => flip[base]).join(""); for (let at = rna.indexOf(match); at >= 0; at = rna.indexOf(match, at + 1)) { const eight = rna[at + 7] === "A", key = `${seed}:${at}`; if (!eight && !short || seen.has(key)) continue; seen.add(key); out.push({ name, offset: at, size: eight ? 8 : 7 }); } }
  return out.sort((a, b) => a.offset - b.offset);
}
