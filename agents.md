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

Genome Atlas should behave like a geographical map of the genome,
with one coordinate-aware camera and three stable orientation states.
Do not render a detached chromosome over the karyotype.

### Stable orientation states

- Vertical: whole-genome karyotype, chromosomes, arms, bands and large regions.
- Diagonal: local neighborhoods and anchored relationships.
- Horizontal: genes, transcripts, exons, coding sequence and nucleotides.

Keep each orientation stable over its useful scale range. Use short eased
transitions with hysteresis at boundaries, preserve the focal genomic coordinate,
and keep labels upright. The diagonal angle should fit the viewport and leave
annotation space. Genome, Chromosome, Neighborhood, Transcripts and Sequence are
camera destinations in the same coordinate system.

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

Primary assembly: human T2T-CHM13v2.0 (GCF_009914755.1).
Maintain GRCh38 compatibility only with assembly-matched annotations or
explicitly validated coordinate conversion.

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

The current T2T view uses NCBI RefSeq RS_2026_11 gene and
transcript annotations, assembly-specific T2T cytobands, and
the matching T2T reference sequence. The 3D view loads the documented GSM3314363
GM12878 Dip-C reconstruction (hg19/GRCh37, 20 kb nominal bead intervals), and
accepts user-selected Dip-C `.3dg` files. Keep native assemblies explicit and
never infer chromosome positions from synthetic paths.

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

## Browser verification

Computational checks are necessary but insufficient for user-facing claims.
Use a real browser for rendering and interaction acceptance tests when available.
Capture and inspect screenshots at genome, chromosome, neighborhood, transcript,
sequence and 3D states. Report browser checks as PASS, FAIL or NOT TESTED and
separate them from computational checks. Do not claim a feature works based only
on sequence extraction, parsing or module tests.

## Session handoff — 2026-12-23

- The browser uses T2T-CHM13v2.0 RefSeq data (GCF_009914755.1, RS_2026_11), with a full-window Canvas karyotype, assembly-specific cytobands, GC and gene-density coloring, zoom/pan navigation, minimap, search, RefSeq transcript/exon rendering, and range-based 2bit sequence retrieval.
- Detail annotations now load 5 Mb gzip feature tiles. The 626 tile files were regenerated and passed gzip integrity checks; `manifest.json` declares their tile size and paths.
- Overview gene hover now resolves genes at the pointer, and the minimap is shown after focusing into a chromosome to avoid duplicating the whole-genome view.
- `python3 tools/validate_reference.py` passes, including positive- and negative-strand CDS and exact 2bit/FASTA interval checks. Camera coordinate preservation was checked across vertical-to-horizontal zoom.
- Browser end-to-end interaction and performance were not verified: this session has no browser surface, and local network access is blocked. Node is unavailable in the shell; tests need to be run in a normal Node/browser environment.
- Next: run browser workflow checks for search → neighborhood → transcripts/exons → nucleotide selection/copy; then measure frame timing and memory while panning across chromosome tiles. GRCh38 support remains future work because matching data was not supplied.

## Session update — 2026-12-23

- Camera focus now starts at the clicked chromosome’s actual overview position and scale, removes that chromosome from the cached overview, and fades surrounding chromosomes while the single focused ideogram expands. Automatic rotation remains vertical through zoom 100, then moves through diagonal neighborhoods toward horizontal at nucleotide scale.
- Chromosome map adds leader-line labels on both sides, genomic scale ticks, p/q labels, directional gene marks, and transcript/exon screen-space hit testing. Label spacing decreases with zoom (14 px at gene scale) and selected or hovered genes stay labeled. The miniature now marks the visible genomic interval. Feature tile cache is limited to the active chromosome and visible neighborhood.
- Nucleotide view adds upright genomic coordinate ticks and all six genomic reading frames. Transcript selection assembles real RefSeq exon and CDS blocks in strand order, preserves codons across exon junctions, checks GTF CDS phase, and shows spliced transcript DNA and sequence-derived protein translation.
- The 3D view previously used illustrative paths with no biological coordinates. This renderer has been removed; no Dip-C model is bundled. No CHM13 regulatory track is bundled; CHM13-specific ENCODE assay peaks are available from UCSC and require a provenance-aware import.
- Real 2bit transcript assembly and phase checks succeeded for MBNL1, KIF1C, KIF3A, PTEN, BRCA1 and TP53. The validation script found one amino-acid disagreement with NCBI protein FASTA in each sampled SAMD11 and OR4F16 protein despite exact genomic CDS matches. Preserve and disclose such annotation differences; do not alter genomic codons to force agreement.
- Browser workflow and frame-rate measurement remain outstanding because there is no browser surface in this environment. ES module syntax and local translation/camera checks were run through the Node REPL; the shell does not provide Node.

## Session update — 2026-12-23 (navigation refinement)

- Corrected `focusAt` screen-axis sign handling and constrained focused pan/zoom to the current chromosome; wheel and drag input cancel search camera animations.
- The chromosome overview is a reference assembly catalog, not a cellular diploid karyotype; T2T-CHM13v2 includes the HG002-derived Y sequence.
- Added five compact camera destinations and changed gene search to fit the full gene in horizontal transcript scale. A representative RefSeq `NM_` transcript is preferred where available.
- Nucleotide rendering now reports loading, resolution and retrieval/render errors; request deduplication and stale-response checks are in place. Browser visibility still must be confirmed.
- Removed synthetic nucleus paths and the fabricated spherical boundary. The 3D view now has a no-model state and local Dip-C `.3dg`/`.gz` import. Metadata is user-supplied and unverified; no reconstruction is bundled, no gene mapping exists, and rendering is Canvas 2D rather than WebGL.
- No Dip-C file was found locally. GSE117876 GM12878 files are candidate hg19/GRCh37 reconstructions at roughly 20 kb bins; licensing and redistribution are not established. Do not associate these coordinates with T2T genes without validated liftover.
- Headless Chrome 151 was used at 1440×1000. MBNL1 search opened 131 isoforms with selected RefSeq NM_001376819.1; the panel assembled 5,918 transcript nt, 1,296 CDS nt and 432 aa. BRCA1 opened on the negative strand; its selected isoform panel showed 3,783 nt, 2,139 CDS nt and 713 aa. Sequence screenshots visibly contain reference bases and six-frame amino acids; 1,567 single-base-like Canvas text calls were intercepted during MBNL1 sequence view and 762 during BRCA1 sequence view (these counts include any coincident one-letter amino acid glyphs).
- Genome, Chromosome, Neighborhood, Transcripts and Sequence viewpoint changes retained the selected gene. Rapid viewpoint alternation ended without a JS error. A 60-frame `requestAnimationFrame` interval averaged 16.67 ms; this is callback cadence, not a measured render cost or FPS guarantee.
- Screenshots captured and visually reviewed: `artifacts/browser-validation/{karyotype,chromosome,neighborhood,transcripts,sequence,brca1,brca1-sequence,nucleus}.png`. Browser sequence range fetches succeeded after binding `window.fetch`; no sequence status error remained.
- Remaining: no real Dip-C model was obtained or browser-loaded, so 3D biological navigation and 2D/3D synchronization are not tested/implemented. Regulatory layers, transcript-ID/alias search, full label collision optimization and actual render/retrieval latency benchmarks remain outstanding. The built-in Node test suite was not run because the shell has no Node/npm; focused viewport checks ran in the Node REPL.

## Session update — 2026-12-23 (visual interaction refinement)

- Gene marks and label hit-testing now use a stable strand side: positive-strand genes render on the screen-right flank in vertical chromosome views and negative-strand genes on the screen-left flank. Multiple label columns are allocated on each strand when viewport width permits; selected and hovered genes remain emphasized. Dense regions still rely on spacing and are not a full global collision solver.
- Reduced the focused chromosome ideogram width independently from its genomic length (screen-space half-width capped at 36 px). Chromosome view now visibly retains its vertical center axis while using surrounding space for multi-column labels.
- Cytoband bands are labeled when their projected width permits. The chromosome body now returns coordinate, assembly, 100 kb GC percentage (when available), exact overlapping gene count, and protein-coding/other counts on hover. Clicking a band opens a scrollable, filterable catalog of all genes overlapping its T2T band interval; selecting a gene routes to its transcript view.
- Density tiles now count genes overlapping each 1 Mb window rather than gene midpoints, using a shared max normalization across chromosomes. The legend states the window metric and scale. The GC legend documents the fixed 0–100% scale, current 100 kb bin size and canonical-base denominator; finer GC tiles are not present and are not claimed.
- Nucleotide rendering uses an 18 px Courier New stack with adaptive coordinate tick spacing, strand-end labels and a 14 px/base visibility threshold. The unrelated megabase ruler is suppressed at nucleotide scale. Molecular context is moved to a compact scrollable upper-right card so it does not cover the central sequence. Sequence drag supports Shift extension, an 8 px snap preview to loaded transcript/exon/CDS boundaries (Alt disables snapping), copy coordinates and selected-range GC percent.
- Added `tools/browser_smoke.py`, a small stdlib Chrome DevTools Protocol runner. Headless Chrome browser observations at 1440×900: full karyotype loads; MBNL1 search selects chr3 and opens transcript view with 131 isoforms; BRCA1 search resolves chr17 and the negative strand; Chromosome, Neighborhood, Transcripts and Sequence destinations render; clicking chr3 q11.2 opened a region catalog listing 66 overlapping genes; the sequence view displayed actual T2T bases and completed without a visible sequence error. Screenshots were captured and visually reviewed in `artifacts/browser-validation/*-smoke.png`. Browser test caught and fixed a `strandEnd` reference error before final pass.
- Remaining limitations: sequence frame display is theoretical genomic translation plus the transcript’s spliced CDS/protein card; fully aligned transcript-specific codon/AA rows and splice-junction UI are incomplete. Snapping was implemented but not separately coordinate-asserted in the browser. The interface still has no chromosome-wide detailed data stats for repeat/exon/regulatory coverage because those sources are unavailable. No authentic 3D model is bundled; 3D gene mapping and biological spatial navigation remain unimplemented. Screen-capture smoke tests do not measure draw cost/FPS or validate all representative genes, all strand cases, pan/zoom races, or all region counts. Do not claim those as passed.

## Session update — 2026-12-23 (sequence and focus refinement)

- Focused chromosome transitions now retain the selected ideogram’s overview lateral position during the short morph, then constrain the stable chromosome view to its central axis. The selected object remains the sole focused rendering; siblings fade from the cached overview. This is a damped eased transition, not a physical chromosome simulation. Telomere flex/wiggle is not implemented because it would need a shared geometry transform for cytobands and hit testing.
- Annotated spliced-CDS amino-acid glyphs are centered over the three corresponding mapped genomic bases, including reverse-strand codons. Sequence strand labels now use rows outside the reference and complement lettering. End-handle snapping now respects half-open feature intervals: snapping to a feature end keeps that exclusive coordinate; snapping to a feature start includes its first base.
- The CDP smoke runner was corrected to include wheel `deltaX` and now checks that keyboard refinement changes the active start and end endpoints independently. Browser run at 1440×900: MBNL1 search opened transcript view with 131 isoforms; five viewpoints and q11.2 catalog loaded; shift-drag made a 12-base range; both endpoint magnifiers showed 41 actual reference bases; start/end keyboard refinement passed; chr13 q14.11 listed 104 genes with 27 protein-coding; MIR8079 displayed as noncoding without a protein control; BRCA1 opened on the negative strand and its sequence view had no retrieval error.
- Screenshots captured and reviewed in `artifacts/browser-validation/`, including chromosome transition, neighborhood, transcript, sequence, regional catalog and endpoint magnifier. Sequence labels no longer cross the two nucleotide rows in the reviewed screenshot.
- `python3 tools/validate_reference.py` passed: 58,646 genes, all 24 chromosome lengths and sampled coordinate mappings matched the assembly, and sampled two-bit intervals matched FASTA. SAMD11 and OR4F16 CDS/protein differences remain documented RefSeq exceptions, not sequence edits.
- Still unverified: mouse dragging of each endpoint handle, exact snapped-boundary coordinates under pointer drag, copy/paste identity through viewpoint changes, shared exon identity/event categories across representative alternative-splicing genes, telomere motion, all representative genes, and actual rendering cost/FPS. Regulatory source data and a real 3D reconstruction are still unavailable. Do not represent the current 3D import canvas as a bundled biological atlas.
- Cytoband names now render directly over sufficiently resolved chromosome intervals (for example, q25.1 and q25.2 in the MBNL1 neighborhood screenshot), with a dark halo for contrast and side-label fallback when labels are too dense. Verified visually in the browser at neighborhood scale.

## Session update — 2026-12-23 (navigation and GC refinement)

- Removed the central turquoise chromosome spine and the overview's per-gene ticks that formed a continuous green stripe. Transcript/sequence views omit the ideogram body; coordinate ticks stay in a separate ruler row and molecular bases are rendered afterward.
- Whole-genome panning is disabled at the fitted overview scale. Overview zoom is pointer-anchored with a minimum scale of 1 and bounded offsets after zoom-in. The compact viewpoint menu sits in the lower-right safe area when the minimap is hidden and directly above the minimap when chromosome-focused. Wheel zoom now synchronizes the selected viewpoint with the actual view scale. Browser checks cover these menu bounds and a blank-area drag at fit scale.
- Gene label columns now grow with available viewport width instead of stopping at three. New gene searches clear prior sequence selections and reset the representative transcript to prevent stale cross-gene context.
- GC encoding now uses a blue/neutral/orange/red absolute 25–65% scale with explicit clipping and missing-data colors. The overview aggregates actual 100 kb count tiles into 1 Mb counts; chromosome views use 100 kb; local 10 kb, 1 kb and 100 bp windows are fetched only for the visible interval from T2T 2bit and cached. In molecular views, GC appears in a separate 8 px track when the GC layer is selected. The q25.1/q25.2 neighborhood screenshot and full-genome GC heatmap were reviewed.
- Added an exon contextual GC profile for the selected transcript. It computes exon GC against transcript-oriented local 2 kb or complete upstream/downstream introns and reports percentage-point deltas with lengths. Added genomic FASTA copy and chunked large-selection download; selected interval summary now reports assembly and overlapping gene count.
- Browser smoke passes at 1440×900: fitted overview unchanged after blank-space drag; viewpoint selector placement; global GC layer and 25–65 legend; chromosome transition and focused menu placement; MBNL1 transcript/sequence; 12-base selection and independent endpoint keyboard refinement; q14.11 counts; MIR8079 noncoding state; BRCA1 negative-strand sequence without fetch error. Visual screenshots include karyotype, GC karyotype, chromosome, neighborhood, transcript and sequence views.
- `tools/validate_reference.py` now independently checks the first chr1 100 kb GC and canonical-base counts against the supplied NCBI FNA. It passes alongside assembly, annotation, coordinate and two-bit checks.
- Still incomplete or unverified: no actual telomere flex or underdamped spring response; mouse-drag endpoint handles and exact boundary snapping coordinates; exon-GC panel interaction/negative-strand differential browser assertions; copied-sequence identity and large FASTA download; rendering cost/FPS; alternative splicing event classification; authentic regulatory data and 3D reconstruction. Fine GC uses visible-window 2bit retrieval rather than precomputed multiresolution tiles; the 100 kb genome source is exact and finer view caches are derived at runtime. Do not claim untested items as passed.
- Expanded browser smoke assertions also confirm transcript-scale Shift-drag selection and no pixels from the removed turquoise backbone color on the nucleotide baseline. A click in the MBNL1 transcript view selected a transcript, not an exon; the new exon-GC profile still needs direct browser verification.

## Session update — 2026-12-23 (gene sets and molecular display)

- Added a paste-first gene-set modal with optional name/color, tab/whitespace/comma/semicolon parsing, case-insensitive token deduplication, local symbol/identifier matching plus batched HGNC alias resolution, and a result summary for resolved, unmatched, ambiguous and duplicate entries. Existing sets remain in local storage; the manager now has visibility toggles and contextual edit/copy/remove actions. Overlapping visible sets use multiple colored outlines on focused gene marks.
- Replaced nucleotide row direction strings with endpoint labels (5′/3′) that swap according to the projected genomic direction. Labels sit outside both base rows. Removed circular selection endpoints in favor of coordinate-aligned cursor lines with a larger hit target; endpoint refinement still invokes the existing sequence magnifier.
- Standardized molecular feature colors in transcript/exon marks and nucleotide sequence: teal CDS, purple 5′ UTR, gold 3′ UTR, blue noncoding exons and slate intron underlay. Sequence rendering now retains exact per-base color blocks below readable letter scale and count-based GC/AT composition bins at subpixel scale. The selected transcript determines the primary sequence exon shading; aligned transcript lanes retain per-transcript coding classification.
- Final `python3 tools/browser_smoke.py` passed: paste modal opened/submitted (2 resolved, 1 duplicate), manager visibility toggle and edit/reopen retained membership, MBNL1/BRCA1 sequence views rendered without errors, max nucleotide zoom stayed at 22 px/base, transcript-scale range selection worked, and both endpoint keyboard refinements passed. `paste-gene-set-editor-smoke.png` and `transcript-range-selection-smoke.png` were reviewed; the modal is readable, selection popup is collapsed/compact, and endpoint cursors appear as attached vertical lines without circles. This smoke does not yet verify 5′/3′ reverse-orientation screenshots, mouse-drag cursor refinement, all transcript-specific UTR boundary colors or continuous scale crossfades.
- Remaining: selection popup still includes direct sequence actions and theoretical-frame control rather than the requested compact expandable action grouping; 3D set integration remains unavailable because no validated spatial reconstruction is loaded. Molecular representations currently switch by pixel-per-base thresholds without animated crossfades, and exon annotations in broad transcript views still need viewport-scale visual review. Keep these gaps explicit.

## Session update — 2026-12-24 (Dip-C planetarium and molecular interactions)

- Added authentic public Dip-C/hickit model GSM3314363 to `data/spatial/`. It contains 229,287 20 kb nominal bead records across 46 homolog-tagged paths (chromosomes 1–22 and X) from one GM12878 cell; native assembly is hg19/GRCh37. Source coordinates and bead starts remain intact, gaps are not interpolated, and no nuclear boundary or calibrated spatial unit is claimed. Provenance, checksum, source URL and licensing caveat are documented in `data/spatial/README.md`.
- The 3D tab now automatically decompresses and loads this model. The renderer uses WebGL where available and a data-faithful 3D Canvas projection fallback where WebGL is unavailable. Both support orbit, shift-drag pan, wheel zoom, hover/click on beads, chromosome color/isolation controls, selected gene intervals and gene-set markers. Clicking a bead reports its 20 kb nominal native GRCh37 interval. The model has `a`/`b` copy labels only; parent-of-origin is not inferred.
- Added a cached Ensembl GRCh37 symbol lookup and GRCh37 interval overlap provider. Gene-to-model mapping is by stable gene identity, with GRCh37 coordinates converted from Ensembl 1-based inclusive to the model's 0-based bead-start interval. MBNL1 mapped to chr3:151,961,616–152,183,569 (0-based start, exclusive end). Mapping failure is shown explicitly. Returning from 3D with a selected gene opens its T2T transcript view; this is identity-based navigation, not coordinate conversion.
- Endpoint magnifiers now open only from deliberate endpoint/refine interaction, not on interval creation or hover; the base row does not wrap and the panel anchors near its cursor. Annotated CDS letters are suppressed when their codon cannot fit; intermediate zoom uses codon-sized blocks, and broad scales show a CDS interval. Feature context now includes exon/intron shared IDs, feature GC, copy actions and direct NCBI EFetch FASTA links built from the active T2T chromosome accession and one-based inclusive coordinates.
- Added an aligned, six-transcript comparative splice view with shared exon identifiers, real annotated junctions, dashed absent-exon indicators and a structural-annotation caveat. Exons/introns in transcript lanes can open contextual details. This is a compact annotated-isoform comparison; it does not establish experimentally regulated splicing or transcript abundance.
- Browser smoke test exercised real model auto-load, chromosome isolation, bead selection, orbit, MBNL1 GRCh37 mapping and return to T2T transcript view. On the current headless Chrome build, WebGL is disabled and the tested renderer was the Canvas 2D 3D projection fallback; GPU rendering remains untested here. Whole-model fallback rendering is capped at about 64 sampled beads per path at overview zoom, with denser samples as the camera zooms in; exact bead selection still searches original model coordinates. Latest smoke measured 354.7 ms first overview draw, 16.3 ms warmed full-model redraw, and 1.1 ms isolated chromosome redraw. These are individual draw observations, not a sustained FPS benchmark.
- Gene searches in the 3D view now clear prior bead context and update the selection summary only after the current native-GRCh37 Ensembl mapping resolves. A request token prevents an older asynchronous gene lookup from overwriting a later bead or gene selection.
- Incomplete/unverified: 4D Nucleome and ENCODE browser probes still fail (4DN fetch/CORS and ENCODE 405); associated Hi-C contacts are not loaded; native gene-coordinate conversion between T2T and GRCh37 is not implemented; 3D spatial distance units are uncalibrated; no cell-to-cell ensemble or temporal trajectory is shown. The NCBI FASTA link uses the locally versioned T2T accession, but external link resolution and negative-strand retrieval should still be browser-checked. Mouse-drag endpoint refinement, direct exon/intron clicks across all orientations, event-type classification, codon-block hover and all representative genes remain unverified. No unconditional redistribution license was located for the GEO file; review the source's terms before redistribution.

## Session update — 2026-12-24 (molecular annotation continuity and selection)

- Disappearance cause: `drawDetail` gated `drawDetailedFeatures` off whenever the viewpoint was `sequence`. The sequence renderer then returned early while its asynchronous reference tile was loading (or after a retrieval error) before drawing its own exon overlays. This left neither renderer drawing molecular annotations during that window. The detailed feature renderer now runs in Sequence too, independent of the sequence fetch/letter LOD; actual boundaries remain clipped to the visible region while interval shading can still show a feature containing the whole viewport.
- Clicking annotated transcript features now stores the complete half-open genomic interval and transcript identity, opens the existing contextual properties panel, and does not open endpoint magnifiers. Comparative exon/intron paths use the same selection behavior. Added transcript-oriented copy and assembly-specific NCBI interval links in the sequence properties actions. UTR portions are resolved from the clicked transcript's CDS and strand, not inferred from another isoform.
- Transcript-lane hit testing follows the rendered row order/spacing at exon scale; transcript annotations remain selectable below the former 200 zoom cutoff. Broader Shift-click now creates/extends a genomic interval; sequence-track drag is range selection while empty-canvas drag remains pan. Selection continues to use genomic coordinates.
- Added a molecular-legend `6 frames` toggle, independent of range selection, and physicochemical amino-acid colors in theoretical and annotated translations.
- A shared draw-count check in the actual browser passed at three nearby sequence scales (about 8.17, 3.78 and 1.75 px/base), with 52 exon boundary strokes present at each scale. Browser checks also passed for exact exon/intron interval selection, no auto-opened magnifier, transcript-scale shift-click, the frame toggle, protein translation LOD, sequence backbone removal, and current-viewpoint/legend layout. The complete `python3 tools/browser_smoke.py` run passed, including native-GRCh37 Dip-C loading, MBNL1 spatial mapping and return to T2T transcripts after a stale bead selection.
- Remaining browser gaps: negative-strand feature-specific clicks, mouse dragging of both endpoint cursors, snapping previews, split-codon click behavior, and each alternative event type are not independently exercised. The comparative view visibly includes annotated exon boundaries, absent-exon outlines and structural event summaries, but does not establish experimentally regulated splicing or transcript abundance. Regulatory annotations remain unavailable unless an assembly-matched source is loaded. The actual sequence screenshot still shows the molecular tracks compressed into a horizontal band and the contextual gene panel can overlay track space; layout refinement remains outstanding.

## Session update — 2026-12-24 (rendering performance and spatial neighborhood)

- Transcript display and hit testing now share a deterministic row order grouped by gene. The default priority is RefSeq NM, predicted XM, RefSeq NR, predicted XR, then other stable accessions; selected-isoform changes no longer reorder rows. The available T2T feature tiles do not expose MANE or explicit representative status, so those are not inferred. Sorted features are indexed once per loaded chromosome window by transcript, avoiding repeated full-window scans in molecular drawing. Gene positions use indexed identity maps and cached text widths; screen projections are cached within a draw. An overview layer at zero opacity is skipped instead of traversing the overview and gene-set overlays on every molecular frame.
- Added Ocean, High contrast, and Chromatic DNA palettes. DNA identity, transcript structure, and amino-acid physicochemical groups use separate definitions and legends. Palette changes preserve navigation and persist locally.
- Dip-C groups now retain normalized typed coordinate buffers and static GPU buffers across redraws where WebGL is available. The fallback projects only its display sample; hover refines near the sampled bead and exact clicks search original coordinates. CpG values resolve by binary search. A model-coordinate spatial hash is built once at load and returns interval-aware neighbors by relative bounding-span distance. The Spatial neighborhood panel can show bead intervals and assembly-qualified mapped gene symbols; it separately queries linear GRCh37 neighbors. GSM3314363 has no associated Hi-C contact data loaded, so contact relationships remain unavailable and spatial proximity is not presented as contact evidence.
- Browser validation on a 1440×900 headless Chrome viewport passed palette preservation and transcript-row stability after changing isoform, plus the existing feature-selection, sequence, provider, spatial-index, and real Dip-C workflows. A 90-frame alternating small-wheel interaction measured 52.0 average sampled RAF frames/s (16.7 ms median, 33.4 ms p95); synchronous linear draw time was 17.1 ms median and 19.3 ms p95 in the latest run. The 60 FPS target was not met. Dip-C Canvas fallback draw measurements were 195.9 ms initial overview, 12.5 ms warmed overview, and 0.6 ms isolated chromosome redraw. These are draw observations, not sustained 3D FPS. WebGL is unavailable in this headless browser, so cached GPU buffer behavior remains unverified.
- Still unmeasured: page cold-load time, search-to-render and transcript/sequence preparation latency, sequence network latency, peak memory, and sustained 3D orbit frame rate. Transcript sort choices beyond the deterministic default, MANE ordering, per-row scrolling for all 131 MBNL1 isoforms, cached transcript metrics, Web Workers, measured Hi-C contacts, and hardware WebGL performance remain incomplete. Browser testing does not replace broader hardware profiling.

## Session update — 2026-12-24 (assembly-aware transcript defaults and molecular rendering)

- Added `tools/build_transcript_index.py` and per-chromosome compressed catalogs under `data/t2t-chm13v2/transcript-index/`. Rebuild with `python3 tools/build_transcript_index.py`. Catalogs are loaded on demand for the selected chromosome and hold deterministic transcript priority/lane, accession version, source biotype, CDS length/completeness and exon count. Explicit MANE/RefSeq Select/representative tags win only when present in that assembly's annotation. The current T2T RefSeq tiles do not provide those tags, so the UI uses the honest `Genome Atlas default` badge, not an official canonical designation or tissue-expression claim. The default priority is curated complete coding, other curated coding, complete coding, predicted coding; noncoding defaults prefer curated noncoding. Stable accession is the final tie-breaker.
- Molecular transcript stack order is deterministic by catalog lane and grouped by gene; positive-strand rows are above the fixed genomic reference sequence, negative-strand rows below, with the default transcript nearest the sequence within each strand group. Lane scrolling does not move the sequence baseline or genomic camera. Molecular zoom now preserves x-coordinate under cursor while fixing vertical axis position at viewport center; camera panning ignores perpendicular vertical displacement.
- Annotated protein drawing now obtains only CDS codon indices overlapping the visible genomic interval from the cached transcript-to-genome map. This avoids walking an entire long protein on every molecular frame. Introns are cached by transcript in the shared exon model rather than rescanned for every row. Render-phase timings (overview/detail/minimap) are exposed for browser diagnostics; the browser suite reports median/p95 frame and draw time.
- DNA and amino-acid palette preferences are independent and local; the menus include eight DNA presets and ten physicochemical amino-acid presets. Transcript structure colors remain independent. Protein labels/blocks remain aligned through the precomputed strand-aware CDS coordinate map, including split codons.
- Browser smoke adds MBNL1 canonical/default badge and lane-stability assertions, positive- and negative-strand centering, independent palette changes, exact feature selection, six-frame toggle, representative transcript selection and interaction timing. Run `python3 tools/browser_smoke.py` against the existing local Chrome/app session. The 1440×900 headless Chrome comparison in the same alternating-wheel test recorded 52.0 FPS, 16.7 ms median / 33.4 ms p95 RAF intervals and 17.1 / 19.3 ms median/p95 synchronous draw in the prior run. After viewport-scoped codon rendering and the current transcript/index work, the final run recorded 60.0 FPS, 16.7 / 16.8 ms RAF median/p95 and 13.7 / 14.9 ms draw median/p95 (one repeated run varied to 58.9 FPS and 19.8 ms draw p95). Treat this as a measured result for that headless machine, not a universal 60 FPS guarantee. Dip-C Canvas fallback overview draws were 8.1 ms in this warm run; prior first-load observations were about 198 ms and warm overview draws 10–13 ms. These are draw observations, not sustained orbit FPS. WebGL was unavailable in this browser.
- Remaining: no official MANE designation in current T2T annotation; additional curated sort controls are not implemented; independent row scrollbar is bounded by currently rendered transcript viewport and has not been stress-tested through all 131 MBNL1 isoforms; gene-group blocks across multiple simultaneous genes need further layout review; negative-strand and split-codon translation have computational/reference checks but not exhaustive browser screenshot validation; no Hi-C contacts, validated T2T↔GRCh37 coordinate conversion or hardware WebGL benchmark. Continue to report these as incomplete.

## Session update — 2026-12-24 (bounded navigation and rendering stability)

- Linear navigation now constrains the fitted genome overview against panning, keeps the focused chromosome on its transverse centerline, and limits molecular panning to the genomic axis. Sequence selection hit areas are restricted to molecular tracks; ruler/empty canvas drags pan, Shift-drag selects, and Space-drag temporarily pans over tracks. Keyboard arrows navigate by scale (single bases at sequence scale); Ctrl increases the step, Shift extends selection, Home/End focus the selected feature, and Escape dismisses the magnifier or selection. Text inputs are excluded from these shortcuts.
- Annotation tile transitions retain the previous complete feature window until the buffered replacement tiles are ready, ignore stale responses, and keep a 24-tile LRU. Transcript hit testing uses stable rendered lanes and indexed per-transcript introns; feature exon models use a bounded cache. Hover tooltip nodes are reused and expensive tooltip content is only rebuilt when the hovered feature changes.
- 3D navigation clamps the overview to its centered minimum zoom and disables pan there. Focused camera translation is bounded from the loaded reconstruction's computed spatial span and eased near limits; wheel zoom anchors on a nearby rendered bead, and locus focus eases toward the model interval. This is a model-span screen-space clamp, not an exact per-axis reconstruction-bounds solver. The Canvas fallback reuses draw buffers and reduces display sampling during active drag, then restores detail after interaction.
- Added an off-by-default `D` diagnostic overlay for sampled FPS, map draw time, visible feature count, cached feature tiles, pending work estimate, optional browser memory and Dip-C bead count. It does not yet measure GPU/CPU utilization, draw-call count, cache hit rate or worker time.
- Browser smoke on headless Chrome at 1440×900 passed overview pan/zoom constraints, keyboard base stepping, Space-drag with preserved selection, transcript default checks, 3D overview clamp/orbit/focused pan and MBNL1 Dip-C focus. The 90-frame linear wheel run measured 61.1 sampled FPS, 16.7 ms median/p95 frame interval, and 1.3/1.5 ms median/p95 synchronous draw time. This is one headless-machine scenario, not a general hardware guarantee. The previous comparable baseline was 52.0 FPS, 16.7/33.4 ms frame interval, and 17.1/19.3 ms draw time; browser-run variance and workload differences limit the comparison.
- `python3 -m py_compile tools/browser_smoke.py tools/build_transcript_index.py` and `git diff --check` pass. Unverified: 15-minute memory soak, lower-end hardware, hardware WebGL (unavailable in this headless browser), sustained 3D orbit FPS, exact bounds behavior on every reconstruction shape, and zero-flicker across all datasets. Workers, separate independently invalidated render canvases, persistent IndexedDB caching, and comprehensive provider scheduling remain future performance work; do not claim them as implemented.

## Session update — 2026-12-24 (ideogram shape, sequence tiles and transcript diversity)

- Enlarged overview ideograms about 19% in the tested 1440×900 layout and tightened their cell use. Cached `Path2D` silhouettes use the assembly’s annotated centromere intervals for a curved constriction, rounded telomeres and clipped cytoband/quantitative fills. The whole-genome minimap is hidden because it covered bottom-row X/Y; it returns in focused views. Screenshot review confirmed all 24 reference entries are visible and fills remain within silhouettes.
- Fixed sequence flashing at its cause: rendering previously depended on an exact visible-interval key, so any pan invalidated the full string and returned before drawing. The viewer now requests aligned 32,768 bp tiles with a one-tile buffer, movement-direction priority, in-flight deduplication, an 80-tile LRU and epoch checks against stale responses. It stitches coordinate-correct available overlap and marks missing spans locally while loaded bases and annotations remain visible. Base, composition and six-frame drawing exclude uncovered positions.
- Exon labels reuse cached text widths and loaded transcript annotations. Exons too narrow for text retain a small visible diamond and their genomic feature hit region; KIF3A’s shortest tested RefSeq exon is 9 bp. Added a lazy transcript inclusion matrix with stable rows, present/absent interval cells and annotation-derived inclusion intensity. Gene summaries report exon/junction/CDS structure counts and explicitly mark protein sequence counts partial unless every isoform translation is loaded. Identical exon structures are grouped in the selector without merging accessions or CDS/UTR distinctions.
- 3D bead inspection exposes all matching T2T gene symbols for a native GRCh37 model interval with multiple matches. Choosing a candidate maps/focuses that gene. Spatial neighbors can be scoped to the same chromosome or all chromosomes; the UI retains the 20 kb interval and model-relative distance caveats. No Hi-C contacts or regulatory links are fabricated.
- Browser smoke passed at 1440×900: fitted overview (largest ideogram 226.3 px; X/Y visible), MBNL1 diversity/matrix, stable lane ordering, KIF3A 9 bp exon discovery, TTN (22 annotated transcripts, 5,825 exon features), warm sequence pan (100% coverage, six tiles, zero pending), and authentic Dip-C interaction. Cold tile retrieval after clearing both app and 2bit reader caches took 135 ms. The final 90-frame map interaction measured 61.1 sampled FPS, 16.7/16.8 ms median/p95 frame interval, and 1.3/1.5 ms median/p95 synchronous draw. Results reflect this headless Chrome setup, not lower-end hardware.
- Still unverified: sampling every frame while panning across a newly exposed cold tile boundary; 15-minute memory soak; physical-unit 3D distance; all-isoform protein sequence diversity; experimentally supported alternative splicing; hardware WebGL. The 3D model is one inferred single-cell Dip-C structure at nominal 20 kb intervals, not a measured nuclear membrane or direct gene-point map.

## Session update — 2026-12-24 (visible 3D gene mapping and focused chromosome ideogram)

- Fixed the 3D gene-search-to-render path for the native GRCh37 Dip-C model. Model-bin lookup now includes every nominal 20 kb bead interval overlapping the gene, including a bead that begins before the gene coordinate. Search highlights the mapped interval on each available model homolog, draws a bright cyan halo with a yellow core over a dimmed reconstruction, keeps a readable locus label attached to the projected selection, and reports mapped bead/path counts. Search clears a conflicting chromosome isolation but preserves matching isolation. 3D selection and label state survive isolation; returning to Genome Map hides the 3D label while retaining the selected gene.
- Camera focus resolves the interval through overlapping model bins and centers on one actual homolog path; the label and bright interval markers represent all available paths. A guarded focus completion keeps the selected locus framed after the transition while respecting intervening user camera input. This does not invent a single precise spatial gene point; each highlighted marker remains a model-resolution bin.
- After browser feedback that the selected beads were still too difficult to pick out and gene length was absent, the per-bin screen markers were enlarged to a 24 px cyan halo with a 14 px yellow core and a small white center in Canvas (28/15/6 px WebGL passes). The persistent locus label and selection summary now show reference gene length in bp/kb/Mb in addition to bin and model-path counts. Gene length is computed from the Ensembl GRCh37 1-based inclusive interval; the Dip-C markers remain nominal 20 kb bins.
- Root cause: the earlier renderer mostly checked bead starts (`bp >= gene.start`) and drew small low-contrast dots without dimming unrelated chromatin or adding an in-scene gene label. The UI exposed a selected interval but did not make its spatial location visually unambiguous. A stale/conflicting isolation could also hide a newly searched chromosome. Browser assertions now require nonzero overlap-bin counts, visible label, camera focus, and persistence after chromosome isolation.
- A follow-up live report exposed `undefined` counts despite a valid mapping. The renderer and UI modules could be served from different cached revisions, and asynchronous native-assembly lookups lacked a final request-token check. The nucleus import now has a versioned URL; mapping writes are discarded when their request is stale or the user has left 3D; the UI validates the selected region identity and finite bead/path counts before displaying a PASS-like summary.
- Focused linear chromosome rendering now uses a rounded Bézier-style ideogram silhouette with the reference cytoband-derived centromere constriction and telomeric caps. Cytobands and quantitative coloring are clipped to that same silhouette, so the enlarged chromosome retains the overview macro-state visual language instead of becoming a plain thick line.
- `tools/browser_smoke.py` passes visible search/focus checks for MBNL1 (GRCh37 chr3:151,961,617–152,183,569; 12 bins / 2 model paths), KIF3A (chr5:132,028,319–132,073,330; 5 / 2), KIF1C (chr17:4,901,243–4,931,696; 2 / 1), and BRCA1 (chr17:41,196,312–41,277,500; 8 / 2). Every gene had a readable visible label, camera zoom 3.8, full-nucleus and chromosome-isolated screenshots, and a passing isolation-persistence assertion. Screenshots: `artifacts/browser-validation/nucleus-mbnl1-highlight.png`, `nucleus-mbnl1-isolated-highlight.png`, `nucleus-kif3a-highlight.png`, `nucleus-kif3a-isolated-highlight.png`, `nucleus-kif1c-highlight.png`, `nucleus-kif1c-isolated-highlight.png`, `nucleus-brca1-highlight.png`, `nucleus-brca1-isolated-highlight.png`, and `chromosome-focused-ideogram.png`.
- Actual renderer in this headless Chrome run was the Canvas 2D 3D projection fallback. The WebGL selection pass was updated to use the same interval mapping, bright overdraw, dimming and DOM locus label, but hardware WebGL visibility remains unverified in this environment. One warm full-model Canvas draw measured 18.4 ms in this run; isolated chr3 draw measured 0.5 ms. These are single redraw timings, not sustained 3D FPS.
## Session update — 2026-12-25 (molecular selection bounds)

- Molecular sequence selection shading is now drawn in the molecular layer and limited to the displayed complementary DNA rows (about 41 CSS px including tight padding), instead of using the former 230 px half-span that covered transcript, ruler and protein lanes. Endpoint cursors stay at exact genomic interval boundaries and span only the same sequence-row band. Character rendering follows the translucent fill so nucleotide colors remain legible.
- Added a compact accessible light/dark switch in the top-right controls, persisted in local storage. It updates application chrome, the 2D canvas, overview labels and both Canvas/WebGL 3D backgrounds without changing genomic state or palettes.
- Selecting a transcript exon or intron also outlines that interval in its own transcript architecture lane; intron emphasis is dashed. This is separate from sequence-row shading and does not bridge the molecular annotation stack with a large rectangle.
- Browser validation: `tools/browser_smoke.py` exercises selection bounds through `selectionBandHeight` and captures `artifacts/browser-validation/nucleotide-selection-rows-only.png`. A recent full browser run passed sequence selection, precision magnifier activation, molecular annotation continuity, and the real Dip-C workflow. The updated bounded-height assertion is pending its next full run. This measures the selection row band, not every device-pixel-ratio or rotated molecular layout.

## Session update — 2026-12-25 (unified gene architecture and theme control)

- At focused gene-scale magnification, the selected gene now has one consolidated exon-summary lane. Exact exon intervals become rounded 16 px blocks; fill intensity is derived from the transcript memberships present in the loaded annotation window, and this lane is explicitly labeled as a summary rather than a transcript. The canonical/active transcript remains a separate reference structure. Actual observed skip junctions are deduplicated and assigned fixed nonoverlap lanes in the cached gene exon model; amber trapezoid paths mark only junctions spanning annotated exons. Unified exon and intron lane hit targets resolve to exact transcript-scoped intervals. These paths have not yet been browser-validated across the requested KCNH3, PARP8, MBNL1, KIF3A, KIF1B, BRCA1 and TTN panel.
- Selected gene-span emphasis is now a narrow translucent outlined strip in its own genomic lane rather than a 5 px yellow line. The Canvas selection background remains scoped to about 41 CSS px around the two DNA rows, with separate selected-feature outlines in transcript lanes.
- Added a persistent light/dark appearance switch. It updates page chrome, karyotype canvas background/labels, and Canvas/WebGL nucleus backgrounds. The rendered light karyotype screenshot was reviewed at `artifacts/browser-validation/light-mode-smoke.png`; the browser assertion passed for toggling and local persistence.
- Current verification limits: `python3 -m py_compile tools/browser_smoke.py`, `git diff --check`, and browser-JavaScript module parsing pass. The browser smoke suite has been flaky before the new molecular selection-height assertion (overview screenshot pixel comparison and inclusion-matrix visibility failed on separate runs). Therefore the new 41 px selection band and unified trapezoid/hit-testing behavior are not yet reported as browser PASS; the request-specific browser selection assertion is in the suite but remains unverified in this run. The top-down resizable gene drawer, accession-filtered matrix, curated external links, and full KCNH3/PARP8 validation remain outstanding.

## Session update — 2026-12-25 (adaptive splice graph and annotation stress benchmark)

- Splice-junction lane placement is now deterministic interval partitioning, sorted by genomic start and reusing the lowest available lane after an interval ends. This gives the minimum number of lanes for interval conflicts; first-fit in arbitrary span order did not guarantee that. Identical observed junction intervals are deduplicated first. The gene exon model (including exon membership, introns, skip relationships and lane IDs) is cached by chromosome/gene and feature-window version, not rebuilt for each animation frame.
- Gene architecture layout computes the outward depth available from the genomic axis, adapts lane pitch between 12 and 16 CSS px, and independently scrolls junction lanes with the wheel over the actual outward graph region. The clipped drawing region and scroll hit region now include the branch extents for vertical, diagonal and horizontal axis layouts. Canvas height already contracts when the experimental panel is open; the 72 px safe top and 18 px bottom reserve the standard toolbar/legend and edge margin. The molecular reference sequence itself is not shifted by graph scrolling. State inspection through `window.genomeAtlas.getSpliceGraphState()` reports total and visible junctions, minimum lanes, scroll position, screen bounds, lane pitch and model/draw timing.
- Branch labels use compact ΔE forms and supporting accession counts where there is enough horizontal room. Full exon IDs and junction support remain in the branch feature context. Junctions outside the currently shown lane window remain in the cached graph and can be reached by scrolling; they are not discarded from the biological model.
- Added a reproducible full-reference benchmark: `python3 tools/benchmark_splice_complexity.py`. It streams every local feature file, compares observed feature totals to the manifest, and writes `artifacts/splice-complexity-benchmark.json` and `.md`. Current catalog: human T2T-CHM13v2.0 (`GCF_009914755.1`), NCBI RefSeq `GCF_009914755.1-RS_2026_11`, 58,646 genes, 184,875 versioned transcript records and 2,148,238 exon records. Counts exactly match the local manifest. This is complete for the checked-in RefSeq feature package, not a claim of every biological transcript.
- Independent current leaders: transcript count and distinct structures BRCA1 (368); unique exon intervals TTN (367); unique splice junctions TTN (401); annotated skipping junctions SNRPN (70); minimum overlapping-junction lanes GSN (30), SNRPN (29), LPAR1 (27), ZEB1 (24), KHDC1-AS1 (23); maximum exons in one transcript TTN (363). The supplied stress genes report: MBNL1 131 transcripts / 42 skip junctions / 23 lanes; PARP8 14 / 9 / 2; TTN 22 transcripts / 367 exon intervals / 401 junctions / 8 lanes / 363 max exons; DMD 31 / 15 / 3 / 79 max exons; NEB 45 / 30 / 16 / 183 max exons; SYNE1 50 / 16 / 1 / 149 max exons. Full rankings are in the artifact.
- Python preprocessing model-analysis timings measured during that run: median 0.015 ms, p95 0.545 ms and max 76.501 ms per gene (the maximum is TTN-scale). These are offline derived-model calculations, not browser layout or frame-time measurements. Browser stress coverage at 1280×720, 1920×1080, 2560×1440 and 3840×2160, including graph overflow scroll, selected transcript stacks, drawer, and experimental panel is still NOT TESTED in this iteration. The UI exposes per-graph browser timing for those follow-up measurements; do not interpret the offline benchmark as proof of browser performance.
- The real UCSC T2T ENCODE HAP-1 H3K27ac regional track and track-panel resize/collapse checks passed in a focused browser run; visible regional signal retrieval returned 241,731 source records before screen-resolution aggregation. Screenshot: `artifacts/browser-validation/experimental-track-hap1-h3k27ac.png`. Arbitrary standalone BigWig/BigBed URLs are not parsed directly; documented current support is UCSC JSON API track and public UCSC track-hub discovery/query, with assembly checks and visible-region retrieval.
- Remaining validation: a fresh full `tools/browser_smoke.py` run reached PASS for theme persistence, diagnostics, viewport placement, fitted overview bounds, overview panning, global GC, multi-gene sets and focused controls. It then timed out waiting for Chrome's response to the first focused-chromosome wheel event (the CDP socket read timed out at 60 s). This leaves the rest of that run inconclusive and is itself a navigation/performance failure to investigate. The targeted CDP stress attempt could select a gene but did not reach the gene-scale graph reliably in this headless session, so it is not retained as a passing test. Inspect actual user-facing navigation in a visible browser before marking adaptive overflow scrolling, 4-viewport layout, label readability, or no-clipping as PASS. Existing comparative transcript SVG checks are not a substitute for the unified Canvas splice graph.

## Session update — 2026-12-26 (adaptive trapezoid spacing and opt-in transcript tracks)

- Replaced the old fixed 12–16 px, scrollable splice graph with adaptive vertical spacing. Each deduplicated annotated donor–acceptor skipping junction retains its own three-segment rounded trapezoid. Junctions are interval-partitioned into the minimum number of stable lanes, with lane reuse only for genomic spans that do not overlap. No lane scrolling, bundling, shared graphical paths, or implicit suppression is used. Layout pitch is capped by measured available depth divided across required lanes, reserving half a lane at the outside edge for labels. Current preferred pitches are 20 px for up to 8 lanes, 16 px through 16 lanes, 12 px through 30 lanes, then 10 px; available depth reduces pitch as needed. Browser review found 8 px too tight. Labels are centered between their branch and the next lane, use short skipped-exon notation when the support-count label will not fit, and avoid horizontal collisions within a reused lane. The outer label buffer is included in fit calculations. Hover highlights the full trapezoid and opens detailed skip/support context.
- The gene graph is drawn from the complete pinned per-gene annotation tile set, not only currently visible exon tiles. Junction paths whose genomic spans intersect the viewport are retained even if an endpoint is outside the viewport. Graph state includes total and viewport-intersecting individual junctions, lane count, pitch, available depth, total graph extent, a fit flag, model lookup time, and graph draw time. Exon blocks use opaque structural colors and no inclusion percentage text. The permanent “Unified annotated exon summary / Loaded transcripts / Intensity = loaded annotation fraction” caption was removed.
- Individual transcript tracks are hidden by default in detailed and molecular views. The selected transcript remains independent for CDS/translation/sequence actions. The gene context offers the exact “Show individual transcripts” checkbox plus “Show all” and “Collapse”; explicit single-transcript activation preserves its assigned lane and reveals that lane in the independent stack scroll window. Selecting a transcript alone does not expand its track.
- Updated `tools/benchmark_splice_complexity.py` with a reproducible fixed-spacing vs adaptive-spacing geometry simulation across 100, 150, 250 and 380 px annotation depths for LPAR1, MBNL1 and the top lane-count genes. Its report distinguishes prior simultaneously visible lanes from all scroll-reachable lanes and records every individual trapezoid/path-segment count. This is a geometric comparison, not a browser measurement. Current full-package counts remain 58,646 genes, 184,875 transcripts and 2,148,238 exons, matching the T2T-CHM13v2.0 NCBI RefSeq RS_2026_11 manifest. Top lane counts include GSN 30, SNRPN 29, LPAR1 27 and MBNL1 23.
- `tools/browser_smoke.py` now includes `GENOME_ATLAS_SPLICE_ONLY=1`, checking LPAR1, MBNL1 and GSN lane counts/fit, zero junction bundling, collapsed-by-default transcript tracks, and explicit Show all/Collapse behavior. Existing transcript-layout checks now explicitly enable tracks when they need to test them. Python compilation and `git diff --check` pass; the full annotation benchmark completed and regenerated its JSON/Markdown artifacts.
- Focused rendered-browser validation now passes in headless Chrome at 1440×900 and across MBNL1 emulated 1280×720, 1920×1080, 2560×1440, and 3840×2160 viewports. LPAR1: 39/39 junctions visible, 27 lanes at 12 px, 377 px available, 335 px graph extent, 39 labels. MBNL1: 42/42, 23 lanes at 12 px, 323 px available, 287 px extent, 38 labels. GSN (highest lane count): 44/44, 30 lanes at 11.27 px, 348.7 px available, 348.7 px extent, 32 labels. All reported fit=true and zero bundles. LPAR1 branch hover and transcript-support tooltip passed. MBNL1 viewport pitches were 9.7 px at 1280×720 and 12 px at the other three sizes; graph extents were 233 px and 287 px respectively. Graph-layer draw time was 0.5–1.9 ms in the final run (not full-frame time). Screenshots: `artifacts/browser-validation/splice-spacing-{lpar1,mbnl1,gsn}.png` plus four viewport-specific MBNL1 captures.
- The focused browser mode `GENOME_ATLAS_SPLICE_ONLY=1 GENOME_ATLAS_WEB_PORT=8001 GENOME_ATLAS_CDP_PORT=9223 python3 tools/browser_smoke.py` passes fit checks, exact reference lane counts, inline labels, no bundling, individual junction visibility, LPAR1 branch hover, and transcript Show all/Collapse with tracks collapsed by default. The offline benchmark, Python compilation and `git diff --check` pass. Continuous pan/zoom flicker, all orientations, every branch hover, and full-suite regressions remain untested. The older 2025-12-25 full-run timeout is historical and does not describe this iteration.

## Session update — 2026-12-26 (roomier splice lanes and junction labels)

- Re-ran the complete local RefSeq feature-package benchmark (T2T-CHM13v2.0, `GCF_009914755.1-RS_2026_11`: 58,646 genes, 184,875 versioned transcript records, 2,148,238 exon records; observed totals match the manifest). GSN is the genome-wide maximum at 30 required nonoverlap lanes / 44 individual skipping junctions; SNRPN is 29 lanes / 70 junctions; LPAR1 is 27 / 39; MBNL1 is 23 / 42.
- Raised the graph spacing ceiling from 13 to **14.8 CSS px**. The benchmark sizes this ceiling against the measured 30-lane maximum plus a 30% lane-count reserve (39 lanes): `5 + (39 + 0.5) × 14.8 = 589.6 px`. At the tested 2560×1440 viewport, GSN’s 30-lane graph uses 456.4 px and the 30% reserve fits within 593.1 px available depth. At smaller viewports the actual spacing is clamped by available depth so all current junctions stay on screen. The 14.8 px value is the common upper bound, not a claim that every viewport can maintain that pitch and spare reserve simultaneously.
- Branches remain individual, full-opacity, three-segment rounded trapezoids with stable interval-partitioned lanes and deterministic amber/coral/gold/lavender colors; no junction paths were merged. Strokes are 1.35 px (2.1 px on hover). Labels use concise skipped-exon notation with support counts when the rendered width allows; longer details stay in hover context. Exon blocks are opaque 17 px rectangles, and intron connectors draw behind them. Exon hit targets retain a forgiving margin while selection uses the exact annotated interval.
- Labels now use the junction’s deterministic color (with darker matching hues in light mode) and grow to 9.5 px when the available lane pitch allows; hovered labels follow the turquoise whole-branch highlight. Exon segment models retain per-transcript function classes. With an accession active, each segment is colored from that transcript’s CDS/5′ UTR/3′ UTR/noncoding annotation; with no applicable accession, mixed classifications remain neutral. Exon hover details list the functional identities and supporting transcript counts rather than dropping overlap information.
- Benchmark artifacts were regenerated at `artifacts/splice-complexity-benchmark.{json,md}`. `tools/benchmark_splice_complexity.py` now includes a 600 px geometry scenario where the 30% reserve fits the genome-wide maximum. These are computed geometry results, not browser timings.
- A foreground rendered-browser run now passes the exact 14.8 px revision. The smoke harness brings the page to the front because hidden headless tabs throttled the requestAnimationFrame camera transition; it waits for the actual graph before changing viewpoints. Labels use a collision check across all screen-space lanes and try nearby positions along their own trapezoid before drawing. Narrow branches fall back to shorter ΔE labels; counts and full accessions remain available on hover. LPAR1: 39/39 paths, 27 lanes at 13.53 px, 377 px available, 377 px extent, 34 labels, 0 bundles. MBNL1: 42/42, 23 lanes at 14.8 px, 362.5 px available, 352.8 px extent, 17 labels, 0 bundles. GSN: 44/44, 30 lanes at 10.43 px, 323 px available, 323 px extent, 31 labels, 0 bundles. LPAR1 complete-path hover/support tooltip and exact whole-exon click selection passed. Graph draw samples were 1.2 ms / 0.5 ms / 1.1 ms respectively; these are graph-layer draws, not full-frame timings.
- Viewport checks passed at 1280×720, 1920×1080, 2560×1440 and 3840×2160 for both MBNL1 and GSN. GSN pitches were 7.48, 13.38, 14.8 and 14.8 px respectively, with all 44 paths rendered at each size. At 2560×1440, 593.1 px is available; the graph takes 456.4 px and the benchmarked 39-lane (+30%) capacity takes 589.6 px. The highest current viewport therefore fits the reserve with 3.5 px spare. Smaller viewports prioritize keeping every current branch visible and do not fit the additional reserve. Captures were refreshed under `artifacts/browser-validation/splice-spacing-{lpar1,mbnl1,gsn}*.png`.
- The first current-revision smoke rerun failed before graph rendering because its background Chrome tab left camera zoom at overview. This was a browser-test execution issue, not a graph result; the rerun with `Page.bringToFront` and graph readiness gating passed. The focused suite still does not validate every orientation or every branch hover. Full integration smoke suite remains NOT TESTED for this iteration.

## Session update — 2026-12-26 (uniform splice styling and feature interactions)

- This update supersedes the preceding 14.8 px, multicolor junction styling notes: independent trapezoidal paths remain; the new maximum lane pitch is 7.5 CSS px, all paths use gold `#E8BD67`, and lanes are deterministically relabeled by mean genomic span so shorter paths sit closer to the axis. Junction shoulders use a 68° target with a 22 px maximum run; rounded joins are limited to junction paths. Labels are compact and collision-checked, with full skipped-exon/accession detail in hover text.
- Unified exon blocks are square-ended, fully opaque, and retain their biological fill on hover and selection. Hover/selection is a turquoise outline; hover also highlights paths that bypass the exon. CDS, UTR and noncoding colors now use the requested periwinkle/purple/amber/cyan palette. Conflicting gene-level roles stay neutral in the combined architecture and remain listed by transcript in the feature tooltip; an active transcript keeps its transcript-specific fill.
- Feature hit testing now uses the closest trapezoid path, gives the visible exon body priority over an adjacent intron connector, and opens a small interval chooser for distinct exons whose actual genomic intervals overlap. Pointer-up honors the feature hit identified on pointer-down, which avoids inverse-coordinate rounding changing a subpixel exon click into an adjacent intron. Sequence range selection and endpoint cursors are restricted to the genomic sequence axis; empty canvas and non-sequence annotations pan or select their own feature. Axis projection now removes perpendicular displacement for diagonal orientations.
- Transcript-specific exon ordinal is cached in the gene model and shown separately from the shared genomic exon ID. The legend now explains architecture colors, alternative junctions and selection outlines at neighborhood/molecular resolutions. Asset URL was versioned to invalidate the previous splice renderer in clients.
- Actual Chrome smoke (`GENOME_ATLAS_SPLICE_ONLY=1 GENOME_ATLAS_WEB_PORT=8002 GENOME_ATLAS_CDP_PORT=9223 python3 tools/browser_smoke.py`) passed for LPAR1, MBNL1 and GSN at 1440×900 plus MBNL1 and GSN at 1280×720, 1920×1080, 2560×1440 and 3840×2160. It verified 39/39, 42/42 and 44/44 rendered junctions, lane pitches 7.5 px (GSN 7.48 px at 1280×720), zero bundling, single gold color, exact exon click selection, overlapping-feature chooser, LPAR1 full-path hover, and explicit transcript expand/collapse. Junction-layer draw samples were 0.5–1.2 ms. Captures are under `artifacts/browser-validation/splice-spacing-*.png`; the MBNL1 1440×900 capture was reviewed.
- The broader `python3 tools/browser_smoke.py` got through theme/layout, fitted overview, multi-gene sets, MBNL1 transcript diversity and inclusion matrix, then failed the palette/no-camera-reset assertion because the search camera was still settling when the baseline interval was sampled. The test now waits for a stable interval before comparison; this updated full-suite run has not yet been repeated. Also NOT TESTED this iteration: continuous pan/zoom flicker, selection behavior in every orientation, negative-strand exon chooser, sequence-copy equality, all visible neighboring-gene splice graphs (the renderer still draws the selected gene's consolidated graph), lower-end performance, and sustained frame percentiles.

## Session update — 2026-12-26 (junction selection panel verification)

- The immediate feature panel now identifies a selected trapezoid as a splice junction and exposes its skip summary and “Copy donor + acceptor flanks” action before sequence-property calculations finish. The detailed sequence panel retains the genomic span separately from the split donor/acceptor flank sequence. Feature outlines in transcript and molecular lanes now use the same turquoise selection color as the unified exon blocks and sequence cursors.
- Focused browser suite rerun passed. It tested LPAR1, MBNL1 and GSN at 1440×900; MBNL1 and GSN also at 1280×720, 1920×1080, 2560×1440 and 3840×2160. It verified 39/39, 42/42 and 44/44 junction paths, 7.5 px pitch (GSN 7.48 px at 1280×720), no bundles, uniform gold, LPAR1 full-path hover and click, exact exon selection, overlapping-feature chooser, junction skip/support text and flank action, and transcript expand/collapse. Per-draw samples were 0.6–1.0 ms in this run; they are not sustained frame-time percentiles.
- `python3 -m py_compile tools/browser_smoke.py` and `git diff --check` passed. At the time of this 2026-12-26 run, all-visible neighboring-gene graphs were not implemented; they were implemented and partially browser-verified in the 2026-12-27 update below. Mixed CDS/UTR conflict rendering, copy-to-reference equality, reverse-strand feature cases, long pan/zoom flicker, sustained FPS/p95, and the broader requested gene list remained unverified.

## Session update — 2026-12-27 (all-visible gene architecture, settings and gene-span interaction)

- Neighborhood/molecular rendering now defaults to `All visible genes`. `drawDetailedFeatures` collects every gene intersecting the viewport, loads annotation tiles covering each candidate's complete genomic interval, and draws its cached unified exon/intron architecture plus every annotated independent splice junction. Ordinary genes remain represented even when their splice-junction count is zero. A chromosome-wide interval partition assigns stable same-strand lanes so overlapping genes do not share a graph lane. Selected-only and disabled modes remain available.
- Added a centralized Settings panel for splice visibility, splice and feature labels, individual transcript tracks, theme, independent DNA/protein palettes, 8/14/18 px junction spacing, orientation and sequence snapping. Settings persist locally and apply without page reload. Browser validation confirmed the default all-visible mode and 14 px spacing, changed spacing to 8 px, closed/reopened Settings, and confirmed the saved value.
- The gene-span bar now sits in a distinct lane between the genomic axis and the nearest exon/intron architecture. Hit-testing resolves the bar before label leader lines. Clicking the bar or gene-name label selects the exact whole-gene interval, opens the top drawer, and leaves zoom unchanged. The drawer's whole-gene copy action is shown once. The LPAR1 pointer test passed exact interval, drawer and unchanged-zoom checks.
- Intron connectors retain an 18 px screen-space hit tolerance and exact transcript-specific intervals. Exon/intron ambiguity opens the interval chooser. LPAR1 browser clicks passed exact exon and intron selection, overlap chooser, junction hover and splice-flank action.
- Focused rendered-browser run (Chrome CDP 9223, 1440×900) passed Settings defaults/persistence, multiple all-visible architecture candidates rendered, LPAR1 gene-span selection and explicit transcript expansion/collapse. It rendered 39/39 LPAR1, 42/42 MBNL1 and 44/44 GSN junction paths. Observed graph-layer draw samples were 0.6–0.9 ms, not full-frame timings. Pitch was 11.82 px LPAR1, 14 px MBNL1 and 4.89 px GSN at this viewport; constrained views clamp spacing to available depth (GSN 3.41 px at 1280×720), so readability under extreme lane pressure remains a limitation.
- NOT TESTED this cycle: the full requested pointer suite for GSN, PARP8, TIPARP, KCNAB1 and BRCA1; all orientation-specific hit targets; copy-to-reference sequence equality; long pan/zoom flicker; sustained FPS and p95; or lower-end hardware. Loading complete annotations for every visible gene can keep more than the usual 24 feature tiles resident; dense-view memory use needs profiling before broadening this policy.

## Session update — 2026-12-28 (explicit gene drawer lifecycle and docked layout)

- Separated drawer state (`drawerOpen`, `drawerGene`, `drawerHeight`, `drawerTab`) from the focused gene, active transcript and genomic selection. `showGeneContext` is now a guarded render/update function: it returns while closed and only updates the gene already displayed in an open drawer. Search/navigation, feature selection, annotation loads and transcript-sequence callbacks cannot open it. `openGeneDrawer` is called only for whole-gene bar/name activation; close button and Escape close without clearing biological selection.
- Kept compact sequence properties in their own `#context` popup, independent from the docked drawer. Exon/intron/junction selection no longer replaces or opens the drawer. When drawer and feature share a gene, its information updates while the active tab stays unchanged.
- Added a full-width drawer below the toolbar with the six tabs Overview, Isoforms, Protein, Expression, Regulation and Sequence. It defaults to 30% viewport height, has internal scrolling and a bottom resize handle, animates over 180 ms, and persists height and active tab. Opening/resizing changes the map canvas viewport; `GenomeViewport.setViewport` preserves the world point at the viewport center. No backdrop covers the remaining genome view. Expression and Regulation currently state when compatible data are unavailable; they are not live expression/regulation integrations.
- Rendered-browser workflow passed at 1440×900 using Chrome CDP: startup closed; MBNL1 and KIF1C search left it closed; LPAR1 exon and intron selections showed separate sequence actions and remained closed; the exact selected exon/intron genomic intervals produced copied DNA strings matching interval length; explicit LPAR1/MBNL1/KIF1C gene-bar clicks opened the matching drawer; close persisted through navigation and an asynchronous wait; KIF1C resize preserved zoom and camera center; reopen restored the selected Protein tab and saved height; Escape closed it. Six tab labels and explicit Isoforms interaction were verified. Existing splice checks also passed for LPAR1, MBNL1 and GSN.
- `python3 -m py_compile tools/browser_smoke.py` passed. This browser check does not validate copied bases against an independent reference oracle, every tab's remote data (Expression/Regulation remain unavailable without datasets), mobile resizing, every orientation, or long-session drawer/canvas stability. Full broad browser suite was not run in this update.

## Intron hit testing and selection (2026-12-28)

- Unified annotated introns use a continuous 26 CSS px screen-space rectangle centered on the visible intron connector. Projection is constrained to the connector segment (no round-ended hit extension), and the band follows the genomic-axis transform in diagonal, horizontal and vertical views. Its genomic extent remains the exact intron interval; no selection coordinates are expanded to match the forgiving hit area.
- Pointer resolution first checks the pointer's genomic coordinate against the intron's half-open interval, then checks its perpendicular distance to the displayed path. This prevents a nearby connector from capturing an exon coordinate. Intron candidates are resolved before splice junction and gene-span targets; genuinely overlapping exon/intron annotations open the existing interval chooser. Identical intervals across transcript accessions are collapsed into one feature with transcript membership retained.
- Intron hover highlights the connector and previews only the corresponding sequence-row interval; it does not commit a selection or fetch the full intron. Tooltips show length, genomic boundaries, retained-intron status when annotated, and supporting transcript accessions. A click commits the exact interval and invokes the existing asynchronous sequence-properties flow; its identity/range guard prevents stale property responses from replacing a newer selection. The intron panel shows direct Copy genomic DNA and Copy reverse complement buttons, with the remaining sequence actions kept in the expandable group. Introns do not open the gene drawer or move the camera.
- A developer-only diagnostic switch is exposed as `window.genomeAtlas.setIntronHitboxDebug(true|false)`. It draws the actual 26 px band in cyan over the intron path. The normal public UI has no debug control.
- `tools/intron_pointer_validation.py` uses Chrome DevTools mouse input (not only the programmatic hit-test API), samples three positions along each connector and five perpendicular offsets (−12, −6, 0, +6, +12 px), and clicks near both boundaries and at the midpoint. It runs neighborhood, transcript and sequence resolution cases for LPAR1, MBNL1 and BRCA1, checks exact copied DNA length and reverse-complement content, and captures diagnostic screenshots under `artifacts/browser-validation/`.
- Browser verification: all nine gene/view combinations passed the 15 pointer/hover locations, three ordinary clicks, exact interval selection, no-drawer check, direct DNA copy length and reverse-complement content. Coverage includes positive-strand MBNL1 and negative-strand LPAR1 and BRCA1. The tested views used the visible intron path in each viewport; 26 px is the configured hit-band width. The tested introns were not retained introns, and the run did not force a distinct overlapping intron/exon point through the disambiguation chooser; retained-intron selection and chooser selection remain NOT TESTED. Screenshots show the temporary cyan hitbox diagnostic overlay; the public viewer has no debug control. Forward and reverse-complement content was compared base-for-base in the browser for all nine cases.

## Gene navigation, drawer dismissal, and feature pointer routing (2026-12-28)

- Root causes of chromosome-scale name-click regressions: the fixed `#legend` panel sat above the canvas and intercepted clicks; independently, nearby gene labels could overlap because layout spacing ignored rendered text width, and a focused label could be placed under the minimap. The legend is now click-through, label lanes reserve cached rendered widths, and a focused/hovered label gets a separate outward lane instead of overwriting a neighboring label. If an overlay covers the focused label’s candidate position, the label is moved across its leader to an unobstructed point. Text-label bounds are prioritized over forgiving gene-span bars, and label leaders are considered only after label text.
- Root cause of intermittent selection retargeting: hover-driven label emphasis can update the hit layout between pointer move and pointer down. Pointer-down now retains the matching hovered hit when the pointer has not moved; release uses this captured identity before the drawer resizes the canvas. Sequence-track feature hits are resolved before one-base range fallback. This keeps feature selection distinct from genomic range selection.
- Gene navigation no longer waits for transcript catalog retrieval before starting camera motion. Opening the drawer synchronously resizes `GenomeViewport` before choosing the gene destination; that destination is calculated from the remaining canvas and then centers the selected gene. Search still calls `navigateGene` only and leaves the drawer closed. Gene name/bar activation opens the drawer; transcript/nucleotide clicks keep magnification.
- Drawer dismissal is now limited to a stationary click on the genomic canvas. Wheel and pan gestures do not dismiss it. A click on an exon/intron captures the target first, closes the drawer, then commits the exact annotation interval; an empty canvas click closes and preserves focus/selection. Drawer-contained interactions do not bubble to the canvas. Sequence property requests carry an identity/range token so a slow response cannot replace a newer selection.
- Rendered-browser checks: fresh-page pointer workflows passed for MBNL1, KIF1C, GSN, PARP8 and BRCA1 for search-with-drawer-closed, chromosome-to-gene label click, correct drawer gene, transcript-architecture camera centering, transcript gene-span click without zoom change, exon/intron selection, wheel/pan persistence, and empty-canvas dismissal. The MBNL1 case reproduced both overlapping label boxes and a minimap-covered candidate before the layout fix; afterward its literal label hit resolved only MBNL1 and opened the matching drawer. KIF1C literal label click also passed. The final collision-aware label workflow passed for all five genes: MBNL1, KIF1C, GSN, PARP8 and BRCA1. The diagnostic target center is taken from the actual rendered text bounds, and each ordinary Chrome pointer click opened the matching drawer. The existing `GENOME_ATLAS_SPLICE_ONLY=1` Chrome suite also passed its exon block selection and copied exon-length check, overlapping-feature chooser, intron copy, 26 px hitbox grid, whole-gene selection, drawer lifecycle and splice graph viewport checks. Its prior whole-gene zoom assertion assumed transcript view without actually setting it; the fixture now enters transcript view and uses a 0.02 zoom-unit tolerance for camera floating-point changes.
- Intron pointer grid passed again: LPAR1 (negative), MBNL1 (positive), BRCA1 (negative); neighborhood, transcript and sequence views; 15 hit-test/hover/click samples per view across three positions along the interval and five vertical offsets; exact committed boundaries, direct copied DNA length and base-for-base reverse complement were checked. No selection change occurred on hover and the drawer stayed closed. These sampled introns were not retained-intron examples; retained-intron-specific pointer selection remains NOT TESTED.

## Chromosome fit and persistent selection (2026-12-28)

- Focused chromosome navigation now fits the complete ideogram to 80% of the usable canvas height. A click from the miniature karyotype animates from the fitted overview silhouette to the same 80% target; explicit zoom factors remain unchanged. Cytoband geometry and relative chromosome lengths are still driven by the reference coordinates.
- The earlier gene-label implementation used a fixed genomic gap and could put text boxes on top of one another. The current placement reserves measured text width and keeps each text hitbox at its final collision-adjusted position. Available perpendicular space yields six label lanes in the 1440×857 rendered view; every text box remains ahead of the broad gene-span hit targets. The archived `artifacts/browser-validation/chromosome.png` at commit `8f493ec` has the same viewport size and region and shows 42 names; the new rendered MBNL1 view reports 99 text hitboxes (six lanes). Comparison screenshots: `chromosome-restored-mbnl1.png` and the archived historical image in Git. Every candidate label now checks its full text bounds against floating controls and flips across its leader when an overlay would intercept it.
- Selection now uses #60A5FA in dark theme and #2563EB in light theme for feature outlines, sequence tint and endpoint cursors. A same-gene viewpoint transition no longer clears the committed feature; panning also leaves its sequence-properties panel open. Hover remains independent of the committed selection. Explicit navigation out to chromosome/genome scale clears the molecular interval, selected feature, endpoint tool and properties panel.
- Root causes found: chromosome fit from `destinationFor()` used 0.68 of the available axis, and single-click chromosome entry targeted only zoom 1; `selectGene()` cleared `selectedFeature` even for same-gene camera transitions; pan handling hid the shared properties panel regardless of a live sequence selection. These paths are now corrected.
- Rendered Chrome/CDP verification at 1440×857: MBNL1 fit ratio measured 0.800, 99 visible gene-label hitboxes across columns 0–5, literal text-box click opened the MBNL1 drawer, exon selection survived sequence→transcript→neighborhood navigation and an actual empty-canvas pan with the properties panel open, and explicit chromosome navigation cleared the interval. KIF1C measured 0.800 with 111 labels across columns 0–5 and its literal label click opened the correct drawer; its feature-selection and drawer workflow also passed. Historical five-gene label/drawer checks and the nine-case intron mouse grid passed before this refinement. One subsequent retry of the corrected empty-canvas-dismissal fixture timed out at local Chrome DevTools setup; prior drawer dismissal checks passed. NOT TESTED in this cycle: clicking every label column independently, light-theme selection color, and a fresh five-gene rerun.
- Limitation: overlap chooser interactions were exercised by the MBNL1 path when multiple annotation records shared the visible location, but a complete multi-choice exhaustive overlap matrix was not tested. Browser coverage used the available local Chrome viewport, not every screen size or every orientation. The temporary cyan intron hitbox visualization remains developer-only through `window.genomeAtlas.setIntronHitboxDebug(true)` and was disabled after validation.

## Interaction regression repair

- Allocate chromosome labels using their screen bounds projected along the genomic axis. Vertical chromosome spacing is governed by text height.
- Clear rendered hit geometry at the start of every frame. Label rectangles take priority, and absent transcript tracks must not acquire synthetic hit targets. Resolve pointer release against current geometry before changing drawer layout.
- Measure drag thresholds from pointer-down, and reset gesture state on cancellation or lost capture. Gene drawer activation compares stable gene identities before preserving molecular magnification.
- Use the unified exon model for nucleotide backgrounds, with aligned bands for conflicting classifications. Keep committed exon and intron outlines in a separate pass. Regression coverage should include both strands, exact interval copying, label columns, rapid movement, and drawer transitions.
- Chrome at 1440×857 verified MBNL1 pointer navigation, exon/intron interval selection, selection lifetime and drawer dismissal. The chromosome measured 80% of usable height and yielded 311 label hitboxes across six columns (previous capture: 99). The nucleotide capture showed annotation and selection while reference bases were still loading. The wider gene grid did not complete.
