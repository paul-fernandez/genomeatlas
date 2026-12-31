// Global alignment of amino acid sequences. Runs outside the rendering thread.
self.onmessage = ({ data: { id, reference, isoform } }) => {
  const n = reference.length, m = isoform.length;
  if (n * m > 6000000) { self.postMessage({ id, error: "Alignment exceeds the interactive size limit." }); return; }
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
  const map = Array(n).fill(-1), operations = [];
  let i = n, j = m;
  while (i || j) {
    const direction = trace[i * (m + 1) + j];
    if (i && j && direction === 0) { map[i - 1] = j - 1; operations.push({ type: reference[i - 1] === isoform[j - 1] ? "match" : "substitution", ref: --i, iso: --j }); }
    else if (i && (direction === 1 || !j)) operations.push({ type: "deletion", ref: --i, iso: j });
    else operations.push({ type: "insertion", ref: i, iso: --j });
  }
  operations.reverse();
  self.postMessage({ id, map, operations });
};
