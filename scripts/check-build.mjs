// Post-build gate (run by `npm run build`). See check-build-lib.mjs.
import { checkDist } from "./check-build-lib.mjs";

const dist = new URL("../dist/", import.meta.url).pathname;
const problems = checkDist(dist);
if (problems.length) {
  console.error(`check-build: ${problems.length} problem(s)\n` + problems.join("\n"));
  process.exit(1);
}
console.log("check-build: all internal links resolve, no KaTeX errors");
