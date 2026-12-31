export function mergeSequenceIntervals(intervals) {
  const sorted = intervals.slice().sort((a, b) => a.start - b.start || a.end - b.end);
  const merged = [];
  for (const { start, end } of sorted) {
    const last = merged.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else merged.push({ start, end });
  }
  return merged;
}

/** Residues read in another frame cannot be spliced into an in-frame peptide. */
export function inFrameMembers(members) {
  const inFrame = new Set(members.filter(member => member.aggregateId && !member.alternateFrame).map(member => member.aggregateId));
  return members.filter(member => !member.alternateFrame || !inFrame.has(member.aggregateId));
}

/** Genomic intervals stay ascending. Residues stay in translation order. */
export function groupSequenceMembers(members) {
  const groups = new Map();
  for (const member of inFrameMembers(members)) {
    if (member.junctionOnly) continue;
    const strand = member.strand === "-" ? "-" : "+", type = member.sequenceType || "dna";
    const identity = type === "protein" ? (member.aggregateId ? `aggregate:${member.aggregateId}` : member.transcriptId) : type === "frame" ? member.frame : member.transcriptId ? `${strand}:${member.transcriptId}` : strand;
    const key = `${type}:${identity}`;
    if (!groups.has(key)) groups.set(key, { type, strand, identity, transcriptId: member.transcriptId || null, intervals: [], residues: new Map(), codons: new Map(), aggregateId: member.aggregateId, alternatives: new Map(), pendingSlots: new Set() });
    const group = groups.get(key);
    group.intervals.push(...(member.intervals || [member]));
    if (member.aggregateId) {
      for (const { position, amino, option } of member.entries) {
        if (!group.alternatives.has(position)) group.alternatives.set(position, new Set());
        const value = option?.amino || amino;
        if (value) group.alternatives.get(position).add(value);
        else group.pendingSlots.add(position);
      }
      continue;
    }
    if (type !== "dna") for (let i = 0; i < member.sequence.length; i++) {
      const position = member.residueStart + i;
      group.residues.set(position, member.sequence[i]);
      if (member.coding) group.codons.set(position, member.coding.slice(i * 3, i * 3 + 3));
    }
  }
  const result = [...groups.values()].map(({ residues, codons, alternatives, pendingSlots, ...group }) => {
    if (group.aggregateId) {
      const direction = group.strand === "-" ? -1 : 1;
      const slots = new Set([...alternatives.keys()].sort((a, b) => direction * (a - b)));
      const choices = [...slots].map(position => {
        const known = [...alternatives.get(position)].sort();
        if (pendingSlots.has(position)) known.push("?");
        return known;
      });
      return { ...group, slots, intervals: mergeSequenceIntervals(group.intervals), ranges: [],
        count: slots.size, pending: pendingSlots.size > 0, ambiguous: choices.some(items => items.length > 1),
        sequence: choices.map(items => items.length > 1 ? `(${items.join("/")})` : items[0] || "?").join("") };
    }
    const intervals = mergeSequenceIntervals(group.intervals), positions = [...residues.keys()].sort((a, b) => a - b);
    const sequence = positions.map(index => residues.get(index)).join("");
    const ranges = mergeSequenceIntervals(positions.map(start => ({ start, end: start + 1 })));
    const count = group.type === "dna" ? intervals.reduce((sum, interval) => sum + interval.end - interval.start, 0) :
      sequence.replaceAll("*", "").length;
    return { ...group, intervals, ranges, sequence, count, ...(codons.size ? { coding: positions.map(index => codons.get(index)).join("") } : {}) };
  });
  // With nucleotides in the selection, DNA covers every bracketed base, including
  // those under selected residues. The lone far base of a split codon is left out
  // unless its exon is selected too.
  const coding = result.filter(group => group.type !== "dna").flatMap(group => group.intervals);
  if (coding.length) for (const group of result) if (group.type === "dna") {
    const own = group.intervals;
    group.intervals = mergeSequenceIntervals([...own, ...coding]).filter(({ start, end }) =>
      end - start > 1 || own.some(interval => interval.start < end && interval.end > start));
    group.count = group.intervals.reduce((sum, { start, end }) => sum + end - start, 0);
  }
  return result;
}
