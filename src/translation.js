const CODONS = {
  TTT:"F",TTC:"F",TTA:"L",TTG:"L",TCT:"S",TCC:"S",TCA:"S",TCG:"S",TAT:"Y",TAC:"Y",TAA:"*",TAG:"*",TGT:"C",TGC:"C",TGA:"*",TGG:"W",
  CTT:"L",CTC:"L",CTA:"L",CTG:"L",CCT:"P",CCC:"P",CCA:"P",CCG:"P",CAT:"H",CAC:"H",CAA:"Q",CAG:"Q",CGT:"R",CGC:"R",CGA:"R",CGG:"R",
  ATT:"I",ATC:"I",ATA:"I",ATG:"M",ACT:"T",ACC:"T",ACA:"T",ACG:"T",AAT:"N",AAC:"N",AAA:"K",AAG:"K",AGT:"S",AGC:"S",AGA:"R",AGG:"R",
  GTT:"V",GTC:"V",GTA:"V",GTG:"V",GCT:"A",GCC:"A",GCA:"A",GCG:"A",GAT:"D",GAC:"D",GAA:"E",GAG:"E",GGT:"G",GGC:"G",GGA:"G",GGG:"G",
};

export function reverseComplement(sequence) {
  return sequence.replace(/[ACGTN]/gi, base => ({ A:"T", C:"G", G:"C", T:"A", N:"N" })[base.toUpperCase()]).split("").reverse().join("");
}

export function translateDNA(sequence, frame = 0) {
  if (!Number.isInteger(frame) || frame < 0 || frame > 5) throw new RangeError("Reading frame must be 0 through 5");
  const reverse = frame >= 3, offset = frame % 3, dna = reverse ? reverseComplement(sequence) : sequence.toUpperCase();
  let protein = "";
  for (let i = offset; i + 2 < dna.length; i += 3) protein += CODONS[dna.slice(i, i + 3)] || "X";
  return protein;
}

function transcriptOrder(features, strand) {
  return [...features].sort((a, b) => strand === "+" ? a[1] - b[1] : b[1] - a[1]);
}

export async function assembleTranscript(chr, strand, exons, cds, fetchRange) {
  const orderedExons = transcriptOrder(exons, strand), orderedCds = transcriptOrder(cds, strand);
  const readFeature = async feature => {
    const sequence = await fetchRange(chr, feature[1], feature[2]);
    return strand === "+" ? sequence : reverseComplement(sequence);
  };
  const transcript = (await Promise.all(orderedExons.map(readFeature))).join("");
  const coding = (await Promise.all(orderedCds.map(readFeature))).join("");
  let consumed = 0;
  for (const feature of orderedCds) {
    const phase = Number(feature[8]);
    if (feature[0] === "c" && Number.isInteger(phase) && phase >= 0 && phase <= 2) {
      const expected = (3 - consumed % 3) % 3;
      if (phase !== expected) throw new Error(`CDS phase mismatch at ${feature[1]}–${feature[2]}: expected ${expected}, found ${phase}`);
    }
    if (feature[0] === "c") consumed += feature[2] - feature[1];
  }
  return { transcript, coding, protein: translateDNA(coding) };
}
