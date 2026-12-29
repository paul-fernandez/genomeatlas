// Candidate loci require exact transcript evidence: distinct first exons followed
// by at least two identical downstream exons on the same strand.
export function discoverSharedLoci(features, genesById) {
  const transcripts = new Map(), chains = new Map();
  for (const f of features) {
    if (f[0] !== "e" || !f[4] || !["+", "-"].includes(f[7])) continue;
    const key = f[3] + ":" + f[4];
    if (!transcripts.has(key)) transcripts.set(key, []);
    transcripts.get(key).push(f);
  }
  for (const exons of transcripts.values()) {
    const strand = exons[0][7];
    exons.sort((a, b) => strand === "+" ? a[1] - b[1] : b[1] - a[1]);
    if (exons.length < 3) continue;
    const key = strand + ":" + exons.slice(1).map(e => e[1] + "-" + e[2]).join(",");
    if (!chains.has(key)) chains.set(key, []);
    chains.get(key).push(exons);
  }
  const found = [];
  for (const paths of chains.values()) {
    const first = paths.map(path => path[0]);
    if (new Set(first.map(e => e[3])).size < 2) continue;
    const distinct = first.some(a => first.some(b => a[3] !== b[3] && (a[2] <= b[1] || b[2] <= a[1])));
    if (!distinct) continue;
    const members = [...new Set(first.map(e => e[3]))].map(id => genesById.get(String(id).toLowerCase())).filter(Boolean);
    if (members.length < 2) continue;
    found.push({ members, paths });
  }
  found.sort((a, b) => b.members.length - a.members.length || b.paths.length - a.paths.length);
  const assigned = new Set();
  return found.filter(({ members }) => {
    if (members.some(g => assigned.has(g[5]))) return false;
    members.forEach(g => assigned.add(g[5]));
    return true;
  });
}
