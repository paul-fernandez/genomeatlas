/**
 * Matches transcripts of two annotations on different assemblies by structure, not by position.
 * Splicing fixes the length of every internal exon, so equal internal exons in equal order mean the same splicing.
 */
const NEAR = (a, b) => Math.abs(a - b) <= Math.max(20, .02 * Math.max(a, b));
/** `exons` and `coding` are [start, end) intervals in any order; `minus` is true on the bottom strand. */
export function transcriptShape({ exons, coding = [], minus }) {
  const order = list => [...list].sort((a, b) => minus ? b[0] - a[0] : a[0] - b[0]), sorted = order(exons);
  // A stop codon can be a feature of its own beside the coding part of the same exon.
  const parts = []; for (const [start, end] of [...coding].sort((a, b) => a[0] - b[0])) { const last = parts.at(-1); if (last && start <= last[1]) last[1] = Math.max(last[1], end); else parts.push([start, end]); }
  return { exons: sorted.map(([start, end]) => end - start), introns: sorted.slice(1).map((exon, i) => minus ? sorted[i][0] - exon[1] : exon[0] - sorted[i][1]), coding: order(parts).map(([start, end]) => end - start) };
}
const inner = shape => shape.exons.slice(1, -1), equal = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);
export function sameSplicing(a, b) {
  if (a.exons.length !== b.exons.length || a.exons.length < 2 || !equal(inner(a), inner(b)) || !a.introns.every((value, i) => NEAR(value, b.introns[i]))) return false;
  // Two exons have no internal one to compare, so one of them has to agree exactly.
  return a.exons.length > 2 || a.exons[0] === b.exons[0] || a.exons.at(-1) === b.exons.at(-1);
}
/** True when every junction of `short` follows in order inside `long`, with no exon reaching past the one it lies in. `loose` allows a kept intron. */
export function partOf(short, long, loose = false) {
  const count = short.introns.length; if (!count) return false;
  for (let at = 0; at + count <= long.introns.length; at++) {
    const fits = short.introns.every((intron, i) => NEAR(intron, long.introns[at + i])) && inner(short).every((exon, i) => exon === long.exons[at + 1 + i]);
    if (fits && (loose || (at === 0 || short.exons[0] <= long.exons[at]) && (at + count === long.introns.length || short.exons.at(-1) <= long.exons[at + count]))) return true;
  }
  return false;
}
/** The share of junctions in `short` that `long` has too, in the same order. */
function sharedJunctions(short, long) {
  let at = 0, found = 0; for (const intron of short.introns) { const next = long.introns.findIndex((other, i) => i >= at && NEAR(intron, other)); if (next >= 0) { found++; at = next + 1; } }
  return short.introns.length ? found / short.introns.length : 0;
}
// Internal exons changed, added or missing between two transcripts, by longest common subsequence.
function differences(a, b) {
  const row = Array(b.length + 1).fill(0);
  for (const value of a) { let diagonal = 0; for (let i = 1; i <= b.length; i++) { const above = row[i]; row[i] = value === b[i - 1] ? diagonal + 1 : Math.max(row[i], row[i - 1]); diagonal = above; } }
  return Math.max(a.length, b.length) - row[b.length];
}
export const proteinLabel = label => label.replace(/(\d)[a-z]+$/, "$1").replace(/ [a-z]$/, "");

/**
 * `mine` are the isoforms on the map: { id, label, protein, shape }. `other` are { id, shape, mane }.
 * Returns id → { kind, label, ids }: "mane" and "splicing" name an isoform, "protein" only its protein.
 * "part" is an incomplete transcript and "retained" one that keeps an intron; both list the isoforms they fit. "near" is a complete one that is not on the map, with its closest isoform. Anything else has no entry.
 */
export function matchTranscripts(mine, other) {
  const bare = id => String(id).split(".")[0], result = new Map();
  const named = (kind, found) => {
    const labels = [...new Set(found.map(item => item.label))], proteins = [...new Set(found.map(item => proteinLabel(item.label)))];
    return { kind, ids: found.map(item => item.id), label: labels.length === 1 ? labels[0] : proteins.length === 1 ? proteins[0] : proteins.join(" or ") };
  };
  for (const { id, shape, mane, retained } of other) {
    const standard = mane && mine.find(item => bare(item.id) === bare(mane)), spliced = mine.filter(item => sameSplicing(item.shape, shape));
    // The standard can share its splicing with isoforms that differ only in where the protein starts.
    if (standard) { result.set(id, named("mane", spliced.includes(standard) ? spliced : [standard])); continue; }
    if (spliced.length) { result.set(id, named("splicing", spliced)); continue; }
    const coding = shape.coding.length && mine.filter(item => equal(item.shape.coding, shape.coding));
    if (coding?.length) { result.set(id, { ...named("protein", coding), label: [...new Set(coding.map(item => proteinLabel(item.label)))].join(" or ") }); continue; }
    // Pieces first by exact fit, then with an end that runs into an intron, then by most of their junctions. Complete transcripts are not pieces.
    const closest = mine.map(item => ({ item, off: differences(inner(shape), inner(item.shape)) })).sort((a, b) => a.off - b.off)[0], size = inner(shape).length;
    let fits = mine.filter(item => partOf(shape, item.shape, retained));
    if (!fits.length && closest && size > 2 && !retained && closest.off <= Math.max(2, size / 2)) { result.set(id, { kind: "near", ids: [closest.item.id], off: closest.off, label: `Near ${proteinLabel(closest.item.label)}` }); continue; }
    if (!fits.length) fits = mine.filter(item => partOf(shape, item.shape, true));
    if (!fits.length) { const shares = mine.map(item => sharedJunctions(shape, item.shape)), best = Math.max(...shares); if (best >= .5) fits = mine.filter((_, i) => shares[i] === best); }
    if (!fits.length) continue;
    const proteins = [...new Set(fits.map(item => proteinLabel(item.label)))];
    result.set(id, { kind: retained ? "retained" : "part", ids: fits.map(item => item.id), fits: proteins, label: proteins.length === 1 ? proteins[0] : `${proteins[0]} or ${proteins.length - 1} similar` });
  }
  return result;
}
