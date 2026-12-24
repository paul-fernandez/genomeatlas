#!/usr/bin/env python3
"""Check compact T2T coordinates and strand-aware CDS retrieval against NCBI files."""

from __future__ import annotations

import argparse
import gzip
import json
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_ZIP = Path.home() / "Downloads/ncbi_dataset.zip"
BASE = "ncbi_dataset/data/GCF_009914755.1/"
ATTR = re.compile(r'([A-Za-z0-9_]+) "([^"]*)"')
COMP = str.maketrans("ACGTNacgtn", "TGCANtgcan")
CODONS = dict(zip((a + b + c for a in "TCAG" for b in "TCAG" for c in "TCAG"),
                  "FFLLSSSSYY**CC*W" "LLLLPPPPHHQQRRRR" "IIIMTTTTNNKKSSRR" "VVVVAAAADDEEGGGG"))


def attrs(text: str) -> dict[str, str]:
    return dict(ATTR.findall(text))


def revcomp(seq: str) -> str:
    return seq.translate(COMP)[::-1]


def translate(seq: str) -> str:
    return "".join(CODONS.get(seq[i:i + 3], "X") for i in range(0, len(seq) - 2, 3))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--archive", type=Path, default=DEFAULT_ZIP)
    ap.add_argument("--genes", type=Path, default=ROOT / "t2t-genes.json")
    ap.add_argument("--sequence-index", type=Path, default=ROOT / "data/t2t-chm13v2/sequence/index.json")
    args = ap.parse_args()
    data = json.loads(args.genes.read_text())
    assert data["assembly"] == "GCF_009914755.1"
    assert data["annotation"] == "NCBI RefSeq RS_2026_11"
    assert data["coordinateSystem"] == "0-based half-open"
    compact = {g[5]: g for g in data["genes"]}
    assert len(compact) == len(data["genes"])
    picks = {}
    for name, strand in (("SAMD11", "+"), ("OR4F16", "-")):
        gene = next(g for g in data["genes"] if g[4] == name)
        assert gene[0] == "1" and gene[3] == strand
        picks[gene[5]] = {"gene": gene, "cds": {}}

    with zipfile.ZipFile(args.archive) as zf:
        report = [json.loads(x) for x in zf.read(BASE + "sequence_report.jsonl").decode().splitlines()]
        seqs = {x["sequenceName"]: x for x in report if x.get("assignedMoleculeLocationType") == "Chromosome"}
        assert len(seqs) == 24 == len(data["chromosomes"])
        for c in data["chromosomes"]:
            assert seqs[c["name"]]["length"] == c["length"]
        ref_to_name = {x["refseqAccession"]: x["sequenceName"] for x in seqs.values()}

        max_end = max(x["gene"][2] for x in picks.values())
        seen_gene_rows = set()
        saw_build = saw_annotation_date = False
        for raw in zf.open(BASE + "genomic.gtf"):
            if raw.startswith(b"#"):
                saw_build |= b"#!genome-build-accession NCBI_Assembly:GCF_009914755.1" in raw
                saw_annotation_date |= b"#!annotation-date 11/07/2026" in raw
                continue
            fields = raw.decode().rstrip("\n").split("\t", 8)
            if len(fields) != 9 or fields[0] != "NC_060925.1":
                if seen_gene_rows == set(picks):
                    break
                continue
            if int(fields[3]) - 1 > max_end and seen_gene_rows == set(picks):
                break
            feature, start, end, strand = fields[2], int(fields[3]) - 1, int(fields[4]), fields[6]
            a = attrs(fields[8])
            gid, tid = a.get("gene_id"), a.get("transcript_id")
            if gid not in picks:
                continue
            if feature == "gene":
                g = picks[gid]["gene"]
                assert (g[0], g[1], g[2], g[3]) == (ref_to_name[fields[0]], start, end, strand), g
                seen_gene_rows.add(gid)
            elif feature in {"CDS", "stop_codon"} and tid and a.get("protein_id"):
                cds = picks[gid]["cds"].setdefault(a["protein_id"], {"strand": strand, "blocks": []})
                assert cds["strand"] == strand
                cds["blocks"].append((start, end))
        assert seen_gene_rows == set(picks), "Could not locate both sample gene rows in GTF"
        assert saw_build and saw_annotation_date, "GTF header does not match RefSeq release metadata"
        protein_ids = {pid for p in picks.values() for pid in p["cds"]}
        assert protein_ids, "No CDS features found for sample genes"

        end = max(p["gene"][2] for p in picks.values())
        genomic = []
        in_chr1 = False
        for raw in zf.open(BASE + "GCF_009914755.1_T2T-CHM13v2.0_genomic.fna"):
            if raw.startswith(b">"):
                if in_chr1:
                    break
                in_chr1 = b"NC_060925.1" in raw
            elif in_chr1:
                genomic.extend(raw.decode().strip().upper())
                if len(genomic) >= end:
                    break
        reference = "".join(genomic)
        assert len(reference) >= end
        gc_path = ROOT / "data/t2t-chm13v2/gc-100kb.json.gz"
        with gzip.open(gc_path, "rt", encoding="utf-8") as handle:
            gc_rows = json.load(handle)
        gc_bin = next(row for row in gc_rows if row[0] == "1" and row[1] == 0 and row[2] == 100_000)
        sample = reference[:100_000]
        independent_gc = sample.count("G") + sample.count("C")
        independent_canonical = sum(sample.count(base) for base in "ACGT")
        assert gc_bin[3:] == [independent_gc, independent_canonical], (gc_bin, independent_gc, independent_canonical)

        index = json.loads(args.sequence_index.read_text())
        twobit = args.sequence_index.parent / index["file"]
        decode = "TCAG"
        for gid, picked in picks.items():
            gene = picked["gene"]
            chrom = index["chromosomes"][gene[0]]
            start, stop = gene[1], gene[2]
            first_byte = start // 4
            last_byte = (stop + 3) // 4
            with twobit.open("rb") as handle:
                handle.seek(chrom["dnaOffset"] + first_byte)
                packed = handle.read(last_byte - first_byte)
            seq = [decode[(packed[(pos // 4) - first_byte] >> (6 - 2 * (pos & 3))) & 3] for pos in range(start, stop)]
            for n_start, n_len in chrom["nBlocks"]:
                lo, hi = max(start, n_start), min(stop, n_start + n_len)
                if lo < hi:
                    seq[lo - start:hi - start] = ["N"] * (hi - lo)
            assert "".join(seq) == reference[start:stop], f"2bit interval mismatch for {gene[4]}"

        reference_cds = {}
        reference_proteins = {}
        current_id = None
        chunks: list[str] = []

        def save_record() -> None:
            if current_id in protein_ids:
                reference_cds[current_id] = "".join(chunks)

        for raw in zf.open(BASE + "cds_from_genomic.fna"):
            if raw.startswith(b">"):
                save_record()
                header = raw.decode()
                m = re.search(r"\[protein_id=([^\]]+)\]", header)
                current_id = m.group(1) if m else None
                chunks = []
                if protein_ids <= reference_cds.keys():
                    break
            elif current_id in protein_ids:
                chunks.append(raw.decode().strip().upper())
        save_record()

        current_id = None
        chunks = []
        for raw in zf.open(BASE + "protein.faa"):
            if raw.startswith(b">"):
                if current_id in protein_ids:
                    reference_proteins[current_id] = "".join(chunks)
                header = raw.decode()
                m = re.match(r">([^ ]+)", header)
                current_id = m.group(1) if m else None
                chunks = []
                if protein_ids <= reference_proteins.keys():
                    break
            elif current_id in protein_ids:
                chunks.append(raw.decode().strip().upper())
        if current_id in protein_ids:
            reference_proteins[current_id] = "".join(chunks)

        verified = []
        for symbol, expected_strand in (("SAMD11", "+"), ("OR4F16", "-")):
            gid, item = next((gid, v) for gid, v in picks.items() if v["gene"][4] == symbol)
            matches = []
            translation_checks = []
            for protein_id, model in item["cds"].items():
                if protein_id not in reference_cds:
                    continue
                blocks = sorted(model["blocks"], reverse=model["strand"] == "-")
                extracted = "".join(
                    revcomp(reference[start:stop]) if model["strand"] == "-" else reference[start:stop]
                    for start, stop in blocks
                )
                translated = translate(extracted).rstrip("*")
                expected_protein = reference_proteins.get(protein_id, "").rstrip("*")
                mismatch = next((i for i, (a, b) in enumerate(zip(translated, expected_protein)) if a != b), None)
                codon = extracted[(mismatch or 0) * 3:(mismatch or 0) * 3 + 3]
                translation_checks.append((protein_id, len(translated), len(expected_protein), translated[:12], expected_protein[:12], mismatch, codon, translated[max(0, (mismatch or 0)-4):(mismatch or 0)+5], expected_protein[max(0, (mismatch or 0)-4):(mismatch or 0)+5]))
                if extracted == reference_cds[protein_id]:
                    matches.append((protein_id, len(blocks), len(extracted), translated == expected_protein, mismatch))
            assert matches, (f"No exact strand-aware genomic CDS match for {symbol} ({expected_strand}); "
                             f"annotation proteins={list(item['cds'])}, FASTA proteins={list(reference_cds)}, "
                             f"lengths={[(pid,sum(b-a for a,b in m['blocks']),len(reference_cds.get(pid,''))) for pid,m in item['cds'].items()]}, "
                             f"translations={translation_checks}")
            protein, blocks, bases, translation_match, mismatch = matches[0]
            verified.append((symbol, protein, blocks, bases, expected_strand, len(reference_proteins[protein]), translation_match, mismatch))

    print(f"PASS: compact data has {len(compact):,} genes; all {len(seqs)} chromosome lengths match {data['assembly']}")
    print(f"PASS: GTF header matches {data['annotation']}; sampled GTF gene intervals convert to 0-based half-open")
    for name, protein, blocks, bases, strand, amino_acids, translation_match, mismatch in verified:
        status = "match" if translation_match else f"differs at amino acid {mismatch + 1}"
        print(f"PASS: {name} ({strand} strand) {protein}: {blocks} CDS blocks and {bases:,} bases match NCBI CDS FASTA; translation {status} vs NCBI protein ({amino_acids:,} aa)")
    print("PASS: range-indexed UCSC 2bit intervals exactly match the NCBI FNA for both sample genes")
    print("PASS: chr1 0–100 kb GC and canonical-base counts match an independent NCBI FNA calculation")


if __name__ == "__main__":
    try:
        main()
    except (AssertionError, KeyError, StopIteration, zipfile.BadZipFile) as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        raise SystemExit(1)
