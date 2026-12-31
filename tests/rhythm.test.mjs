import assert from "node:assert/strict"; import test from "node:test";
import fs from "node:fs";
import { brainSeries, brainStages, clockTime, dailyRhythms, decodeTimes, fitRhythm } from "../src/rhythm.js";
let seed = 7; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const hours = Array.from({ length: 200 }, () => random() * 24), wave = (peak, size) => hours.map(hour => 2 ** (5 + size * Math.cos((hour - peak) * Math.PI / 12) + (random() - .5)) - 1);
test("a wave is found with its peak and size", () => { const fit = fitRhythm(wave(20.5, .7), hours); assert(Math.abs(fit.peak - 20.5) < .7, fit.peak); assert(Math.abs(fit.fold - 2 ** 1.4) < .4, fit.fold); assert(fit.p < 1e-20); });
test("noise is not a rhythm, unknown times and other orders are left out", () => {
  const times = new Map([["A", hours], ["B", hours], ["C", hours.slice(1)], ["D", hours]]), withGap = [...hours]; withGap[0] = null; times.set("B", withGap);
  const rows = dailyRhythms(new Map([["A", wave(3, 0)], ["B", wave(8, .8)], ["C", wave(8, .8)], ["D", hours.map(() => .01)]]), times);
  assert.deepEqual(rows.map(row => [row.tissue, row.rhythmic, row.donors]), [["B", true, 199], ["A", false, 200]]); assert.equal(rows[0].bins.reduce((sum, bin) => sum + bin.donors, 0), 199);
});
test("the shipped times are complete", () => { const { tissues } = JSON.parse(fs.readFileSync(new URL("../src/gtex-body-time.json", import.meta.url))); assert.equal(Object.keys(tissues).length, 46); assert.equal(decodeTimes(tissues.Liver).length, 226); assert.equal(decodeTimes(tissues.Liver)[80], null); for (const text of Object.values(tissues)) assert(decodeTimes(text).every(hour => hour === null || hour >= 0 && hour < 24)); });
test("clock times wrap", () => { assert.equal(clockTime(20.6), "20:30"); assert.equal(clockTime(23.9), "00:00"); assert.equal(clockTime(7.3), "07:30"); });
test("brain samples are grouped by region and age, back in RPKM", () => {
  const sample = (name, age, donor) => ({ structure: { name }, donor: { age, name: donor } }), out = brainSeries({ probes: [{ expression_level: ["1", "3", "2", null] }], samples: [sample("dorsolateral prefrontal cortex", "8 pcw", "a"), sample("primary visual cortex", "9 pcw", "b"), sample("cerebellar cortex", "40 yrs", "c"), sample("striatum", "8 yrs", "c")] });
  const by = name => out.find(item => item.name === name); assert.equal(by("Cerebral cortex").values[0], 4); assert.equal(by("Cerebral cortex").donors[0], 2); assert.equal(by("Cerebellum").values.at(-1), 3); assert(by("Striatum").values.every(value => value === null)); assert.equal(brainStages.length, by("Striatum").values.length); assert.deepEqual(brainSeries({ probes: [{ expression_level: [null] }], samples: [{}] }), []);
});
