const BASES = "TCAG";
const WINDOW = 65_536;

/** Range reader for the UCSC 2bit data produced by tools/prepare_t2t_assets.py. */
export class TwoBitRangeReader {
  constructor(index, url, { windowSize = WINDOW, maxCachedWindows = 48, fetcher = (...args) => globalThis.fetch(...args) } = {}) {
    if (index.coordinateSystem !== "0-based, half-open") throw new Error("2bit index coordinate system is unsupported");
    this.index = index;
    this.url = url;
    this.windowSize = windowSize;
    this.maxCachedWindows = maxCachedWindows;
    this.fetcher = fetcher;
    this.cache = new Map();
  }

  async fetchSequence(chromosome, start, end) {
    const name = chromosome.replace(/^chr/, ""), chr = this.index.chromosomes[name];
    if (!chr) throw new RangeError(`Unknown sequence ${chromosome}`);
    start = Math.max(0, Math.floor(start)); end = Math.min(chr.length, Math.ceil(end));
    if (end < start) throw new RangeError("Sequence interval end precedes start");
    if (end - start > 100_000) throw new RangeError("Sequence request exceeds 100 kb; request only the visible interval");
    if (start === end) return "";
    const first = Math.floor(start / this.windowSize), last = Math.floor((end - 1) / this.windowSize), chunks = [];
    for (let i = first; i <= last; i++) {
      const key = `${name}:${i}`;
      let promise = this.cache.get(key);
      if (!promise) {
        promise = this.#readWindow(chr, i * this.windowSize, Math.min(chr.length, (i + 1) * this.windowSize)).catch(error => { this.cache.delete(key); throw error; });
        this.cache.set(key, promise);
        while (this.cache.size > this.maxCachedWindows) this.cache.delete(this.cache.keys().next().value);
      } else { this.cache.delete(key); this.cache.set(key, promise); }
      chunks.push(await promise);
    }
    const joined = chunks.join(""), offset = start - first * this.windowSize;
    return joined.slice(offset, offset + end - start);
  }

  prefetch(chromosome, start, end) {
    return this.fetchSequence(chromosome, start, end).then(() => undefined).catch(() => undefined);
  }

  async #readWindow(chr, start, end) {
    const byteStart = chr.dnaOffset + Math.floor(start / 4), byteEnd = chr.dnaOffset + Math.ceil(end / 4) - 1;
    const response = await this.fetcher(this.url, { headers: { Range: `bytes=${byteStart}-${byteEnd}` } });
    if (response.status !== 206) throw new Error(`Server must support HTTP byte ranges (received ${response.status})`);
    const bytes = new Uint8Array(await response.arrayBuffer()), length = end - start, bases = new Array(length);
    const firstBaseByte = Math.floor(start / 4);
    for (let i = 0; i < length; i++) {
      const position = start + i, packed = bytes[Math.floor(position / 4) - firstBaseByte];
      bases[i] = BASES[(packed >> (6 - 2 * (position & 3))) & 3];
    }
    for (const [nStart, nLength] of chr.nBlocks || []) {
      const lo = Math.max(start, nStart), hi = Math.min(end, nStart + nLength);
      if (lo < hi) for (let i = lo - start; i < hi - start; i++) bases[i] = "N";
    }
    return bases.join("");
  }
}
