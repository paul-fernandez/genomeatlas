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
const parse = name => /^(?:[a-z]{3}-)?(let|mir)-(\d+)([a-z]*)(?:-\d+(?![\dp]))?(?:-([35])p)?/i.exec(name);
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
