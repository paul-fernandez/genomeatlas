import { reverseComplement, translateDNA } from "./translation.js";
/**
 * Places a transcript from GRCh38 on this genome by sequence, never by coordinate. `source` and `target` are { start, dna } of the
 * top strand; exons and coding are [start, end) in GRCh38. Returns { exons, coding } on the target, or { error } if any part does not fit cleanly.
 */
const WORD = 24;
function offsetNear(source, target, at, direction, from) {
  // Words inside the exon first. One that occurs twice in the gene says nothing, so it grows until it is unique.
  for (let step = 0; step <= 40; step += 4) for (let size = WORD; size <= WORD * 16; size *= 2) {
    const start = direction > 0 ? at + step : at - size - step, word = source.dna.slice(Math.max(0, start - source.start), start - source.start + size);
    if (word.length < size || /N/.test(word)) break;
    const found = target.dna.indexOf(word, Math.max(0, from - target.start)); if (found < 0) break;
    if (target.dna.indexOf(word, found + 1) < 0) return target.start + found - start;
  }
  return null;
}
export function placeTranscript({ exons, coding, minus, source, target }) {
  const spans = [...exons].sort((a, b) => a[0] - b[0]), read = (side, start, end) => side.dna.slice(start - side.start, end - side.start), placed = []; let from = target.start;
  for (const [index, [start, end]] of spans.entries()) {
    const left = offsetNear(source, target, start, 1, from), right = offsetNear(source, target, end, -1, from); if (left === null || right === null) return { error: "An exon is not in this genome" };
    const exon = [start + left, end + right], terminal = index === 0 || index === spans.length - 1, change = Math.abs(right - left);
    if (exon[0] < from || exon[1] <= exon[0] || change > (terminal ? (end - start) * .05 : 0)) return { error: "An exon has another length here" };
    if (!change) { const a = read(source, start, end), b = read(target, ...exon); let off = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) off++; if (off > a.length * .03 + 1) return { error: "An exon has another sequence here" }; }
    placed.push(exon); from = exon[1];
  }
  for (let i = 1; i < placed.length; i++) for (const [mine, theirs] of [[read(target, placed[i - 1][1], placed[i - 1][1] + 2), read(source, spans[i - 1][1], spans[i - 1][1] + 2)], [read(target, placed[i][0] - 2, placed[i][0]), read(source, spans[i][0] - 2, spans[i][0])]]) if (mine !== theirs) return { error: "A splice site is different here" };
  if (!coding) return { exons: placed, coding: [] };
  const move = (at, edge) => { const i = spans.findIndex(([start, end]) => at >= start + (edge ? 1 : 0) && at <= end - (edge ? 0 : 1)); return i < 0 ? null : edge ? placed[i][1] - (spans[i][1] - at) : placed[i][0] + (at - spans[i][0]); };
  const first = move(coding[0], false), last = move(coding[1], true); if (first === null || last === null) return { error: "The coding part is incomplete" };
  const parts = placed.map(([start, end]) => [Math.max(start, first), Math.min(end, last)]).filter(([start, end]) => end > start), dna = parts.map(part => read(target, ...part)).join(""), protein = translateDNA(minus ? reverseComplement(dna) : dna);
  if (dna.length % 3 || protein[0] !== "M" || protein.indexOf("*") !== protein.length - 1) return { error: "The protein does not translate here" };
  return { exons: placed, coding: parts, protein: protein.slice(0, -1) };
}
/** Annotation rows as RefSeq has them: transcript, exons, start codon, coding parts without the stop, and the stop codon. */
export function transcriptRows({ id, gene, strand, exons, coding }) {
  const minus = strand === "-", order = list => minus ? [...list].reverse() : list, base = type => [gene, id, gene, type, strand];
  const rows = [["t", exons[0][0], exons.at(-1)[1], ...base(coding.length ? "mRNA" : "transcript"), ""], ...order(exons).map(([start, end], i) => ["e", start, end, ...base(coding.length ? "mRNA" : "transcript"), String(i + 1)])];
  if (!coding.length) return rows;
  const total = coding.reduce((sum, [start, end]) => sum + end - start, 0);
  // Takes bases `from` to `to` of the coding sequence, which can lie on both sides of an intron.
  const take = (from, to) => { const out = []; let at = 0; for (const [start, end] of order(coding)) { const length = end - start, a = Math.max(from, at) - at, b = Math.min(to, at + length) - at; if (b > a) out.push({ span: minus ? [end - b, end - a] : [start + a, start + b], phase: (3 - (at + a) % 3) % 3 }); at += length; } return out; };
  for (const { span } of take(0, 3)) rows.push(["s", ...span, ...base("unknown"), "0"]);
  for (const { span, phase } of take(0, total - 3)) rows.push(["c", ...span, ...base("unknown"), String(phase)]);
  for (const { span } of take(total - 3, total)) rows.push(["z", ...span, ...base("unknown"), "0"]);
  return rows;
}
