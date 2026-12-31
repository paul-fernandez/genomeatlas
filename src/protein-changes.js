/**
 * Groups alignment operations into the changes a reader would describe: inserted, deleted
 * or replaced stretches. An aligner scatters one replaced end over many small gaps, so
 * short or poorly matching islands between gaps belong to the same change.
 */
export function proteinChanges(operations, reference, isoform) {
  const changes = [], isGap = op => op.type === "insertion" || op.type === "deletion";
  const solid = island => {
    const identity = island.filter(op => op.type === "match").length / island.length;
    return island.length >= 10 && identity >= .6 || island.length >= 6 && identity === 1;
  };
  let current = [];
  const finish = () => {
    if (current.some(isGap)) {
      let refStart = Infinity, refEnd = -1, isoStart = Infinity, isoEnd = -1;
      for (const { type, ref, iso } of current) {
        refStart = Math.min(refStart, ref); isoStart = Math.min(isoStart, iso);
        refEnd = Math.max(refEnd, ref + Number(type !== "insertion")); isoEnd = Math.max(isoEnd, iso + Number(type !== "deletion"));
      }
      while (refStart < refEnd && isoStart < isoEnd && reference[refStart] === isoform[isoStart]) { refStart++; isoStart++; }
      while (refStart < refEnd && isoStart < isoEnd && reference[refEnd - 1] === isoform[isoEnd - 1]) { refEnd--; isoEnd--; }
      if (refEnd > refStart || isoEnd > isoStart) changes.push({ refStart, refEnd, isoStart, isoEnd,
        type: refEnd === refStart ? "insertion" : isoEnd === isoStart ? "deletion" : "replacement" });
    }
    current = [];
  };
  for (let i = 0; i < operations.length;) {
    if (isGap(operations[i])) { current.push(operations[i++]); continue; }
    let end = i;
    while (end < operations.length && !isGap(operations[end])) end++;
    const island = operations.slice(i, end);
    if (solid(island)) finish(); else current.push(...island);
    i = end;
  }
  finish();
  return changes;
}

/** Isoform index for every reference residue. Between changes the two proteins advance together; -1 marks a changed residue. */
export function residueMap(changes, referenceLength) {
  const map = Array(referenceLength).fill(-1);
  let ref = 0, iso = 0;
  for (const change of [...changes, { refStart: referenceLength, refEnd: referenceLength }]) {
    while (ref < change.refStart) map[ref++] = iso++;
    ref = change.refEnd; iso = change.isoEnd;
  }
  return map;
}
