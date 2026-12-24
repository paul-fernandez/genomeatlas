#!/usr/bin/env python3
"""Build compact, deterministic transcript summaries from the local NCBI RefSeq tiles."""
import gzip
import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "data/t2t-chm13v2"
OUT_DIR = ROOT / "transcript-index"


def main():
    OUT_DIR.mkdir(exist_ok=True)
    total = 0
    for path in sorted((ROOT / "features").glob("chr*.json.gz")):
        index = {}
        with gzip.open(path, "rt") as handle:
            features = json.load(handle)
        transcripts = {}
        for feature in features:
            kind, start, end, gene_id, transcript_id = feature[:5]
            if kind not in {"t", "e", "c", "s", "z"} or not transcript_id:
                continue
            key = (gene_id, transcript_id)
            item = transcripts.setdefault(key, {"id": transcript_id, "start": start, "end": end,
                "strand": feature[7] if len(feature) > 7 else "+", "biotype": feature[6] or "",
                "cds": 0, "exons": 0, "startCodon": False, "stopCodon": False,
                "official": ""})
            if kind == "t":
                item["start"], item["end"] = start, end
                item["biotype"] = feature[6] or ""
                tag = str(feature[8] or "") if len(feature) > 8 else ""
                if "mane select" in tag.lower(): item["official"] = "MANE Select"
                elif "refseq select" in tag.lower(): item["official"] = "RefSeq Select"
                elif "representative" in tag.lower(): item["official"] = "Representative"
            elif kind == "e": item["exons"] += 1
            elif kind == "c": item["cds"] += end - start
            elif kind == "s": item["startCodon"] = True
            elif kind == "z": item["stopCodon"] = True

        by_gene = defaultdict(list)
        for (gene_id, _), transcript in transcripts.items():
            coding = transcript["cds"] > 0
            curated = transcript["id"].startswith(("NM_", "NR_"))
            predicted = transcript["id"].startswith(("XM_", "XR_"))
            complete_cds = coding and transcript["startCodon"] and transcript["stopCodon"]
            official_rank = {"MANE Select": 0, "RefSeq Select": 1, "Representative": 2}.get(transcript["official"], 3)
            if coding:
                category = 0 if curated and complete_cds else 1 if curated else 2 if complete_cds else 3 if predicted else 4
            else:
                category = 5 if curated else 6 if predicted else 7
            transcript["rank"] = [official_rank, category, -int(complete_cds), -transcript["cds"],
                -transcript["exons"], -(transcript["end"] - transcript["start"]), transcript["id"]]
            transcript["defaultReason"] = transcript["official"] or (
                "Curated complete coding transcript" if coding and curated and complete_cds else
                "Curated coding transcript" if coding and curated else
                "Complete coding transcript" if coding and complete_cds else
                "Curated annotated noncoding transcript" if not coding and curated else
                "Deterministic annotation-based default")
            by_gene[gene_id].append(transcript)

        for gene_id, rows in by_gene.items():
            rows.sort(key=lambda row: row["rank"])
            for rank, row in enumerate(rows):
                row["lane"] = rank
                del row["rank"]
            chromosome = path.name.removesuffix(".json.gz")[3:]
            index[f"{chromosome}:{gene_id}"] = {"default": rows[0]["id"], "transcripts": rows}
        output = OUT_DIR / path.name
        with gzip.open(output, "wt", compresslevel=9) as handle:
            json.dump(index, handle, separators=(",", ":"), sort_keys=True)
        total += len(index)
        print(f"{output.name}: {len(index):,} genes · {output.stat().st_size:,} bytes")
    print(f"Wrote {total:,} transcript catalogs to {OUT_DIR}")


if __name__ == "__main__":
    main()
