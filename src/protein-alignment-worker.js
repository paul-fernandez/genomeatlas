// Global alignment of amino acid sequences. Runs outside the rendering thread.
// The table needs one byte per residue pair: 10,000 x 10,000 aa is 100 MB.
const LIMIT = 100_000_000;
self.onmessage = ({ data: { id, reference, isoform } }) => {
  const total = reference.length;
  // Identical ends need no table. The shared C-terminus never changes the result. A shared
  // N-terminus can shift a gap inside a repeat, so it is skipped only for oversized pairs.
  let n = total, m = isoform.length, head = 0;
  const tail = [];
  while (n && m && reference[n - 1] === isoform[m - 1]) tail.push({ type: "match", ref: --n, iso: --m });
  if (n * m > LIMIT) {
    while (head < n && head < m && reference[head] === isoform[head]) head++;
    reference = reference.slice(head); isoform = isoform.slice(head); n -= head; m -= head;
  }
  if (n * m > LIMIT) { self.postMessage({ id, error: "Too large to compare: the difference exceeds the 10,000 × 10,000 aa size limit" }); return; }
  const trace = new Uint8Array((n + 1) * (m + 1));
  let previous = new Int32Array(m + 1), current = new Int32Array(m + 1);
  for (let j = 1; j <= m; j++) { previous[j] = -2 * j; trace[j] = 2; }
  for (let i = 1; i <= n; i++) {
    current[0] = -2 * i; trace[i * (m + 1)] = 1;
    for (let j = 1; j <= m; j++) {
      const diagonal = previous[j - 1] + (reference[i - 1] === isoform[j - 1] ? 2 : -1);
      const deletion = previous[j] - 2, insertion = current[j - 1] - 2;
      if (diagonal >= deletion && diagonal >= insertion) { current[j] = diagonal; trace[i * (m + 1) + j] = 0; }
      else if (deletion >= insertion) { current[j] = deletion; trace[i * (m + 1) + j] = 1; }
      else { current[j] = insertion; trace[i * (m + 1) + j] = 2; }
    }
    [previous, current] = [current, previous];
  }
  const map = Array(total).fill(-1), operations = [];
  let i = n, j = m;
  while (i || j) {
    const direction = trace[i * (m + 1) + j];
    if (i && j && direction === 0) { operations.push({ type: reference[i - 1] === isoform[j - 1] ? "match" : "substitution", ref: --i, iso: --j }); }
    else if (i && (direction === 1 || !j)) operations.push({ type: "deletion", ref: --i, iso: j });
    else operations.push({ type: "insertion", ref: i, iso: --j });
  }
  for (const op of operations) { op.ref += head; op.iso += head; }
  for (let k = head; k--;) operations.push({ type: "match", ref: k, iso: k });
  const all = [...tail, ...operations].reverse();
  for (const op of all) if (op.type === "match" || op.type === "substitution") map[op.ref] = op.iso;
  self.postMessage({ id, map, operations: all });
};
