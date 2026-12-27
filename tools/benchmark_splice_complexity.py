#!/usr/bin/env python3
"""Rank splice-graph complexity from every local T2T RefSeq feature file."""
from __future__ import annotations
import gzip
import heapq
import json
import math
import statistics
import time
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/t2t-chm13v2"
OUT = ROOT / "artifacts/splice-complexity-benchmark.json"
CANDIDATES = ["TTN", "DMD", "NEB", "SYNE1", "MBNL1", "PARP8"]
MAX_LANE_SPACING_PX = 14.8


def stream_array(path: Path):
    """Decode a top-level JSON array incrementally to avoid loading chromosome files twice."""
    decoder = json.JSONDecoder()
    with gzip.open(path, "rt", encoding="utf-8") as handle:
        buffer = ""
        eof = False
        started = False
        while True:
            if not eof:
                chunk = handle.read(1024 * 1024)
                if chunk:
                    buffer += chunk
                else:
                    eof = True
            index = 0
            while index < len(buffer) and buffer[index].isspace():
                index += 1
            if not started:
                if index >= len(buffer):
                    if eof:
                        return
                    buffer = ""
                    continue
                if buffer[index] != "[":
                    raise ValueError(f"Expected JSON array in {path}")
                started = True
                index += 1
            while True:
                while index < len(buffer) and (buffer[index].isspace() or buffer[index] == ","):
                    index += 1
                if index >= len(buffer):
                    break
                if buffer[index] == "]":
                    return
                try:
                    item, end = decoder.raw_decode(buffer, index)
                except json.JSONDecodeError:
                    break
                yield item
                index = end
            buffer = buffer[index:]
            if eof and not buffer.strip():
                return


def lane_count(intervals):
    active = []
    count = 0
    for start, end in sorted(intervals):
        while active and active[0] <= start:
            heapq.heappop(active)
        heapq.heappush(active, end)
        count = max(count, len(active))
    return count


def overlap_peak(intervals):
    events = []
    for start, end in intervals:
        events.append((start, 1))
        events.append((end, -1))
    active = peak = 0
    for _, delta in sorted(events, key=lambda event: (event[0], event[1])):
        active += delta
        peak = max(peak, active)
    return peak


def analyze_gene(gene_id, symbol, chromosome, transcripts):
    started = time.perf_counter()
    unique_exons = set()
    architectures = set()
    junctions = set()
    skips = set()
    max_exons = 0
    for transcript_id, tx in transcripts.items():
        exons = sorted(set(tx["exons"]))
        if tx["strand"] == "-":
            ordered = list(reversed(exons))
        else:
            ordered = exons
        architectures.add((tx["strand"], tuple(exons)))
        unique_exons.update(exons)
        max_exons = max(max_exons, len(exons))
        for prior, nxt in zip(ordered, ordered[1:]):
            start, end = min(prior[1], nxt[1]), max(prior[0], nxt[0])
            if end <= start:
                continue
            junctions.add((start, end))
    all_exons = sorted(unique_exons)
    skips.clear()
    for tx in transcripts.values():
        exons = sorted(set(tx["exons"]))
        ordered = list(reversed(exons)) if tx["strand"] == "-" else exons
        for prior, nxt in zip(ordered, ordered[1:]):
            start, end = min(prior[1], nxt[1]), max(prior[0], nxt[0])
            skipped = [exon for exon in all_exons if exon[0] >= start and exon[1] <= end]
            if skipped:
                skips.add((start, end))
    skip_intervals = sorted(skips)
    result = {
        "geneId": gene_id, "symbol": symbol or gene_id, "chromosome": chromosome,
        "transcriptCount": len(transcripts), "architectureCount": len(architectures),
        "uniqueExonIntervals": len(unique_exons), "uniqueSpliceJunctions": len(junctions),
        "alternativeSkippingJunctions": len(skips),
        "maxOverlappingSkippingJunctions": overlap_peak(skip_intervals),
        "minimumSkippingJunctionLanes": lane_count(skip_intervals),
        "maximumExonsInTranscript": max_exons,
    }
    result["analysisMs"] = (time.perf_counter() - started) * 1000
    return result


def main():
    manifest = json.loads((DATA / "manifest.json").read_text())
    all_metrics = []
    feature_counts = Counter()
    for path in sorted((DATA / "features").glob("chr*.json.gz")):
        chromosome = path.name.removeprefix("chr").removesuffix(".json.gz")
        genes = {}
        symbols = {}
        for feature in stream_array(path):
            if not isinstance(feature, list) or len(feature) < 8:
                continue
            kind, start, end, gene_id, transcript_id, name, _biotype, strand = feature[:8]
            if kind == "g":
                feature_counts["gene"] += 1
                symbols[gene_id] = name or gene_id
            elif kind == "t" and transcript_id:
                feature_counts["transcript"] += 1
                genes.setdefault(gene_id, {}).setdefault(transcript_id, {"strand": strand or "+", "exons": []})["strand"] = strand or "+"
            elif kind == "e" and transcript_id:
                feature_counts["exon"] += 1
                genes.setdefault(gene_id, {}).setdefault(transcript_id, {"strand": strand or "+", "exons": []})["exons"].append((int(start), int(end)))
            elif kind == "c":
                feature_counts["CDS"] += 1
            elif kind == "s":
                feature_counts["start_codon"] += 1
            elif kind == "z":
                feature_counts["stop_codon"] += 1
        for gene_id, transcripts in genes.items():
            all_metrics.append(analyze_gene(gene_id, symbols.get(gene_id, gene_id), chromosome, transcripts))
        print(f"Analyzed chr{chromosome}: {len(genes):,} genes", flush=True)

    metric_keys = [
        "transcriptCount", "architectureCount", "uniqueExonIntervals", "uniqueSpliceJunctions",
        "alternativeSkippingJunctions", "maxOverlappingSkippingJunctions",
        "minimumSkippingJunctionLanes", "maximumExonsInTranscript",
    ]
    if dict(feature_counts) != manifest["features"]["counts"]:
        raise RuntimeError(f"local feature totals differ from manifest: observed={dict(feature_counts)} manifest={manifest['features']['counts']}")
    for row in all_metrics:
        if row["minimumSkippingJunctionLanes"] != row["maxOverlappingSkippingJunctions"]:
            raise RuntimeError(f"interval partition is not optimal for {row['symbol']} ({row['geneId']}): {row}")
    rankings = {key: sorted(all_metrics, key=lambda row: (-row[key], row["symbol"], row["geneId"]))[:20] for key in metric_keys}
    pitch_benchmarks = []
    pitch_symbols = {"LPAR1", "MBNL1"} | {row["symbol"] for row in rankings["minimumSkippingJunctionLanes"][:5]}
    for row in sorted((item for item in all_metrics if item["symbol"] in pitch_symbols), key=lambda item: item["symbol"]):
        lanes = row["minimumSkippingJunctionLanes"]
        for depth in (100, 150, 250, 380, 600):
            prior_pitch = 16 if depth > 190 else 14 if depth > 90 else 12
            prior_visible = min(lanes, max(0, int(max(0, depth - 26) // prior_pitch)))
            current_pitch = max(.2, min(MAX_LANE_SPACING_PX, max(0, depth - 5) / (max(1, lanes) + .5)))
            current_extent = 5 + (lanes + .5) * current_pitch
            reserve_lanes = math.ceil(lanes * 1.3)
            reserve_depth = 5 + (reserve_lanes + .5) * current_pitch
            pitch_benchmarks.append({"symbol": row["symbol"], "lanes": lanes, "availableDepthPx": depth, "previousPitchPx": prior_pitch, "previousSimultaneouslyVisibleLanes": prior_visible, "previousLanesOutsideViewport": max(0, lanes - prior_visible), "maxLaneSpacingPx": MAX_LANE_SPACING_PX, "effectivePitchPx": round(current_pitch, 2), "graphExtentPx": round(current_extent, 1), "designLanesWith30PercentHeadroom": reserve_lanes, "depthWith30PercentHeadroomPx": round(reserve_depth, 1), "30PercentHeadroomFits": reserve_depth <= depth + .1, "allIndividualLanesFit": current_extent <= depth + .1, "individualTrapezoids": row["alternativeSkippingJunctions"], "pathSegments": row["alternativeSkippingJunctions"] * 3})
    candidates = []
    wanted = set(CANDIDATES)
    for row in all_metrics:
        if row["symbol"] in wanted:
            candidates.append(row)
    payload = {
        "assembly": manifest["assemblyName"], "assemblyAccession": manifest["assembly"],
        "annotation": manifest["annotation"], "source": manifest["source"],
        "coordinateSystem": manifest["coordinateSystem"], "catalog": "complete local genome feature files, with transcript structures assembled from all annotated transcript and exon records",
        "featureCountsObserved": dict(feature_counts), "manifestFeatureCounts": manifest["features"]["counts"],
        "analysisTimingMs": {"median": statistics.median(row["analysisMs"] for row in all_metrics), "p95": sorted(row["analysisMs"] for row in all_metrics)[int(len(all_metrics) * .95)], "max": max(row["analysisMs"] for row in all_metrics), "note": "Python preprocessing calculation, not browser interaction frame time"},
        "transcriptCompleteness": "Complete with respect to the local RefSeq feature package and all chromosome feature files; not a claim that RefSeq captures every biological transcript.",
        "rankingDefinitions": {
            "architectureCount": "unique strand-aware ordered exon interval sequences per gene",
            "uniqueSpliceJunctions": "unique adjacent exon boundary pairs across annotated transcripts",
            "alternativeSkippingJunctions": "unique transcript splice junctions spanning one or more distinct exon intervals annotated in any transcript of that gene",
            "minimumSkippingJunctionLanes": "optimal interval partition count for alternative skipping junction genomic spans; ordinary adjacent-exon junctions are not lanes",
        },
        "top20ByMetric": rankings,
        "spacingSimulation": {"method": f"Pure geometry comparison using a {MAX_LANE_SPACING_PX}px lane-spacing ceiling. When measured viewport depth cannot fit all lanes at that ceiling, pitch is reduced only enough to keep every lane on screen. A separate 30% lane-count reserve is reported; it fits the complete-reference maximum in a 600 px annotation region. This is not browser-observed layout timing.", "maxLaneSpacingPx": MAX_LANE_SPACING_PX, "maxGenomeLaneCount": max(row["minimumSkippingJunctionLanes"] for row in all_metrics), "rows": pitch_benchmarks},
        "stressCandidates": sorted(candidates, key=lambda row: row["symbol"]),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2) + "\n")
    markdown = [f"# Genome Atlas splice-complexity benchmark", "", f"Assembly: {payload['assembly']} (`{payload['assemblyAccession']}`)", f"Annotation: {payload['annotation']} · {payload['source']}", f"Coordinate convention: {payload['coordinateSystem']}", f"Transcript coverage: {payload['transcriptCompleteness']}", "", f"Observed feature totals: `{json.dumps(dict(feature_counts), sort_keys=True)}`", f"Manifest totals: `{json.dumps(manifest['features']['counts'], sort_keys=True)}`", f"Per-gene model-analysis time (ms): median {payload['analysisTimingMs']['median']:.3f}, p95 {payload['analysisTimingMs']['p95']:.3f}, max {payload['analysisTimingMs']['max']:.3f}.", "", "These are local preprocessing measurements. They are not browser render timings.", ""]
    labels = {"transcriptCount":"Annotated transcript accessions", "architectureCount":"Distinct exon-intron architectures", "uniqueExonIntervals":"Unique exon intervals", "uniqueSpliceJunctions":"Unique splice junctions", "alternativeSkippingJunctions":"Alternative skipping junctions", "maxOverlappingSkippingJunctions":"Maximum simultaneously overlapping skip junctions", "minimumSkippingJunctionLanes":"Minimum skipping-junction lanes", "maximumExonsInTranscript":"Maximum exons in one transcript"}
    for key in metric_keys:
        markdown.extend([f"## Top 20 · {labels[key]}", "", "| Rank | Symbol | Chromosome | Value | Transcripts | Architectures | Unique exons | Unique junctions | Skip lanes |", "|---:|---|---|---:|---:|---:|---:|---:|---:|"])
        for rank, row in enumerate(rankings[key], 1):
            markdown.append(f"| {rank} | {row['symbol']} | {row['chromosome']} | {row[key]} | {row['transcriptCount']} | {row['architectureCount']} | {row['uniqueExonIntervals']} | {row['uniqueSpliceJunctions']} | {row['minimumSkippingJunctionLanes']} |")
        markdown.append("")
    markdown.extend(["## Additional stress candidates", "", "| Symbol | Chromosome | Transcripts | Architectures | Unique exons | Junctions | Skip events | Minimum lanes | Max exons/transcript |", "|---|---|---:|---:|---:|---:|---:|---:|---:|"])
    for row in payload["stressCandidates"]:
        markdown.append(f"| {row['symbol']} | {row['chromosome']} | {row['transcriptCount']} | {row['architectureCount']} | {row['uniqueExonIntervals']} | {row['uniqueSpliceJunctions']} | {row['alternativeSkippingJunctions']} | {row['minimumSkippingJunctionLanes']} | {row['maximumExonsInTranscript']} |")
    markdown.extend(["", "## Splice spacing simulation", "", payload["spacingSimulation"]["method"], "", "The complete-reference maximum sizes the roomier spacing ceiling. Individual trapezoids remain separate and lane assignments are unchanged. Short viewports may use less than the ceiling so no connection is clipped. The 30% reserve column reports whether space remains for 30% more lanes.", "", "| Gene | Lanes | Available depth | Previous pitch | Previous visible / offscreen | Ceiling | Effective pitch | Graph extent | +30% lane depth | Reserve fits | All current lanes fit | Trapezoids / path segments |", "|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|---:|"])
    for row in payload["spacingSimulation"]["rows"]:
        markdown.append(f"| {row['symbol']} | {row['lanes']} | {row['availableDepthPx']} px | {row['previousPitchPx']} px | {row['previousSimultaneouslyVisibleLanes']} / {row['previousLanesOutsideViewport']} | {row['maxLaneSpacingPx']} px | {row['effectivePitchPx']} px | {row['graphExtentPx']} px | {row['depthWith30PercentHeadroomPx']} px | {'yes' if row['30PercentHeadroomFits'] else 'no'} | {'yes' if row['allIndividualLanesFit'] else 'no'} | {row['individualTrapezoids']} / {row['pathSegments']} |")
    (ROOT / "artifacts/splice-complexity-benchmark.md").write_text("\n".join(markdown) + "\n")
    print(f"Wrote {OUT}")
    print("Top splice-graph lane counts:")
    for row in rankings["minimumSkippingJunctionLanes"][:20]:
        print(f"{row['symbol']}\t{row['chromosome']}\t{row['minimumSkippingJunctionLanes']} lanes\t{row['alternativeSkippingJunctions']} skipping junctions")
    print("Additional stress candidates:")
    for row in payload["stressCandidates"]:
        print(f"{row['symbol']}\t{row['transcriptCount']} tx\t{row['minimumSkippingJunctionLanes']} lanes")

if __name__ == "__main__":
    main()
