const CODONS = {
  TTT:"F",TTC:"F",TTA:"L",TTG:"L",TCT:"S",TCC:"S",TCA:"S",TCG:"S",TAT:"Y",TAC:"Y",TAA:"*",TAG:"*",TGT:"C",TGC:"C",TGA:"*",TGG:"W",
  CTT:"L",CTC:"L",CTA:"L",CTG:"L",CCT:"P",CCC:"P",CCA:"P",CCG:"P",CAT:"H",CAC:"H",CAA:"Q",CAG:"Q",CGT:"R",CGC:"R",CGA:"R",CGG:"R",
  ATT:"I",ATC:"I",ATA:"I",ATG:"M",ACT:"T",ACC:"T",ACA:"T",ACG:"T",AAT:"N",AAC:"N",AAA:"K",AAG:"K",AGT:"S",AGC:"S",AGA:"R",AGG:"R",
  GTT:"V",GTC:"V",GTA:"V",GTG:"V",GCT:"A",GCC:"A",GCA:"A",GCG:"A",GAT:"D",GAC:"D",GAA:"E",GAG:"E",GGT:"G",GGC:"G",GGA:"G",GGG:"G",
};

const PARTNERS = Uint8Array.from({ length: 128 }, (_, code) => { const base = String.fromCharCode(code), found = { A:"T", C:"G", G:"C", T:"A", N:"N" }[base.toUpperCase()]; return found ? found.charCodeAt(0) : code; }), asciiDecoder = new TextDecoder();
export function reverseComplement(sequence) {
  const out = new Uint8Array(sequence.length);
  for (let from = 0, to = sequence.length - 1; to >= 0; from++, to--) out[to] = PARTNERS[sequence.charCodeAt(from) & 127];
  return asciiDecoder.decode(out);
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

// Average residue masses in daltons for an unmodified peptide.
const RESIDUE_MASSES = {
  A: 71.0788, C: 103.1388, D: 115.0886, E: 129.1155, F: 147.1766,
  G: 57.0519, H: 137.1411, I: 113.1594, K: 128.1741, L: 113.1594,
  M: 131.1926, N: 114.1038, P: 97.1167, Q: 128.1307, R: 156.1875,
  S: 87.0782, T: 101.1051, V: 99.1326, W: 186.2132, Y: 163.1760,
};

export function peptideMolecularWeight(sequence) {
  if (!sequence) return null;
  let mass = 18.0153; // Water at the peptide termini.
  for (const residue of sequence) {
    const weight = RESIDUE_MASSES[residue];
    if (weight === undefined) return null;
    mass += weight;
  }
  return mass;
}

export function junctionCodon(codon, strand) {
  if (codon.length !== 3) return null;
  const direction = strand === "-" ? -1 : 1, runs = [[codon[0]]], junctions = [];
  for (let i = 1; i < codon.length; i++) {
    const before = codon[i - 1], after = codon[i];
    if (after - before === direction) runs.at(-1).push(after);
    else {
      junctions.push({ donor: before + Number(direction > 0), acceptor: after + Number(direction < 0) });
      runs.push([after]);
    }
  }
  if (!junctions.length) return null;
  // For three single-base exons, use the middle exon and expose both partners.
  const anchor = runs.find(run => run.length === 2) || runs[1];
  const center = anchor.reduce((sum, bp) => sum + bp, 0) / anchor.length + .5;
  const partners = junctions.flatMap(({ donor, acceptor }) => {
    const first = anchor.includes(donor - Number(direction > 0));
    const second = anchor.includes(acceptor - Number(direction < 0));
    return first ? [acceptor] : second ? [donor] : [];
  });
  return { codon, center, anchor, junctions, partners, key: codon.join(":") };
}
