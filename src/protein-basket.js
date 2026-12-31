/** Collected protein sequences, independent of the DOM. Entries are unique per gene and sequence. */
export const basketKey = item => `${item.chromosome}:${item.geneId}|${item.sequence}`;

export function parseBasket(text) {
  try {
    const items = JSON.parse(text || "[]");
    return Array.isArray(items) ? items.filter(item => item && typeof item.gene === "string" &&
      typeof item.sequence === "string" && item.sequence && Array.isArray(item.accessions)) : [];
  } catch { return []; }
}

export function addToBasket(items, additions) {
  const byKey = new Map(items.map(item => [basketKey(item), item]));
  for (const item of additions) byKey.set(basketKey(item), item);
  return [...byKey.values()];
}

/** The first token is a full versioned accession, followed by the gene and every other identifier. */
export function proteinFastaHeader({ gene, name, accessions, sequence }) {
  const [primary, ...others] = [...new Set(accessions)];
  return [primary, gene, name, `${sequence.length} aa`, others.length ? `ids=${others.join(",")}` : ""].filter(Boolean).join(" ");
}

export const proteinFasta = items => items.map(item =>
  `>${proteinFastaHeader(item)}\n${item.sequence.match(/.{1,70}/g).join("\n")}\n`).join("");
