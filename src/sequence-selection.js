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

/** Genomic intervals stay ascending. Residues stay in translation order. */
export function groupSequenceMembers(members) {
  const groups = new Map();
  for (const member of members) {
    if (member.junctionOnly) continue;
    const strand = member.strand === "-" ? "-" : "+", type = member.sequenceType || "dna";
    const identity = type === "protein" ? member.transcriptId : type === "frame" ? member.frame : member.transcriptId ? `${strand}:${member.transcriptId}` : strand;
    const key = `${type}:${identity}`;
    if (!groups.has(key)) groups.set(key, { type, strand, identity, transcriptId: member.transcriptId || null, intervals: [], residues: new Map(), codons: new Map() });
    const group = groups.get(key);
    group.intervals.push(...(member.intervals || [member]));
    if (type !== "dna") for (let i = 0; i < member.sequence.length; i++) {
      const position = member.residueStart + i;
      group.residues.set(position, member.sequence[i]);
      if (member.coding) group.codons.set(position, member.coding.slice(i * 3, i * 3 + 3));
    }
  }
  return [...groups.values()].map(({ residues, codons, ...group }) => {
    const intervals = mergeSequenceIntervals(group.intervals), positions = [...residues.keys()].sort((a, b) => a - b);
    const sequence = positions.map(index => residues.get(index)).join("");
    const ranges = mergeSequenceIntervals(positions.map(start => ({ start, end: start + 1 })));
    const count = group.type === "dna" ? intervals.reduce((sum, interval) => sum + interval.end - interval.start, 0) :
      sequence.replaceAll("*", "").length;
    return { ...group, intervals, ranges, sequence, count, ...(codons.size ? { coding: positions.map(index => codons.get(index)).join("") } : {}) };
  });
}
