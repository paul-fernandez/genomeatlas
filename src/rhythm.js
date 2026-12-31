/** Daily rhythms in GTEx, and expression in the developing brain. No DOM, no requests. */
const median = values => { const sorted = [...values].sort((a, b) => a - b), middle = sorted.length >> 1; return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2; };

/** Hours of `gtex-body-time.json`, one per sample; null where the donor's time is unknown. */
export const decodeTimes = text => (text.match(/../g) || []).map(pair => pair === "zz" ? null : parseInt(pair, 36) / 10);

/** Fits one 24-hour wave to log2(TPM + 1). `fold` is peak over trough, `peak` its hour, `p` from the F test against a flat line. */
export function fitRhythm(values, hours) {
  const n = values.length; if (n < 24) return null;
  const angles = hours.map(hour => hour * Math.PI / 12), y = values.map(value => Math.log2(value + 1)), rows = [0, 1, 2].map(() => [0, 0, 0, 0]);
  y.forEach((value, i) => { const x = [1, Math.cos(angles[i]), Math.sin(angles[i])]; for (let a = 0; a < 3; a++) { for (let b = 0; b < 3; b++) rows[a][b] += x[a] * x[b]; rows[a][3] += x[a] * value; } });
  for (let i = 0; i < 3; i++) {
    const lead = rows[i][i]; if (Math.abs(lead) < 1e-9) return null;
    for (let c = i; c < 4; c++) rows[i][c] /= lead;
    for (let r = 0; r < 3; r++) if (r !== i) { const factor = rows[r][i]; for (let c = i; c < 4; c++) rows[r][c] -= factor * rows[i][c]; }
  }
  const [level, a, b] = rows.map(row => row[3]), mean = y.reduce((sum, value) => sum + value, 0) / n, at = hour => level + a * Math.cos(hour * Math.PI / 12) + b * Math.sin(hour * Math.PI / 12);
  let total = 0, left = 0; y.forEach((value, i) => { total += (value - mean) ** 2; left += (value - at(hours[i])) ** 2; });
  const amplitude = Math.hypot(a, b), tpm = hour => Math.max(0, 2 ** at(hour) - 1);
  const peak = (Math.atan2(b, a) * 12 / Math.PI + 24) % 24, low = tpm(peak + 12);
  return { peak, fold: low > .05 ? tpm(peak) / low : 2 ** (2 * amplitude), p: total > 0 ? Math.min(1, (left / total) ** ((n - 3) / 2)) : 1, curve: Array.from({ length: 25 }, (_, hour) => tpm(hour)) };
}

/**
 * Rhythm of one gene in every tissue. `samples` maps a tissue to its values in the order of the GTEx API and `times` to its hours.
 * A tissue where the two differ in length is left out, since the order would be a guess.
 */
export function dailyRhythms(samples, times) {
  const out = [];
  for (const [tissue, values] of samples) {
    const hours = times.get(tissue); if (!hours || hours.length !== values.length) continue;
    const known = values.map((value, i) => [value, hours[i]]).filter(([, hour]) => hour !== null); if (median(known.map(([value]) => value)) < .5) continue;
    const fit = fitRhythm(known.map(([value]) => value), known.map(([, hour]) => hour)); if (!fit) continue;
    const bins = Array.from({ length: 8 }, (_, i) => { const inside = known.filter(([, hour]) => Math.floor(hour / 3) % 8 === i).map(([value]) => value); return { hour: i * 3 + 1.5, value: inside.length >= 3 ? median(inside) : null, donors: inside.length }; });
    out.push({ tissue, donors: known.length, bins, ...fit });
  }
  // Benjamini-Hochberg over the tissues of this gene.
  out.sort((a, b) => a.p - b.p); let least = 1; for (let i = out.length - 1; i >= 0; i--) { least = Math.min(least, out[i].p * out.length / (i + 1)); out[i].q = least; }
  for (const row of out) row.rhythmic = row.q < .01 && row.fold >= 1.25;
  return out;
}
/** Genes that Talamanca et al. used to work out the time of each donor. */
export const clockReference = new Set(["DBP", "PER3", "TEF", "NR1D2", "PER1", "PER2", "NPAS2", "BMAL1", "ARNTL", "NR1D1", "CRY1", "CRY2", "CIART"]);
export const clockTime = hour => { const minutes = Math.round(hour * 2) * 30 % 1440; return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`; };

/** Ages of BrainSpan donors, grouped so that most groups hold several donors. */
export const brainStages = [["8–9 weeks after conception", ["8 pcw", "9 pcw"]], ["12–13 weeks after conception", ["12 pcw", "13 pcw"]], ["16–17 weeks after conception", ["16 pcw", "17 pcw"]], ["19–21 weeks after conception", ["19 pcw", "21 pcw"]],
  ["24–26 weeks after conception", ["24 pcw", "25 pcw", "26 pcw"]], ["35–37 weeks after conception", ["35 pcw", "37 pcw"]], ["4–10 months old", ["4 mos", "10 mos"]], ["1–2 years old", ["1 yrs", "2 yrs"]], ["3–4 years old", ["3 yrs", "4 yrs"]],
  ["8–11 years old", ["8 yrs", "11 yrs"]], ["13–15 years old", ["13 yrs", "15 yrs"]], ["18–19 years old", ["18 yrs", "19 yrs"]], ["21–23 years old", ["21 yrs", "23 yrs"]], ["30–40 years old", ["30 yrs", "36 yrs", "37 yrs", "40 yrs"]]];
const brainRegions = [["Cerebellum", /cerebell|rhombic/i], ["Hippocampus", /hippocamp/i], ["Amygdala", /amygdal/i], ["Striatum", /striatum|ganglionic/i], ["Thalamus", /thalam/i], ["Cerebral cortex", /cort/i]];
/** The Allen API gives log2(RPKM + 1) per sample. */
export function brainSeries(answer) {
  const levels = answer?.probes?.[0]?.expression_level, samples = answer?.samples || []; if (!levels?.length || levels.length !== samples.length || levels.every(level => level === null)) return [];
  const groups = new Map(["Cerebral cortex", "Hippocampus", "Amygdala", "Striatum", "Thalamus", "Cerebellum"].map(name => [name, brainStages.map(() => [])]));
  samples.forEach((sample, i) => { const region = brainRegions.find(([, pattern]) => pattern.test(sample.structure?.name))?.[0], stage = brainStages.findIndex(([, ages]) => ages.includes(sample.donor?.age)); if (region && stage >= 0 && levels[i] !== null) groups.get(region)[stage].push({ value: 2 ** Number(levels[i]) - 1, donor: sample.donor.name }); });
  return [...groups].map(([name, stages]) => ({ name, system: "brain", values: stages.map(list => list.length ? median(list.map(item => item.value)) : null), donors: stages.map(list => new Set(list.map(item => item.donor)).size) }));
}
