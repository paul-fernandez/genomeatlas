# Genome Atlas

## Scientific vision

Genome Atlas is an open scientific resource for exploring,
characterizing, and improving our understanding of genome
architecture.

Its objectives include:

- Interactive exploration of entire genomes.
- Understanding genomic neighborhoods.
- Improving genome and transcript annotations.
- Characterizing exon definition and alternative splicing.
- Identifying poorly understood genomic elements.
- Integrating sequence, structural, regulatory, and
  functional evidence.
- Connecting genomic elements to protein-level resources,
  including the Human Protein Atlas and UniProt.

The long-term objective is to develop a sustainable
scientific resource suitable for institutional adoption.

## Product goal

Genome Atlas is a super lightweight, fast tool for exploring
the genome. Make it as efficient and responsive as possible
while delivering intuitive, useful features that help people
move naturally between genome-wide context and detailed
genomic regions. Favor clear interactions and immediate
feedback, and avoid adding complexity that does not improve
genome exploration. Performance and usability should reinforce
each other: show the right information at each scale without
making users wait or navigate unnecessary interface layers.

## Core visualization philosophy

Genome Atlas should behave like a continuous geographical
map of the genome.

The visualization should adapt both its annotation
resolution and its spatial orientation as users zoom.

### Orientation by genomic scale

- Whole genome: vertical karyotype.
- Chromosome: vertical orientation.
- Large chromosomal regions: vertical orientation.
- Genomic neighborhoods: diagonal orientation.
- Individual genes: transition toward horizontal.
- Transcripts and exons: horizontal orientation.
- Nucleotide sequence: horizontal orientation.

Orientation changes should occur automatically through
smooth, scale-dependent rotation.

The diagonal angle should adapt to the available viewport
dimensions and annotation requirements.

### Diagonal neighborhood visualization

The genomic sequence serves as the central diagonal axis.

The triangular spaces on either side can be used for:

- Gene annotations.
- Sequence similarity relationships.
- Regulatory interactions.
- Chromatin contacts.
- Enhancer-promoter associations.
- Evolutionary conservation.
- Functional relationships between genomic elements.
- RBP-binding sites and shared regulatory motifs.

Relationship visualizations must remain anchored to
their corresponding genomic coordinates.

### Navigation principles

- Preserve the selected genomic position during rotation.
- Zoom toward the cursor.
- Support continuous panning and zooming.
- Keep text labels upright.
- Maintain a miniature karyotype navigator.
- Prevent overlapping labels through level-of-detail logic.
- Allow users to lock or manually change orientation.
- Preserve context when switching visualization modes.
- Support reduced-motion preferences.

Avoid unnecessary interface panels and visual clutter.

## Semantic zoom

Only display information appropriate to the current scale.

Genome:
- Karyotype.
- Chromosome lengths and broad annotation summaries.

Chromosome:
- Real cytobands and centromeres.
- Gene density.
- Annotation coverage.
- Major genomic landmarks.

Genomic neighborhood:
- Individual genes.
- Transcriptional orientation.
- Intergenic distances.
- Overlapping genes.
- Regulatory elements.
- Functional and sequence relationships.

Gene:
- Transcript isoforms.
- Exon-intron architecture.
- Coding and untranslated regions.

Exon:
- Exon boundaries and lengths.
- Splice sites.
- Reading frame and phase.
- Conservation and experimental evidence.
- Alternative splicing.

Nucleotide:
- Accurate reference sequence.
- Sequence motifs.
- Individual variants.
- Precise genomic coordinates.

## Search

Search should support navigation and genome-wide
highlighting of matching genomic elements.

Eventually support:
- Gene symbols and aliases.
- Gene and transcript identifiers.
- Genomic coordinates.
- Gene families.
- Genomic feature types.
- Quantitative and biological filters.

Search results should be spatially mapped onto the
karyotype and available as structured results.

## Scientific accuracy

All production genomic information must originate from
documented scientific datasets.

Initial assembly: human GRCh38.

Primary annotation sources:
- GENCODE
- Ensembl
- NCBI RefSeq
- HGNC
- UCSC

Additional resources:
- Human Protein Atlas
- UniProt
- ENCODE
- GTEx
- MANE
- PhyloP and PhastCons

Preserve data provenance, stable identifiers, genome
assembly, and annotation release.

Maintain consistent coordinate conventions internally
and explicitly document conversions.

Do not generate fabricated biological annotations for
production views.

Demonstration data must be explicitly labeled synthetic.

The existing index.html prototype contains synthetic
gene coordinates, cytobands, transcript structures,
evidence scores, and sequences. Replace these with real
data before scientific use.

Distinguish:
- Absence of annotation.
- Absence of experimental evidence.
- Conflicting evidence.
- Evidence of biological inactivity.

Preserve annotation discrepancies between databases.

## Performance and architecture

Keep the complete experience lightweight, fast, and responsive,
from data access through rendering and interaction. Optimize for
quick startup, smooth navigation, and low memory use while
preserving scientific accuracy and intuitive exploration.

- Use Canvas or WebGL for dense genomic rendering.
- Keep genomic coordinates independent of screen
  orientation.
- Use multiresolution rendering and genomic tiling.
- Retrieve only visible genomic intervals.
- Prefetch neighboring genomic regions.
- Cache previously retrieved information.
- Avoid loading entire genomes into browser memory.
- Use Web Workers for expensive client-side processing.
- Precompute computationally intensive annotations.

Preferred standardized data formats:
- 2bit or indexed BGZF FASTA for reference sequences.
- BigBed for genomic interval annotations.
- BigWig for quantitative genomic tracks.
- Parquet for analytical datasets.

Maintain separation between:
- Frontend visualization.
- Data retrieval and indexing.
- Annotation processing pipelines.
- Scientific metadata.

Prefer open, portable technologies that allow eventual
migration to institutional infrastructure.

## Development priorities

1. Accurate human karyotype and gene annotations.
2. Continuous zooming and automatic rotation.
3. Search and genome-wide highlighting.
4. Diagonal genomic neighborhood exploration.
5. Exon and transcript visualization.
6. Functional relationships and annotation comparisons.
7. Comparative genomics and knowledge-gap mapping.

## Coding preferences

Keep the implementation modular, efficient, and readable.
Avoid unnecessary dependencies and duplicated code.
Validate changes through functional and performance tests.
Prioritize scientific accuracy over decorative features.

## Session handoff — 2026-12-23

- The browser uses T2T-CHM13v2.0 RefSeq data (GCF_009914755.1, RS_2026_11), with a full-window Canvas karyotype, assembly-specific cytobands, GC and gene-density coloring, zoom/pan navigation, minimap, search, RefSeq transcript/exon rendering, and range-based 2bit sequence retrieval.
- Detail annotations now load 5 Mb gzip feature tiles. The 626 tile files were regenerated and passed gzip integrity checks; `manifest.json` declares their tile size and paths.
- Overview gene hover now resolves genes at the pointer, and the minimap is shown after focusing into a chromosome to avoid duplicating the whole-genome view.
- `python3 tools/validate_reference.py` passes, including positive- and negative-strand CDS and exact 2bit/FASTA interval checks. Camera coordinate preservation was checked across vertical-to-horizontal zoom.
- Browser end-to-end interaction and performance were not verified: this session has no browser surface, and local network access is blocked. Node is unavailable in the shell; tests need to be run in a normal Node/browser environment.
- Next: run browser workflow checks for search → neighborhood → transcripts/exons → nucleotide selection/copy; then measure frame timing and memory while panning across chromosome tiles. GRCh38 support remains future work because matching data was not supplied.
