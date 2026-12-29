import test from "node:test";
import assert from "node:assert/strict";
import { TwoBitRangeReader } from "../src/twobit.js";

test("range reader decodes packed bases and restores N blocks", async () => {
  const packed = Uint8Array.of(0b00011011, 0b10110000);
  let requested;
  const reader = new TwoBitRangeReader({
    coordinateSystem: "0-based, half-open",
    chromosomes: { "1": { length: 8, dnaOffset: 0, nBlocks: [[2, 2]] } }
  }, "/ref.2bit", {
    windowSize: 8,
    fetcher: async (url, options) => {
      requested = options.headers.Range;
      return new Response(packed, { status: 206 });
    },
  });

  assert.equal(await reader.fetchSequence("1", 0, 8), "TCNNAGTT");
  assert.equal(requested, "bytes=0-1");
});

test("range reader clamps to chromosome and rejects oversized requests", async () => {
  const reader = new TwoBitRangeReader({
    coordinateSystem: "0-based, half-open",
    chromosomes: { "2": { length: 8, dnaOffset: 0, nBlocks: [] } }
  }, "/ref.2bit", {
    windowSize: 8,
    fetcher: async () => new Response(Uint8Array.of(0, 0), { status: 206 }),
  });

  assert.equal(await reader.fetchSequence("2", 0, 100), "TTTTTTTT");
  assert.equal(await reader.fetchSequence("2", 0, 100_001), "TTTTTTTT");

  const longReader = new TwoBitRangeReader({
    coordinateSystem: "0-based, half-open",
    chromosomes: { "3": { length: 200_000, dnaOffset: 0, nBlocks: [] } }
  }, "/ref.2bit", {
    fetcher: async () => { throw new Error("Oversized request reached fetcher"); },
  });

  await assert.rejects(longReader.fetchSequence("3", 0, 100_001), /exceeds 100 kb/);
});
