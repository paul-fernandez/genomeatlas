# Bundled spatial model

`GSM3314363_gm12878_05.3dg.gz` is the processed single-cell reconstruction for NCBI GEO GSM3314363, “GM12878 Cell 5_hickit”, in series GSE117874. GEO describes this sample as a GM12878 human lymphoblastoid cell and records the source genome build as hg19 (GRCh37). The 3DG rows contain chromosome/homolog label, bead starting position, X/Y/Z model coordinates and a CpG fraction for a 100 kb window. The display interval is kept as `[bead_start, bead_start + 20,000)`; missing beads are not interpolated.

- GEO sample: <https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSM3314363>
- GEO series and method: <https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE117874>
- Source archive: `https://ftp.ncbi.nlm.nih.gov/geo/samples/GSM3314nnn/GSM3314363/suppl/GSM3314363_gm12878_05.tar.gz` (only the `.3dg.gz` member was extracted)
- Reconstruction: single-cell Dip-C, hickit processed; inferred coordinates, not microscopy positions
- Cell/model scope: one GM12878 cell; chromosome copies are labeled `a`/`b`; no parent-of-origin assignment is made
- Beads: 229,287 rows across 46 chromosome-copy paths (1–22 and X); no Y path
- Nominal resolution: 20 kb; larger bead gaps are retained as gaps
- Coordinate units: not documented/calibrated by the source; Genome Atlas does not draw a measured nuclear envelope
- SHA-256: `26cb0cc3f372adc6b0e6da719ccd39143440605f995552565e97a57315fcc10a`

The model remains on its native hg19/GRCh37 coordinates. Gene identity can be looked up using Ensembl's GRCh37 service, but those coordinates are never treated as T2T coordinates. The source page does not provide a specific redistribution license. NCBI GEO says it does not impose restrictions on access, while submitters may retain intellectual-property rights; attribution is included here and users should review the source terms before redistribution.

The visualization uses the original XYZ points and bead intervals. It does not add intermediate coordinates, claim physical spatial units, infer chromosome territories, or claim that proximity proves a functional interaction.
