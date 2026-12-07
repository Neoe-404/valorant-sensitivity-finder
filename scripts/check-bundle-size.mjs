// Bundle-size guard for the static export.
//
// Reads the client JS emitted by `next build` into `.next/static/chunks`
// and fails when the total (or any single chunk) grows past the budget.
// Run after a build:
//
//   npm run build && npm run bundle-size
//
// Budgets (bytes, uncompressed — the numbers `next build` reports as
// "First Load JS" are derived from the same chunks):
//   - total client JS: 1_500_000  (was ~1_213_000 at Round 20; ~24% headroom)
//   - largest single chunk: 400_000 (was ~299_000; recharts is the big one)
// Raise a budget only deliberately, in the same commit that justifies the
// growth — never silently bump it to make CI green.
//
// This is intentionally a small dependency-free Node script, not
// @next/bundle-analyzer: the analyzer adds a build dependency and a second
// build pass, and this repo ships a static export to GitHub Pages. For a
//
//   npx -y @next/bundle-analyzer
//
// …with `ANALYZE=true` wrapping next.config.ts per that package's README,
// then remove it again. Or inspect the chunks directly:
//
//   du -sh .next/static/chunks/*.js | sort -h
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const CHUNKS_DIR = path.join(repoRoot, ".next", "static", "chunks");
const TOTAL_BUDGET_BYTES = 1_500_000;
const LARGEST_CHUNK_BUDGET_BYTES = 400_000;

async function collectJsFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await collectJsFiles(full)));
    else if (entry.isFile() && entry.name.endsWith(".js")) files.push(full);
  }
  return files;
}

function formatBytes(bytes) {
  return `${(bytes / 1024).toFixed(1)} KiB (${bytes.toLocaleString("en-US")} B)`;
}

let files;
try {
  files = await collectJsFiles(CHUNKS_DIR);
} catch (error) {
  if (error.code === "ENOENT") {
    console.error(`No build output found at ${CHUNKS_DIR}. Run "npm run build" first.`);
    process.exit(1);
  }
  throw error;
}

const sizes = [];
for (const file of files) {
  sizes.push({ file: path.relative(CHUNKS_DIR, file), bytes: (await stat(file)).size });
}
sizes.sort((a, b) => b.bytes - a.bytes);
const total = sizes.reduce((sum, entry) => sum + entry.bytes, 0);
const largest = sizes[0];

for (const entry of sizes.slice(0, 5)) {
  console.log(`  ${formatBytes(entry.bytes).padStart(22)}  ${entry.file}`);
}
console.log(`  ${"—".repeat(22)}  ${sizes.length} chunks`);
console.log(`  ${formatBytes(total).padStart(22)}  total client JS`);
console.log("");
console.log(
  `Budgets: total ≤ ${formatBytes(TOTAL_BUDGET_BYTES)}, largest chunk ≤ ${formatBytes(LARGEST_CHUNK_BUDGET_BYTES)}`,
);

const failures = [];
if (total > TOTAL_BUDGET_BYTES) {
  failures.push(
    `total client JS ${formatBytes(total)} exceeds budget ${formatBytes(TOTAL_BUDGET_BYTES)}`,
  );
}
if (largest && largest.bytes > LARGEST_CHUNK_BUDGET_BYTES) {
  failures.push(
    `largest chunk ${largest.file} (${formatBytes(largest.bytes)}) exceeds budget ${formatBytes(LARGEST_CHUNK_BUDGET_BYTES)}`,
  );
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`FAIL: ${failure}`);
  process.exit(1);
}
console.log("PASS: bundle size within budget.");
