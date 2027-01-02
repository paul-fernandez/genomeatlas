<h1>
  <img src="./logo.svg" width="42" align="middle" alt="Genome Atlas logo">
  Genome Atlas
</h1>

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](LICENSE)

**A multiscale browser for the human genome, transcript architecture and molecular biology.**

[Explore Genome Atlas](https://genomeatlas.org) · [Report an issue](https://github.com/paul-fernandez/genomeatlas/issues)

Genome Atlas connects chromosome-scale organization to individual nucleotides, alternative splicing, transcript isoforms, encoded proteins, gene expression, regulation and three-dimensional chromatin organization. The primary reference is **T2T-CHM13v2.0**, annotated by NCBI RefSeq.

The project emphasizes continuous genome exploration and the relationship between transcript architecture and protein sequence.

## Features

- **Genome navigation:** Search by gene, identifier or genomic coordinates. Zoom from the chromosome catalog to individual bases, with cytobands, GC composition, strand-aware annotations and continuous panning.
- **Alternative splicing:** Explore exon organization, CDS, UTRs, retained introns, splice junctions, alternative donor and acceptor sites, exon skipping and supporting transcript accessions.
- **DNA and protein sequence:** Inspect both DNA strands, six-frame genomic translation and transcript-specific spliced CDS translation. Select and copy sequences, compare protein isoforms, inspect mapped domains and export FASTA.
- **Gene sets and sequence collection:** Create color-coded gene sets, import/export gene lists and collect DNA or protein sequences in a multi-FASTA basket.
- **Genomic tracks (experimental):** Browse synchronized UCSC signal and interval tracks, import local BED, bedGraph, GFF/GTF, WIG, VCF and supported peak files, and scan RNA-binding protein motifs or imported MEME motifs.
- **3D nucleus:** Explore a reconstructed single-cell genome, isolate chromosomes, visualize gene positions and examine spatial neighborhoods or compare gene distances. Local 3DG model loading is also supported.

## Gene information

The gene drawer connects genomic position with molecular annotation:

| View | Information |
| --- | --- |
| Overview | Gene identity, function, external references and available disease or pathway context |
| Isoforms | Transcript architecture and exon inclusion comparisons |
| Protein | CDS translations, isoform alignments, available UniProt domains and sequence export |
| Expression | Gene and transcript expression, including tissue, cell-type and developmental context where available |
| Regulation | UTRs, microRNA sites, upstream ORFs and alternative polyadenylation |
| Sequence | Genomic and transcript-associated sequences, repeats and CpG annotations |
| In 3D | Gene position and neighborhood in a reconstructed nucleus |

## Reference genome

| Property | Value |
| --- | --- |
| Assembly | [T2T-CHM13v2.0 (GCF_009914755.1)](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_009914755.1/) |
| Annotation | NCBI RefSeq RS_2026_11 |
| Chromosomes | 1–22, X and Y |
| Annotation records | 58,646 genes; 184,875 transcripts; 2,148,238 exons; 1,683,055 CDS features |
| Coordinates | 1-based inclusive display; 0-based half-open internally |

See the [reference manifest](data/t2t-chm13v2/manifest.json) for asset formats and annotation counts. The reference catalog is not a diploid karyotype; its Y chromosome is derived from HG002. The counts represent annotation records, not experimentally verified expressed isoforms or proteins.

The top DNA strand is the reference forward strand; the bottom is its complement. The coding strand depends on the gene's transcriptional orientation.

## Data sources

Genome Atlas combines a local reference catalog with remote data retrieved in the browser. Each source retains its own release, assembly and biological interpretation.

| Source | Role in the application |
| --- | --- |
| [NCBI RefSeq / Datasets](https://www.ncbi.nlm.nih.gov/datasets/) | Bundled gene and transcript features, reference sequence preparation; NCBI Gene summaries and links. |
| [UCSC Genome Browser](https://genome.ucsc.edu/) | Track catalog, regional annotations, signal records and reference-sequence requests for additional assemblies and mapping. |
| [HGNC](https://www.genenames.org/) | Gene symbols, identifiers, cross-references and gene-group information. |
| [Ensembl](https://www.ensembl.org/) and [MyGene.info](https://mygene.info/) | Gene identity and annotation retrieval, comparative isoform mapping and lookup of positions in other assemblies. |
| [UniProt](https://www.uniprot.org/) | Available protein annotations, functional descriptions, sequences and domains. |
| [GTEx](https://gtexportal.org/) | GTEx v8 gene/transcript expression (GRCh38/GENCODE v26 identifier mapping); additional configured single-nucleus expression requests. |
| [Human Protein Atlas](https://www.proteinatlas.org/) | Available gene-associated protein atlas information. |
| [Open Targets](https://platform.opentargets.org/) | Retrieved gene–disease, pathway and drug-related context. |
| [Tabula Sapiens](https://cells.ucsc.edu/?ds=tabula-sapiens+all) | Cell-type expression data via UCSC. |
| [Expression Atlas](https://www.ebi.ac.uk/gxa/home) and [Allen Brain Atlas](https://portal.brain-map.org/) | Configured developmental and brain expression queries. |
| [TargetScan 7.2](https://www.targetscan.org/vert_72/) | Predicted microRNA target sites/families, obtained using UCSC hg19 data. |
| [miRTarBase](https://mirtarbase.cuhk.edu.cn/) and [miRBase](https://www.mirbase.org/) | Reported microRNA–gene associations (2017 library through Enrichr), mature sequences and hairpin information (miRBase 22). |
| [PolyA_DB](https://exon.apps.wistar.org/polya_db/v4/hub/hub.txt) | Polyadenylation records accessed through a UCSC hub for hg38. |
| Bundled motif, initiation-context and IRES libraries | Sequence-based regulatory exploration; includes RBP consensus motifs, start-context data associated with Noderer et al. (2014), and IRES-related sequences associated with Weingarten-Gabbay et al. (2016) and Rfam references. |
| [NCBI GEO GSM3314363](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSM3314363) | Bundled Dip-C reconstruction. |

Primary literature for the translation-initiation and ribosome-entry resources: [Noderer et al., 2014](https://doi.org/10.15252/msb.20145136) and [Weingarten-Gabbay et al., 2016](https://doi.org/10.1126/science.aad4939).

## Quick controls

| Action | Input |
| --- | --- |
| Pan / zoom | Drag / scroll |
| Zoom to a gene or exon | Double-click |
| Select a feature or sequence range | Click / drag on sequence |
| Marquee selection | Right-drag |
| Add to selection | Shift + click or Shift + right-drag |
| Copy DNA or protein | Ctrl/Cmd + C |
| Copy top strand | Shift + C |
| Copy bottom strand (5′ → 3′) | Ctrl/Cmd + Shift + C |
| Search / tracks / help | / · T · ? |

Joint DNA/protein selections can be copied together, separated by a blank line. Standard copy defaults to the top strand for DNA-only selections and the coding strand for joint DNA/protein selections. See in-app Help or [shortcut definitions](src/shortcuts.js) for the complete controls. In 3D, drag to rotate, Shift + drag to pan and scroll to zoom.

## Contributing

Genome Atlas is independently developed by [Paul Fernandez](https://github.com/paul-fernandez). Bug reports and scientific or technical feedback can be submitted through [GitHub Issues](https://github.com/paul-fernandez/genomeatlas/issues).

For annotation or rendering discrepancies, report the gene, assembly, coordinates, transcript accession, strand and expected behavior through [GitHub Issues](https://github.com/paul-fernandez/genomeatlas/issues).

## License and attribution

Genome Atlas is a freely accessible, open-source scientific project licensed under the [GNU Affero General Public License v3.0 (AGPLv3)](LICENSE). Redistribution and modification are welcome under the license; modified network-accessible versions must offer corresponding source code to their users.

The Genome Atlas name, logo and official branding are reserved. Independent implementations must not misrepresent themselves as the official project. Third-party datasets remain subject to their respective licensing and attribution requirements.

Copyright © 2026–2027 Paul Fernandez.
