// Scores user-supplied additive PWM weights in A,C,G,T order.
self.onmessage = ({ data: { sequence, start, matrix, threshold, strand } }) => {
  const bases = "ACGT", width = matrix.length, records = [];
  for (let offset = 0; offset + width <= sequence.length; offset++) {
    let score = 0;
    for (let column = 0; column < width; column++) {
      const index = offset + (strand === "-" ? width - 1 - column : column);
      const base = bases.indexOf(sequence[index]);
      if (base < 0) { score = -Infinity; break; }
      score += matrix[column][strand === "-" ? 3 - base : base];
    }
    if (score >= threshold) {
      if (records.length === 10000) break;
      records.push({ start: start + offset, end: start + offset + width, score, strand, interpretation: "Predicted genomic motif" });
    }
  }
  self.postMessage(records);
};
