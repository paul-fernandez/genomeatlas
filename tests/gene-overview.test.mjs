import assert from "node:assert/strict";
import test from "node:test";
import { diseaseFacts, targetFacts, composeDescription, describeFromAnnotation, hgncFacts, topTissues, uniprotFacts } from "../src/gene-overview.js";

test("only one approved, exactly matching symbol is accepted", () => {
  const row = { status: "Approved", symbol: "KIF3B", name: "kinesin family member 3B", alias_symbol: ["FLA8", "KLP-11"], prev_symbol: ["FLA8"], mane_select: ["ENST00000375712.4", "NM_004798.4"] };
  const facts = hgncFacts({ response: { docs: [row, { ...row, status: "Entry Withdrawn" }] } }, "kif3b");
  assert.deepEqual([facts.aliases, facts.mane], [["FLA8", "KLP-11"], "NM_004798.4"]);
  assert.equal(hgncFacts({ response: { docs: [row] } }, "KIF3A"), null); assert.equal(hgncFacts(undefined, "KIF3A"), null);
});
test("UniProt comments become facts without citations, self pairs or other species", () => {
  const pair = (geneName, numberOfExperiments, organismDiffer = false) => ({ interactantTwo: { geneName }, numberOfExperiments, organismDiffer });
  const facts = uniprotFacts([{ comments: [
    { commentType: "FUNCTION", texts: [{ value: "Moves cargo (PubMed:1, PubMed:22). Uses ATP (By similarity)." }] },
    { commentType: "INTERACTION", interactions: [pair("CDK4", 18), pair("CDK6", 19), pair("KIF3B", 50), pair("Kif3a", 9, true), pair("CDK4", 3)] },
    { commentType: "DISEASE", note: { texts: [] } }, { commentType: "DISEASE", disease: { diseaseId: "Retinitis pigmentosa 89", acronym: "RP89", diseaseCrossReference: { database: "MIM", id: "618955" } } },
    { commentType: "SUBCELLULAR LOCATION", subcellularLocations: [{ location: { value: "Cytoplasm, cytoskeleton" } }, { location: { value: "Nucleus" } }, { location: { value: "Nucleus" } }] }] }], "KIF3B");
  assert.deepEqual(facts.functions.map(item => item.text), ["Moves cargo. Uses ATP (by similarity)."]);
  assert.deepEqual(facts.partners.map(item => item.name), ["CDK6", "CDK4"]); assert.deepEqual(facts.locations, ["Cytoskeleton", "Nucleus"]);
  assert.deepEqual(facts.diseases, [{ name: "Retinitis pigmentosa 89", short: "RP89", omim: "618955" }]);
});
test("tissues are ranked, and a silent gene has none", () => {
  const tissues = [{ tissueSiteDetailId: "Testis", tissueSiteDetail: "Testis" }], row = (id, median) => ({ tissueSiteDetailId: id, median });
  assert.deepEqual(topTissues({ rows: [row("Whole_Blood", 2), row("Testis", 40), row("Liver", .2)], tissues }), { measured: true, top: [{ name: "Testis", tpm: 40 }, { name: "Whole Blood", tpm: 2 }] });
  assert.deepEqual(topTissues({ rows: [row("Liver", .2)] }), { measured: true, top: [] }); assert.equal(topTissues().measured, false);
});
test("curated text leads, and automated sentences appear only when nothing else exists", () => {
  const curated = "Acts in mitosis. [provided by RefSeq, Jul 2008]", automated = "Predicted to be located in membrane. [provided by Alliance of Genome Resources, Apr 2022]";
  assert.deepEqual(composeDescription(curated, ["Moves cargo."]).map(part => [part.text, part.source, part.note]), [["Acts in mitosis.", "NCBI Gene", "RefSeq, Jul 2008"], ["Moves cargo.", "UniProt", ""]]);
  assert.deepEqual(composeDescription(automated, ["Moves cargo.", "Also binds."]).map(part => part.source), ["UniProt", "UniProt"]);
  assert.deepEqual(composeDescription(automated, []).map(part => [part.text, part.automated]), [["Predicted to be located in membrane.", true]]);
  assert.deepEqual(composeDescription("", []), []); assert.equal(composeDescription("No credit here.")[0].text, "No credit here.");
});
test("the annotation sentence states overlaps and the nearest named coding gene", () => {
  const gene = ["20", 1000, 5000, "+", "LOC1", "LOC1", "lncRNA"], other = (start, end, strand, id, type = "protein_coding") => ["20", start, end, strand, id, id, type];
  assert.equal(describeFromAnnotation(gene, "long noncoding RNA gene", "q11.21", [gene, other(4000, 9000, "-", "AS1", "lncRNA"), other(17000, 20000, "+", "ABC"), other(5100, 5200, "+", "LOC99")]),
    "LOC1 is a long noncoding RNA gene spanning 4.0 kb on 20q11.21. It overlaps AS1 on the opposite strand. The nearest named protein-coding gene is ABC, 12 kb away.");
  assert.equal(describeFromAnnotation(gene, "pseudogene", "", [other(500, 9000, "+", "HOST")]), "LOC1 is a pseudogene spanning 4.0 kb on chromosome 20. It overlaps HOST on the same strand.");
});
test("Open Targets facts are plain and leave out measurements", () => {
  const disease = (name, area, ids, score = .5) => ({ score, disease: { id: name, name, therapeuticAreas: [{ name: area }] }, datatypeScores: ids.map((id, i) => ({ id, score: 1 - i / 10 })) });
  const target = { geneticConstraint: [{ constraintType: "lof", oe: .19, oeUpper: .34 }], targetClass: [{ label: "Enzyme" }], pathways: [{ pathway: "A", pathwayId: "R-1" }, { pathway: "A", pathwayId: "R-1" }], drugAndClinicalCandidates: { rows: [{ maxClinicalStage: "PHASE_2", drug: { id: "1", name: "ABC" } }, { maxClinicalStage: "APPROVAL", drug: { id: "2", name: "XYZ" } }] }, mousePhenotypes: [{ modelPhenotypeClasses: [{ label: "cellular phenotype" }, { label: "muscle phenotype" }] }],
    associatedDiseases: { rows: [disease("Known one, 3", "cancer", ["clinical"]), disease("height", "measurement", ["genetic_association"]), disease("only papers", "cancer", ["literature"]), disease("asthma", "respiratory disease", ["genetic_association", "genetic_literature", "literature"])] } };
  const facts = targetFacts(target); assert.equal(facts.type, "Enzyme"); assert.equal(facts.pathways.length, 1); assert.match(facts.tolerance.text, /Poorly/); assert.deepEqual(facts.drugs.map(item => [item.name, item.stage]), [["Xyz", "Approved"], ["Abc", "Phase 2"]]); assert.deepEqual(facts.mice, ["muscle"]);
  const { linked } = diseaseFacts([{ name: "Known one 3" }], target); assert.deepEqual(linked.map(item => [item.name, item.evidence]), [["Asthma", ["genetics", "papers"]]]); assert.deepEqual(diseaseFacts([], null).linked, []);
});
