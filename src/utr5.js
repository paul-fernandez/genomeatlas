/** Control of translation in the 5′ UTR, from sequence. No DOM, no requests. */
const codons = "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG", order = "UCAG";
export const translate = rna => (rna.match(/.{3}/g) || []).map(codon => { const [a, b, c] = [...codon].map(base => order.indexOf(base)); return a < 0 || b < 0 || c < 0 ? "X" : codons[a * 16 + b * 4 + c]; }).join("");
/**
 * Surroundings of the AUG at `at`. Kozak's rule: a purine at −3 and a G at +4 make a strong start, one of them a moderate one. `table` holds the
 * measured strength of all 65,536 surroundings from −6 to +5 (Noderer et al. 2014); `better` is the share of them that are weaker than this one.
 */
export function startContext(rna, at, table) {
  const purine = /[AG]/.test(rna[at - 3] || ""), guanine = rna[at + 3] === "G", strength = purine && guanine ? "strong" : purine || guanine ? "moderate" : "weak", around = rna.slice(Math.max(0, at - 6), at) + rna.slice(at + 3, at + 5);
  let better = null; if (table && around.length === 8 && /^[ACGU]{8}$/.test(around)) { const value = table[[...around].reduce((sum, base) => sum * 4 + "ACGU".indexOf(base), 0)]; if (!table.ranks) { const counts = new Array(256).fill(0); for (const item of table) counts[item]++; let sum = 0; table.ranks = counts.map(size => { const below = sum / table.length; sum += size; return below; }); } better = table.ranks[value]; }
  const codon = rna.slice(at, at + 3); return codon === "AUG" ? { at, codon, purine, guanine, strength, better } : { at, codon, purine, guanine, strength: "weak", better: null };
}
/** Every AUG before the main start and what its reading frame does. `rna` is the message, `start` the offset of the main AUG. */
export function upstreamOrfs(rna, start, table) {
  const out = [], ends = new Set();
  for (let at = rna.indexOf("AUG"); at >= 0 && at < start; at = rna.indexOf("AUG", at + 1)) {
    let end = -1; for (let i = at; i + 3 <= rna.length; i += 3) if (/^(UAA|UAG|UGA)$/.test(rna.slice(i, i + 3))) { end = i + 3; break; }
    const inFrame = (start - at) % 3 === 0, kind = end >= 0 && end <= start ? "upstream" : inFrame ? "extension" : "overlapping"; if (end < 0) end = rna.length;
    // AUGs that share a stop are one frame with several starts. The first is the longest.
    const nested = ends.has(end); ends.add(end); out.push({ ...startContext(rna, at, table), end, kind, nested, protein: kind === "extension" ? translate(rna.slice(at, start)) : translate(rna.slice(at, end)).replace(/\*$/, "") });
  }
  return out;
}
const pairs = { AU: 1, UA: 1, GC: 1, CG: 1, GU: 1, UG: 1 };
const wordIndexes = new WeakMap();
function entryWords(ires) {
  if (wordIndexes.has(ires)) return wordIndexes.get(ires); const words = new Map(); let order = 0;
  for (const source of ["literature", "screen"]) for (const sequence of ires[source] || []) { const entry = { sequence, source, order: order++ }; for (let i = 0; i + 20 <= sequence.length; i += 10) { const word = sequence.slice(i, i + 20); if (!words.has(word)) words.set(word, []); words.get(word).push([entry, i]); } }
  wordIndexes.set(ires, words); return words;
}
/** Known elements in the 5′ UTR, as [start, end) in `rna`. */
export function utr5Elements(rna, start, ires = {}) {
  const out = [], top = /^[ACGU]{0,6}?(C[CU]{4,14})/.exec(rna.slice(0, start)); if (top) { const at = top[0].length - top[1].length; out.push({ kind: "top", name: "TOP motif", start: at, end: at + top[1].length }); }
  for (const match of rna.slice(0, start).matchAll(/G{3,5}[ACGU]{1,7}G{3,5}[ACGU]{1,7}G{3,5}[ACGU]{1,7}G{3,5}/g)) out.push({ kind: "g4", name: "G-quadruplex", start: match.index, end: match.index + match[0].length });
  for (const match of rna.slice(0, start).matchAll(/(?=(C[ACGU]{5}CAG[AU]G[ACU][ACGU]{5}))/g)) { const text = match[1], left = text.slice(1, 6), right = text.slice(12, 17), paired = [...left].filter((base, i) => pairs[base + right[4 - i]]).length; if (paired === 5) out.push({ kind: "ire", name: "Iron-responsive element", start: match.index, end: match.index + text.length }); }
  // A tested sequence counts where most of its 20-base words lie at the same distance, so that single differences do not matter. Literature first.
  // The words are looked up in one pass over the UTR.
  const words = entryWords(ires), votes = new Map(), reach = Math.min(rna.length, start + 700); for (let at = 0; at + 20 <= reach; at++) for (const [entry, offset] of words.get(rna.slice(at, at + 20)) || []) { if (!votes.has(entry)) votes.set(entry, new Map()); const shifts = votes.get(entry), shift = at - offset; shifts.set(shift, (shifts.get(shift) || 0) + 1); }
  for (const [{ sequence, source }, shifts] of [...votes].sort((a, b) => a[0].order - b[0].order)) {
    const [from, found] = [...shifts].sort((a, b) => b[1] - a[1])[0], begin = Math.max(0, from), end = Math.min(rna.length, from + sequence.length); if (end - begin < 60 || found < .5 * Math.floor((end - begin - 10) / 10) || begin >= start || out.some(item => item.kind === "ires" && begin < item.end && end > item.start)) continue; out.push({ kind: "ires", source, name: "Ribosome entry site", start: begin, end: Math.min(end, start) });
  }
  return out.sort((a, b) => a.start - b.start);
}
/** Genome pieces of the transcript range [from, to), where `exons` are in genome order. */
export function genomeRanges(exons, minus, from, to) {
  const out = []; let before = 0; for (const [start, end] of minus ? [...exons].reverse() : exons) { const size = end - start, a = Math.max(from, before) - before, b = Math.min(to, before + size) - before; if (b > a) out.push(minus ? [end - b, end - a] : [start + a, start + b]); before += size; } return out;
}
/** Distinct 5′ UTRs. Those with the same start codon and splicing whose first base lies within 30 bases are one; predicted ones count only alone. */
export function possibleUtr5s(list, minus) {
  const cap = item => minus ? item.exons.at(-1)[1] : item.exons[0][0], rest = item => `${item.start}|${(minus ? [...item.parts].reverse().map(([a, b]) => [b, a]) : item.parts).flat().slice(1).join()}`, curated = list.some(item => !item.predicted), out = [];
  for (const item of list) { if (curated && item.predicted) continue; const twin = out.find(other => rest(other) === rest(item) && Math.abs(cap(other) - cap(item)) <= 30); if (twin) twin.ids = [...twin.ids, ...item.ids]; else out.push({ ...item, ids: [...item.ids] }); } return out;
}
/** Carries values of an older genome over by sequence: anchors of 20 bases that agree with each other cover what lies between them. */
export function carryOver(regions, source, values) {
  // One pass over the older sequence finds every anchor. Words that occur twice there are no use.
  const places = new Map(), out = new Map(); for (const { dna } of regions) for (let i = 0; i + 20 <= dna.length; i += 5) places.set(dna.slice(i, i + 20), -1);
  for (let at = 0; at + 20 <= source.dna.length; at++) { const word = source.dna.slice(at, at + 20), known = places.get(word); if (known !== undefined) places.set(word, known === -1 ? at : -2); }
  for (const { start, dna } of regions) { let last = null; const cover = (from, to, shift) => { for (let at = from; at < to; at++) { const value = values.get(at + shift); if (value !== undefined) out.set(at, value); } };
    for (let i = 0; i + 20 <= dna.length; i += 5) { const found = places.get(dna.slice(i, i + 20)); if (found < 0) continue; const shift = source.start + found - (start + i); cover(last && last.shift === shift && start + i - last.at < 400 ? last.at : start + i, start + i + 20, shift); last = { at: start + i, shift }; } } return out;
}
