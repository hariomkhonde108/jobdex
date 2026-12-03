// Fails when the built directory shrinks unexpectedly. Run after `npm run build`.
//   node scripts/check_directory_count.mjs           check against data/directory-count.json
//   node scripts/check_directory_count.mjs --update  record the current count (commit the change
//                                                    with a note explaining any removals)
import { readFileSync, writeFileSync } from "node:fs";

const BUILT = ".next/server/app/api/directory.body";
const BASELINE = "data/directory-count.json";
const TOLERANCE = 0.01;

let count;
try {
  count = JSON.parse(readFileSync(BUILT, "utf8")).length;
} catch {
  console.error(`Cannot read ${BUILT}. Run npm run build first.`);
  process.exit(1);
}
if (process.argv.includes("--update")) {
  writeFileSync(BASELINE, JSON.stringify({ companies: count }, null, 2) + "\n");
  console.log(`Recorded ${count} companies in ${BASELINE}.`);
  process.exit(0);
}
const baseline = JSON.parse(readFileSync(BASELINE, "utf8")).companies;
const floor = Math.floor(baseline * (1 - TOLERANCE));
console.log(`Directory: ${count} companies (baseline ${baseline}, minimum ${floor}).`);
if (count < floor) {
  console.error("The directory shrank by more than 1%. If removals are intended, run with --update and explain them in the pull request.");
  process.exit(1);
}
