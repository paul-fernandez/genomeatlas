import assert from "node:assert/strict"; import test from "node:test"; import fs from "node:fs";
import { assignLanes, catalogFrom, longestRecord, memeMotifs, motifPattern, normalizeRecords, parseTrackFile, scanMotifs, trackKind, visibleSlice } from "../src/tracks.js";
const motifs = JSON.parse(fs.readFileSync(new URL("../src/rbp-motifs.json", import.meta.url)));

test("the UCSC list becomes leaves this page can ask for", () => {
  const answer = { hs1: { refSeqComposite: { shortLabel: "NCBI RefSeq", type: "bigBed", group: "genes", ncbiRefSeqCurated: { shortLabel: "RefSeq Curated", type: "bigGenePred 12" } }, dbSNP155: { shortLabel: "dbSNP 155", type: "vcfTabix", group: "varRep" }, gc5Base: { shortLabel: "GC Percent", type: "bigWig 0 100", group: "map", longLabel: "GC Percent in 5-Base Windows" } } };
  const list = catalogFrom(answer, "hs1");
  assert.deepEqual(list.map(item => [item.id, item.kind, item.group, item.served !== false]), [["gc5Base", "signal", "Assembly and mapping", true], ["ncbiRefSeqCurated", "genes", "Genes", true], ["dbSNP155", "intervals", "Variation and repeats", false]]);
  assert.equal(trackKind("bigBed 9 +"), "intervals");
});
test("records from every source take one shape", () => {
  const [gene] = normalizeRecords([{ chrom: "chr1", chromStart: 100, chromEnd: 400, name: "X-201", strand: "+", reserved: "76,85,212", blockSizes: "50,100,", chromStarts: "0,200," }]);
  assert.deepEqual([gene.start, gene.end, gene.color, gene.blocks], [100, 400, "rgb(76,85,212)", [[100, 150], [300, 400]]]);
  assert.deepEqual(normalizeRecords([{ start: 7, end: 12, value: 3 }])[0].value, 3);
  const [pred] = normalizeRecords([{ txStart: 100, txEnd: 500, name: "NM_1", name2: "ABC", strand: "-", exonStarts: "100,300,", exonEnds: "150,500," }]);
  assert.deepEqual([pred.start, pred.end, pred.name, pred.blocks], [100, 500, "NM_1", [[100, 150], [300, 500]]]);
  const [repeat] = normalizeRecords([{ genoStart: 10, genoEnd: 20, repName: "L1" }]);
  assert.deepEqual([repeat.start, repeat.end, repeat.name], [10, 20, "L1"]);
  assert.equal(normalizeRecords([{ chromStart: "x" }]).length, 0);
});
test("dropped files are read in their own coordinates", () => {
  const bed = parseTrackFile("peaks.bed", "track name=x\nchr1\t10\t20\tfirst\t0\t-\n1\t30\t40\tsecond\t0\t+\n");
  assert.equal(bed.kind, "intervals"); assert.deepEqual(bed.byChrom.get("1").map(item => item.name), ["first", "second"]);
  assert.equal(parseTrackFile("cov.bedGraph", "chr2\t5\t10\t2.5\n").kind, "signal");
  const gtf = parseTrackFile("genes.gtf", 'chr3\thavana\texon\t101\t200\t.\t-\t.\tgene_name "ABC"; gene_id "G1";\n');
  assert.deepEqual(gtf.byChrom.get("3")[0], { start: 100, end: 200, name: "ABC", strand: "-", value: NaN });
  const wig = parseTrackFile("s.wig", "fixedStep chrom=chr4 start=11 step=5 span=5\n1\n2\n");
  assert.deepEqual(wig.byChrom.get("4"), [{ start: 10, end: 15, value: 1 }, { start: 15, end: 20, value: 2 }]);
  assert.equal(parseTrackFile("v.vcf", "##fileformat\n#CHROM\tPOS\nchr5\t100\t.\tAG\tA\t60\n").byChrom.get("5")[0].name, "AG>A");
});
test("only the records a view touches are drawn", () => {
  const records = normalizeRecords([{ start: 0, end: 900 }, { start: 100, end: 110 }, { start: 500, end: 505 }, { start: 980, end: 990 }]);
  const longest = longestRecord(records); assert.equal(longest, 900);
  assert.deepEqual(visibleSlice(records, { minX: 480, maxX: 520 }, longest).map(item => item.start), [0, 500]);
  assert.deepEqual(visibleSlice(records, { minX: 480, maxX: 520 }, 20).map(item => item.start), [500]);
  assert.equal(visibleSlice(records, { minX: 0, maxX: 1000 }, longest, 2).length, 2);
});
test("rows are worked out in genome coordinates, so they hold still while panning", () => {
  const records = [{ start: 0, end: 10 }, { start: 11, end: 20 }, { start: 5, end: 30 }];
  const { lanes, dropped } = assignLanes(records, { gap: 3, least: 1, limit: 8 });
  assert.deepEqual(records.map(record => record.lane), [0, 1, 2]);
  assert.equal(lanes, 3); assert.equal(dropped, 0);
  const tight = [{ start: 0, end: 10 }, { start: 11, end: 20 }, { start: 5, end: 30 }];
  assert.equal(assignLanes(tight, { gap: 3, least: 1, limit: 1 }).dropped, 2);
  const crowd = [{ start: 100, end: 106, name: "X" }, { start: 101, end: 107, name: "X" }, { start: 400, end: 406, name: "X" }];
  assignLanes(crowd, { gap: 4, least: 50, limit: 9, thin: true });
  assert.deepEqual(crowd.map(record => record.lane), [0, -1, 0]);
});

test("motifs match the genome on both strands", () => {
  assert.equal(motifPattern("UGUGUKK"), "TGTGT[GT][GT]");
  const found = scanMotifs("AAATGTGTGGAAA", 1000, [{ p: ["CELF3"], s: "UGUGUKK", t: "RNAcompete" }]);
  assert.deepEqual(found.map(item => [item.start, item.strand]), [[1003, "+"]]);
  const back = scanMotifs("AAACCACACAAAA", 0, [{ p: ["CELF3"], s: "UGUGUKK", t: "RNAcompete" }]);
  assert.deepEqual(back.map(item => [item.start, item.end, item.strand]), [[3, 10, "-"]]);
  const wild = scanMotifs("GGACTGGAGTCC", 0, [{ p: ["X"], s: "GNACU", t: "RNAcompete" }]);
  assert.deepEqual(wild.map(item => [item.start, item.strand]), [[0, "+"], [7, "-"]]);
  assert.equal(scanMotifs("AAAAAAAAAAAA", 0, [{ p: ["X"], s: "GGGG", t: "RNAcompete" }]).length, 0);
});
test("lean hits carry a motif number instead of their own text", () => {
  const lean = scanMotifs("AAATGTGTGGAAA", 0, [{ p: ["CELF3"], s: "UGUGUKK", t: "RNAcompete" }], true);
  assert.deepEqual(lean.map(hit => [hit.k, hit.about, hit.name]), [[0, undefined, "CELF3"]]);
});
test("the shipped motif set is human and usable", () => {
  assert(motifs.length > 150, String(motifs.length));
  assert(motifs.every(motif => /^[ACGUNRYSWKMBDHV]{4,20}$/.test(motif.s) && motif.p.length && motif.t));
  assert(motifs.some(motif => motif.p.includes("ELAVL1")));
  const hits = scanMotifs("GTTTTTTTTTGTTTTTTTTG".repeat(3), 0, motifs);
  assert(hits.length > 0 && hits.every(hit => hit.end > hit.start));
});

test("motif files the person brings are read", () => {
  const meme = `MEME version 4\n\nMOTIF M01 ELAVL1\nletter-probability matrix: alength= 4 w= 5 nsites= 20 E= 0\n 0.05 0.05 0.05 0.85\n 0.05 0.05 0.05 0.85\n 0.40 0.05 0.05 0.50\n 0.05 0.05 0.05 0.85\n 0.05 0.05 0.05 0.85\n\nMOTIF M02 PUM1\nletter-probability matrix: alength= 4 w= 4\n 0.0 0.0 0.0 1.0\n 0.0 0.0 1.0 0.0\n 0.0 0.0 0.0 1.0\n 1.0 0.0 0.0 0.0\n`;
  const motifs = memeMotifs(meme);
  assert.deepEqual(motifs.map(motif => [motif.p[0], motif.s]), [["ELAVL1", "UUWUU"], ["PUM1", "UGUA"]]);
  assert.deepEqual(memeMotifs("HNRNPA1\tUAGGGA\nnonsense line\nCUGCUG\n").map(motif => [motif.p[0], motif.s]), [["HNRNPA1", "UAGGGA"], ["CUGCUG", "CUGCUG"]]);
  const table = ">M001_0.6\tA1CF\nPos\tA\tC\tG\tU\n1\t0.9\t0.0\t0.1\t0.0\n2\t0.0\t0.0\t0.0\t1.0\n3\t1.0\t0.0\t0.0\t0.0\n4\t0.0\t0.5\t0.0\t0.5\n";
  assert.deepEqual(memeMotifs(table).map(motif => [motif.p[0], motif.s]), [["A1CF", "AUAY"]]);
  assert.equal(memeMotifs("nothing here at all").length, 0);
});
