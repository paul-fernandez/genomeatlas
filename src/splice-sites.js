/** Annotate real transcript introns against the union of displayed exonic intervals. */
export function annotateSpliceSites(introns, blocks, strand) {
  const sites = new Map();
  const direction = strand === "-" ? -1 : 1;
  function overlappingBlocks(start, end) {
    let low = 0, high = blocks.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (blocks[mid].end < start) low = mid + 1; else high = mid;
    }
    const overlapping = [];
    for (let i = low; i < blocks.length && blocks[i].start <= end; i++) overlapping.push(blocks[i]);
    return overlapping;
  }
  function site(edge, donor, intron) {
    const key = `${edge}:${donor}`;
    if (!sites.has(key)) sites.set(key, { edge, donor, accessions: new Set(), junctions: [], label: donor ? "D" : "A" });
    const record = sites.get(key), partner = edge === intron.start ? intron.end : intron.start;
    for (const accession of intron.transcripts) record.accessions.add(accession);
    record.junctions.push({ partner, start: intron.start, end: intron.end, transcripts: intron.transcripts });
    return record;
  }

  for (const intron of introns.values()) {
    intron.donor = site(direction > 0 ? intron.start : intron.end, true, intron);
    intron.acceptor = site(direction > 0 ? intron.end : intron.start, false, intron);
    intron.excludedExons = overlappingBlocks(intron.start, intron.end).flatMap(block => {
      const start = Math.max(intron.start, block.start), end = Math.min(intron.end, block.end);
      return start < end ? [{ start, end, exonId: block.id, complete: start === block.start && end === block.end }] : [];
    });
    if (direction < 0) intron.excludedExons.reverse();
    intron.skipped = intron.excludedExons.filter(exon => exon.complete).map(exon => exon.exonId);
  }

  const ordered = [...sites.values()].sort((a, b) => a.edge - b.edge || Number(b.donor) - Number(a.donor));
  for (const record of ordered) {
    const block = overlappingBlocks(record.edge, record.edge)[0];
    if (!block) continue;
    record.exonId = block.id;
    record.internal = record.edge > block.start && record.edge < block.end;
    (record.donor ? block.donors : block.acceptors).push(record);
  }
  for (const block of blocks) {
    for (const records of [block.donors, block.acceptors]) {
      const count = records.length;
      for (const [index, record] of records.entries()) {
        record.alternative = count > 1;
        if (record.alternative) record.label += direction > 0 ? index + 1 : count - index;
      }
    }
  }
  for (const intron of introns.values()) {
    const partial = intron.excludedExons.some(exon => !exon.complete);
    intron.alternative = partial || intron.donor.alternative || intron.acceptor.alternative ||
      intron.skipped.length > 0 || intron.retained;
  }
  return ordered;
}
