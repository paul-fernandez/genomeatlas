import assert from "node:assert/strict";
import test from "node:test";
import { clusterTissues, cellClass, cellClasses, developmentSeries, developmentStages, familyGroups, heatColor, mergeIsoforms, orderTissues, quartiles, organLineages, shortLabel, shortTissue, tissueSystem, tissueSystems, transcriptTotals } from "../src/expression-view.js";

const system = id => tissueSystems[tissueSystem(id)][0];
test("tissues join their body system, and cultured cells never pass for a tissue", () => {
  assert.deepEqual(["Brain_Cortex", "Nerve_Tibial", "Artery_Aorta", "Muscle_Skeletal", "Esophagus_Muscularis", "Breast_Mammary_Tissue", "Minor_Salivary_Gland", "Whole_Blood", "Kidney_Medulla", "Cells_Cultured_fibroblasts", "Cells_EBV-transformed_lymphocytes", "Brain_Spinal_cord_cervical_c-1"].map(system),
    ["Brain and nerve", "Brain and nerve", "Heart and vessels", "Muscle, fat and skin", "Digestive", "Reproductive", "Glands", "Blood and immune", "Lung, kidney and bladder", "Cultured cells", "Cultured cells", "Brain and nerve"]);
  assert.equal(shortTissue("Brain - Nucleus accumbens (basal ganglia)"), "Nucleus accumbens"); assert.equal(shortTissue("Brain - Frontal Cortex (BA9)"), "Frontal Cortex (BA9)");
});
test("orders keep every tissue once, and systems stay together", () => {
  const medians = new Map([["Brain_Cortex", 5], ["Liver", 90], ["Brain_Amygdala", 50], ["Spleen", 0], ["Stomach", 1]]), ids = [...medians.keys()];
  assert.deepEqual(orderTissues(ids, "value", medians).ids, ["Liver", "Brain_Amygdala", "Brain_Cortex", "Stomach", "Spleen"]);
  assert.deepEqual(orderTissues(ids, "system", medians).ids, ["Liver", "Stomach", "Brain_Amygdala", "Brain_Cortex", "Spleen"]);
  const profiles = new Map([["Brain_Cortex", [1, 9]], ["Liver", [9, 0]], ["Brain_Amygdala", [1, 8]], ["Spleen", [8, 0]], ["Stomach", [9, 1]]]), { ids: order, root } = orderTissues(ids, "pattern", medians, profiles);
  assert.deepEqual([...order].sort(), [...ids].sort()); assert.equal(Math.abs(order.indexOf("Brain_Cortex") - order.indexOf("Brain_Amygdala")), 1); assert.equal(root.leaves.length, 5);
  const heights = node => node.children?.forEach(child => { assert.ok(child.height <= node.height); heights(child); }); heights(root);
  assert.deepEqual(clusterTissues([]).order, []);
});
test("quartiles ignore gaps in the data", () => {
  assert.deepEqual(quartiles([4, 1, 3, 2, 5, NaN]), { q1: 2, median: 3, q3: 4, min: 1, max: 5, n: 5 }); assert.equal(quartiles([]), null);
});
test("the most specific real family wins over broad and catch-all groups", () => {
  const group = (name, size) => ({ name, members: Array(size).fill(0) });
  assert.deepEqual(familyGroups([group("Zinc fingers CCCH-type", 59), group("Muscleblind like", 3)]).map(item => item.name), ["Muscleblind like", "Zinc fingers CCCH-type"]);
  assert.deepEqual(familyGroups([group("Long non-coding RNAs with non-systematic symbols", 40), group("Zinc fingers C2H2-type", 700), group("Alone", 1)]), []);
});
test("heat colors change lightness in one direction", () => {
  const lightness = light => [0, .2, .4, .6, .8, 1].map(at => heatColor(at, light).match(/\d+/g).map(Number)).map(([r, g, b]) => .3 * r + .6 * g + .1 * b);
  const dark = lightness(false), pale = lightness(true); for (let i = 1; i < 6; i++) { assert.ok(dark[i] > dark[i - 1]); assert.ok(pale[i] < pale[i - 1]); }
});
test("a gene that GRCh38 repeats is counted by its transcripts, and other genes are left alone", () => {
  const ids = ["a", "b", "c", "d", "e", "f"], map = values => new Map(ids.map((id, i) => [id, values[i]]));
  assert.deepEqual([...transcriptTotals(map([1, 1.1, .2, .5, .9, 1]), [map([60, 50, 15, 20, 40, 50]), map([20, 26, 7, 9, 12, 14])]).values()], [80, 76, 22, 29, 52, 64]);
  assert.equal(transcriptTotals(map([10, 9, 8, 7, 9, 9]), [map([14, 13, 11, 9, 10, 15])]), null); assert.equal(transcriptTotals(map([.1, 0, .1, 0, 0, .1]), [map([1, 1, 2, 1, 1, 1])]), null); assert.equal(transcriptTotals(map([1, 1, 1, 1, 1, 1]), []), null);
});
test("cell types join their class, and organ averages weigh by cells", () => {
  const name = cell => cellClasses[cellClass(cell)][0];
  assert.deepEqual(["Microglia", "Corticotrophs", "Syncytiotrophoblasts", "Cdcs", "Vascular smooth muscle cells", "Vascular endothelial cells", "Pancreatic islet cells", "Pancreatic acinar cells", "Retinal pigment epithelial cells", "Salivary ionocytes", "Bone marrow mscs", "Fallopian tube ciliated cells", "Loop of henle epithelial cells", "Innate lymphoid cells"].map(name),
    ["Nerve cells", "Hormone-producing cells", "Reproductive cells", "Blood and immune cells", "Muscle, fat and connective cells", "Blood vessel cells", "Hormone-producing cells", "Digestive cells", "Skin, eye and other cells", "Digestive cells", "Muscle, fat and connective cells", "Reproductive cells", "Lung and kidney cells", "Blood and immune cells"]);
  const cell = (type, value, count, group, subgroup) => ({ organ: "lung", type, value, count, group, subgroup }), { organs, lineages } = organLineages([cell("CD4 T cell", 10, 300, "immune", "T cell"), cell("CD8 T cell", 30, 100, "immune", "T cell"), cell("rare", 999, 3, "immune", "T cell"), cell("fibroblast", 4, 80, "stromal", "fibroblast")]);
  assert.equal(organs.get("lung").get("T cells").value, 15); assert.deepEqual(lineages, ["T cells", "Connective tissue"]);
});
test("every Human Protein Atlas tissue has the right body system", () => {
  const groups = { "Brain and nerve": "Amygdala, Basal ganglia, Cerebellum, Cerebral cortex, Choroid plexus, Hippocampal formation, Hypothalamus, Midbrain, Retina, Spinal cord", "Heart and vessels": "Blood vessel, Heart muscle", "Muscle, fat and skin": "Adipose tissue, Skeletal muscle, Skin, Smooth muscle",
    Digestive: "Colon, Duodenum, Esophagus, Gallbladder, Liver, Rectum, Small intestine, Stomach, Tongue", Reproductive: "Breast, Cervix, Endometrium, Epididymis, Fallopian tube, Ovary, Placenta, Prostate, Seminal vesicle, Testis, Vagina", Glands: "Adrenal gland, Pancreas, Parathyroid gland, Pituitary gland, Salivary gland, Thyroid gland",
    "Blood and immune": "Appendix, Bone marrow, Lymph node, Spleen, Thymus, Tonsil", "Lung, kidney and bladder": "Kidney, Lung, Urinary bladder" };
  for (const [name, list] of Object.entries(groups)) for (const tissue of list.split(", ")) assert.equal(system(tissue), name, tissue);
});
test("transcripts of one isoform are added up, and pieces go to the isoforms they fit without losing any RNA", () => {
  const row = (id, kind, label, a, b, fits) => ({ id, match: kind && { kind, label, fits }, values: new Map([["x", a], ["y", b]]) });
  const input = [row("203", "splicing", "A1-A", 10, 0), row("209", "protein", "A1-A", 20, 0), row("202", "mane", "A1-B", 10, 60), row("201", "near", "Near A1-A", 7, 8), row("207", "retained", "A1-A or 1 similar", 8, 4, ["A1-A", "A1-B"]), row("212", "part", "A1-C or 2 similar", 5, 6, ["A1-C", "A1-D", "A1-E"]), row("odd", undefined, "", 1, 2), row("5", "splicing", "Isoform 5d", 1, 0), row("6", "splicing", "Isoform 5a", 1, 0)], rows = mergeIsoforms(input);
  const at = label => { const item = rows.find(row => row.label === label); return [item.values.get("x"), item.values.get("y")]; };
  assert.deepEqual(at("A1-A"), [36, 0]); assert.deepEqual(at("A1-B"), [12, 64]); assert.deepEqual(at("A1-C or 2 similar"), [5, 6]); assert.deepEqual(at("Isoform 5"), [2, 0]);
  assert.deepEqual(rows.slice(-2).map(item => item.label), ["Variant of A1-A", "Unusual RNA"]);
  for (const id of ["x", "y"]) assert.ok(Math.abs(rows.reduce((sum, item) => sum + (item.values.get(id) || 0), 0) - input.reduce((sum, item) => sum + item.values.get(id), 0)) < 1e-9);
});
test("isoforms that share one RNA get a short label", () => {
  assert.equal(shortLabel("Isoform 1 or Isoform 4"), "Isoform 1 / 4"); assert.equal(shortLabel("Isoform 24 or 9 similar"), "Isoform 24 or 9 similar"); assert.equal(shortLabel("A1-A"), "A1-A"); assert.equal(shortLabel("Isoform 2 or Noncoding 1"), "Isoform 2 or Noncoding 1");
});
test("development tells apart what was not sampled and what was not detected", () => {
  const stages = developmentStages.map(([name]) => name), shuffled = [...stages].sort(), row = (organ, skip) => ({ id: `E-MTAB-6814 - ${organ}`, expressions: shuffled.map(name => skip.includes(name) ? {} : { value: stages.indexOf(name) + 1 }) });
  const [forebrain, ovary] = developmentSeries({ columnHeaders: shuffled.map(factorValue => ({ factorValue })), profiles: { rows: [row("ovary", ["neonate"]), row("forebrain", ["6 week post conception", "elderly"]), { id: "E-MTAB-5015 - gut", expressions: [] }] } });
  assert.equal(forebrain.name, "Forebrain"); assert.deepEqual(forebrain.values.slice(0, 4), [1, 2, null, 4]); assert.equal(forebrain.values.at(-1), 0); assert.equal(ovary.values[stages.indexOf("neonate")], null); assert.deepEqual(developmentSeries({}), []);
});
