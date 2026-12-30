import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
const [base, candidate, dir, n = "4"] = process.argv.slice(2);
if (!base || !candidate || !dir) throw Error("Provide baseline, candidate and output directory");
const pairs = Number(n), files = { base: path.resolve(base), candidate: path.resolve(candidate) }, seeds = (process.env.PAIRED_SEEDS ?? "dongfeng,731,42,1998").split(",");
if (!Number.isInteger(pairs) || pairs < 1) throw Error("pairs must be positive");
if (!seeds.length || new Set(seeds).size !== seeds.length || seeds.some(seed => !/^(dongfeng|\d+)$/.test(seed))) {
  throw Error("Invalid paired seed inventory");
}
mkdirSync(dir, { recursive: true });
if (existsSync(path.join(dir, "paired.json"))) throw Error("Output directory already contains a paired manifest");
const hash = (f) => createHash("sha256").update(readFileSync(f)).digest("hex");
const manifest = {
  created: new Date().toISOString(), pairs, seeds,
  instrumented: process.env.GPU_TIMING === "1" || process.env.PRACTICAL_COUNTS === "1",
  zPassComparison: process.env.PAIR_ZPASS === "1", files,
  hashes: { base: hash(files.base), candidate: hash(files.candidate) }, runs: [],
};
const save = () => writeFileSync(path.join(dir, "paired.json"), JSON.stringify(manifest, null, 2) + "\n");
const canonicalReferences = new Map();
for (let pair = 0; pair < pairs; pair++) for (const seed of seeds) {
  const reverse = (pair % 2 === 1) !== (process.env.REVERSE_FIRST === "1");
  const order = reverse ? ["candidate", "base"] : ["base", "candidate"];
  let reference = canonicalReferences.get(seed) ?? null;
  for (const version of order) {
    const out = path.resolve(dir, `${pair}-${seed}-${version}.json`);
    if (existsSync(out)) throw Error(`Refusing stale output: ${out}`);
    const env = { ...process.env, SEEDS: seed };
    if (reference) env.REFERENCE = reference;
    if (process.env.PAIR_ZPASS === "1") env.PCG_ZPASS = version === "base" ? "on" : "off";
    let code;
    try {
      code = await new Promise((resolve, reject) => {
        const p = spawn(process.execPath,
          ["tests/perf/pcg-browser.mjs", files[version], out, "1"], { env, stdio: "inherit" });
        p.on("error", reject);
        p.on("exit", resolve);
      });
    } catch (error) {
      manifest.runs.push({ pair, seed, version, out, code: null, spawnError: String(error), raw: null });
      save();
      throw error;
    }
    let raw = null;
    try {
      raw = JSON.parse(readFileSync(out));
    } catch {
    }
    manifest.runs.push({ pair, seed, version, out, code, raw });
    save();
    if (code !== 0 || !raw?.runs?.length || raw.runs.some((x) => x.error)) throw Error(`Failed ${pair} ${seed} ${version}; raw retained at ${out}`);
    if (!reference) {
      reference = out;
      canonicalReferences.set(seed, out);
    }
  }
}
console.log("Saved paired raw data:", path.join(dir, "paired.json"));
