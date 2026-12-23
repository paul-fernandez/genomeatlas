#!/usr/bin/env python3
"""Stream NCBI T2T-CHM13v2.0 into compact, indexed browser data.

Python 3.9+ and NumPy are needed for one-time preprocessing. The browser
assets need no dependencies. All coordinates use 0-based, half-open intervals.
"""
from __future__ import annotations

import argparse
import gzip
import json
import re
import shutil
import struct
import tempfile
import zipfile
from contextlib import ExitStack
from pathlib import Path

ASSEMBLY = "GCF_009914755.1"
PREFIX = f"ncbi_dataset/data/{ASSEMBLY}/"
FASTA = f"{PREFIX}{ASSEMBLY}_T2T-CHM13v2.0_genomic.fna"
FEATURE_CODES = {"gene": "g", "transcript": "t", "exon": "e", "CDS": "c", "start_codon": "s", "stop_codon": "z"}
ATTR_RE = re.compile(r'([A-Za-z_][A-Za-z0-9_]*) "((?:[^"\\]|\\.)*)"')


def load_report(zf: zipfile.ZipFile) -> tuple[list[dict], dict[str, str], str]:
    rows = [json.loads(s) for s in zf.read(PREFIX + "sequence_report.jsonl").decode().splitlines() if s]
    chroms = sorted((x for x in rows if x.get("role") == "assembled-molecule"), key=lambda x: x["sortOrder"])
    accession_to_name = {x["refseqAccession"]: x["sequenceName"] for x in chroms}
    with zf.open(PREFIX + "genomic.gtf") as f:
        header = b"".join(f.readline() for _ in range(20)).decode("utf-8", "replace")
    return chroms, accession_to_name, header


def attrs(text: str) -> dict[str, str]:
    return dict(ATTR_RE.findall(text))


def write_features(zf: zipfile.ZipFile, out: Path, accession_to_name: dict[str, str], tile_size: int) -> dict[str, int]:
    folder = out / "features"
    folder.mkdir(parents=True, exist_ok=True)
    tile_folder = out / "feature-tiles"
    tile_folder.mkdir(parents=True, exist_ok=True)
    counts = {k: 0 for k in FEATURE_CODES}
    with ExitStack() as stack:
        writers, first, tile_writers, tile_first = {}, {}, {}, {}
        for name in accession_to_name.values():
            writers[name] = stack.enter_context(gzip.open(folder / f"chr{name}.json.gz", "wt", encoding="utf-8", compresslevel=1))
            writers[name].write("[")
            first[name] = True
        with zf.open(PREFIX + "genomic.gtf") as source:
            for raw in source:
                if raw.startswith(b"#"):
                    continue
                cols = raw.decode("utf-8").rstrip("\n").split("\t", 8)
                if len(cols) != 9 or cols[2] not in FEATURE_CODES or cols[0] not in accession_to_name:
                    continue
                kind, a = cols[2], attrs(cols[8])
                gene_id, tx_id = a.get("gene_id", ""), a.get("transcript_id", "")
                if kind == "gene":
                    name, biotype, extra = a.get("gene", gene_id), a.get("gene_biotype", "unknown"), ""
                elif kind == "transcript":
                    name = a.get("transcript_name", a.get("gene", gene_id))
                    biotype, extra = a.get("transcript_biotype", a.get("transcript_type", "unknown")), ""
                elif kind == "exon":
                    name = a.get("transcript_name", a.get("gene", gene_id))
                    biotype = a.get("transcript_biotype", a.get("gene_biotype", "unknown"))
                    extra = a.get("exon_number", "")
                elif kind == "CDS":
                    name = a.get("transcript_name", a.get("gene", gene_id))
                    biotype = a.get("transcript_biotype", a.get("gene_biotype", "unknown"))
                    extra = cols[7] if cols[7] != "." else ""
                else:
                    name = a.get("transcript_name", a.get("gene", gene_id))
                    biotype = a.get("transcript_biotype", a.get("gene_biotype", "unknown"))
                    extra = a.get("exon_number", "")
                chrom = accession_to_name[cols[0]]
                # [kind,start0,end,geneId,transcriptId,name,biotype,strand,extra]
                record = [FEATURE_CODES[kind], int(cols[3]) - 1, int(cols[4]), gene_id, tx_id, name, biotype, cols[6], extra]
                if not first[chrom]:
                    writers[chrom].write(",")
                writers[chrom].write(json.dumps(record, ensure_ascii=False, separators=(",", ":")))
                first[chrom] = False
                for tile in range(record[1] // tile_size, (record[2] - 1) // tile_size + 1):
                    key = (chrom, tile)
                    if key not in tile_writers:
                        tile_path = tile_folder / f"chr{chrom}" / f"tile{tile:04d}.json.gz"
                        tile_path.parent.mkdir(parents=True, exist_ok=True)
                        tile_writers[key] = stack.enter_context(gzip.open(tile_path, "wt", encoding="utf-8", compresslevel=1))
                        tile_writers[key].write("[")
                        tile_first[key] = True
                    if not tile_first[key]:
                        tile_writers[key].write(",")
                    tile_writers[key].write(json.dumps(record, ensure_ascii=False, separators=(",", ":")))
                    tile_first[key] = False
                counts[kind] += 1
        for writer in writers.values():
            writer.write("]")
        for key, writer in tile_writers.items():
            writer.write("]")
    return counts


def write_sequence_assets(zf: zipfile.ZipFile, out: Path, chroms: list[dict], accession_to_name: dict[str, str], bin_size: int) -> tuple[int, int]:
    """Create 100 kb GC bins and a range-addressable UCSC 2bit in one FASTA pass."""
    try:
        import numpy as np
    except ImportError as exc:
        raise SystemExit("Create the 2bit asset with NumPy available (python -m pip install numpy).") from exc
    lengths = {row["sequenceName"]: row["length"] for row in chroms}
    packed_by_chrom: dict[str, tuple[Path, list[list[int]]]] = {}
    gc_rows: list[list[int | str]] = []
    lookup = np.zeros(256, dtype=np.uint8)
    for base, code in ((ord("T"), 0), (ord("C"), 1), (ord("A"), 2), (ord("G"), 3)):
        lookup[base] = code
    with tempfile.TemporaryDirectory(prefix="t2t-pack-", dir=out) as temp_dir:
        temp = Path(temp_dir)
        current: str | None = None
        sequence = bytearray()

        def finish() -> None:
            nonlocal sequence
            if current is None:
                return
            expected = lengths[current]
            if len(sequence) != expected:
                raise ValueError(f"{current}: expected {expected:,} bases, read {len(sequence):,}")
            for start in range(0, len(sequence), bin_size):
                chunk = sequence[start:start + bin_size]
                valid = sum(chunk.count(base) for base in b"ACGT")
                gc = chunk.count(b"G") + chunk.count(b"C")
                gc_rows.append([current, start, start + len(chunk), gc, valid])
            n_blocks = [[m.start(), m.end() - m.start()] for m in re.finditer(b"[^ACGT]+", sequence)]
            dna = np.frombuffer(sequence, dtype=np.uint8)
            codes = lookup[dna]
            full = len(codes) // 4 * 4
            packed = ((codes[0:full:4] << 6) | (codes[1:full:4] << 4) | (codes[2:full:4] << 2) | codes[3:full:4]).astype(np.uint8)
            path = temp / f"chr{current}.packed"
            with path.open("wb") as handle:
                handle.write(packed.tobytes())
                if full < len(codes):
                    last = 0
                    for i in range(full, len(codes)):
                        last |= int(codes[i]) << (6 - 2 * (i - full))
                    handle.write(bytes((last,)))
            packed_by_chrom[current] = (path, n_blocks)
            sequence = bytearray()

        with zf.open(FASTA) as source:
            for raw in source:
                if raw.startswith(b">"):
                    finish()
                    accession = raw[1:].split(None, 1)[0].decode("ascii")
                    current = accession_to_name.get(accession)
                    sequence = bytearray()
                elif current is not None:
                    sequence.extend(raw.strip().upper())
        finish()

        twobit_dir = out / "sequence"
        twobit_dir.mkdir(parents=True, exist_ok=True)
        twobit_path = twobit_dir / "GCF_009914755.1.2bit"
        ordered = [row["sequenceName"] for row in chroms]
        index_end = 16 + sum(1 + len(("chr" + name).encode("ascii")) + 4 for name in ordered)
        record_offsets, cursor = {}, index_end
        for name in ordered:
            n_count = len(packed_by_chrom[name][1])
            record_offsets[name] = cursor
            cursor += 16 + 8 * n_count + (lengths[name] + 3) // 4
        range_index = {"assembly": ASSEMBLY, "coordinateSystem": "0-based, half-open", "format": "UCSC 2bit; base codes T=00,C=01,A=10,G=11", "file": twobit_path.name, "chromosomes": {}}
        with twobit_path.open("wb") as dest:
            dest.write(struct.pack(">IIII", 0x1A412743, 0, len(ordered), 0))
            for name in ordered:
                encoded_name = ("chr" + name).encode("ascii")
                dest.write(bytes((len(encoded_name),)))
                dest.write(encoded_name)
                dest.write(struct.pack(">I", record_offsets[name]))
            for name in ordered:
                packed_path, n_blocks = packed_by_chrom[name]
                dest.write(struct.pack(">II", lengths[name], len(n_blocks)))
                if n_blocks:
                    dest.write(struct.pack(f">{len(n_blocks)}I", *(start for start, _ in n_blocks)))
                    dest.write(struct.pack(f">{len(n_blocks)}I", *(size for _, size in n_blocks)))
                dest.write(struct.pack(">II", 0, 0))
                dna_offset = dest.tell()
                with packed_path.open("rb") as source:
                    shutil.copyfileobj(source, dest, 1024 * 1024)
                range_index["chromosomes"][name] = {"length": lengths[name], "recordOffset": record_offsets[name], "dnaOffset": dna_offset, "nBlocks": n_blocks}
        (twobit_dir / "index.json").write_text(json.dumps(range_index, separators=(",", ":")) + "\n")

    gc_path = out / f"gc-{bin_size // 1000}kb.json.gz"
    with gzip.open(gc_path, "wt", encoding="utf-8", compresslevel=6) as handle:
        json.dump(gc_rows, handle, separators=(",", ":"))
    return len(gc_rows), twobit_path.stat().st_size


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, default=Path("/home/fernandezp/Downloads/ncbi_dataset.zip"))
    parser.add_argument("--out", type=Path, default=Path("data/t2t-chm13v2"))
    parser.add_argument("--bin-size", type=int, default=100_000)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(args.archive) as zf:
        chroms, accessions, header = load_report(zf)
        annotation = next((line.split(" ", 1)[1] for line in header.splitlines() if line.startswith("#!annotation-source ")), "NCBI RefSeq")
        tile_size = 5_000_000
        feature_counts = write_features(zf, args.out, accessions, tile_size)
        bin_count, twobit_size = write_sequence_assets(zf, args.out, chroms, accessions, args.bin_size)
    manifest = {
        "assembly": ASSEMBLY, "assemblyName": "T2T-CHM13v2.0", "annotation": annotation,
        "source": "NCBI RefSeq genome package", "coordinateSystem": "0-based, half-open",
        "gcBins": {"file": f"gc-{args.bin_size // 1000}kb.json.gz", "binSizeBp": args.bin_size,
                   "record": "[chromosome,start,end,gcBases,canonicalBases]",
                   "units": "counts; percentGC=gcBases/canonicalBases*100; canonicalBases=0 means missing"},
        "sequence": {"file": "sequence/GCF_009914755.1.2bit", "index": "sequence/index.json",
                     "format": "UCSC 2bit", "retrieval": "range request packed DNA bytes and restore N blocks from index"},
        "features": {"directory": "features", "files": "chr{sequenceName}.json.gz",
                     "tiles": {"directory": "feature-tiles/chr{sequenceName}/", "file": "tile{tileIndex:04d}.json.gz", "tileSizeBp": tile_size},
                     "record": "[kind,start,end,geneId,transcriptId,name,biotype,strand,extra]",
                     "kindCodes": {v: k for k, v in FEATURE_CODES.items()}, "counts": feature_counts},
        "chromosomes": [{"name": x["sequenceName"], "refseq": x["refseqAccession"], "length": x["length"]} for x in chroms],
    }
    (args.out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"Features: {feature_counts}; GC bins: {bin_count}; 2bit: {twobit_size:,} bytes; output: {args.out}")


if __name__ == "__main__":
    main()
