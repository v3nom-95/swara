// Node reads the data files from disk. The phone build swaps this module for one with the data built in.
import { readFileSync } from "node:fs";
const read = (f) => readFileSync(new URL(`../data/${f}`, import.meta.url), "utf8");
export const GUIDELINES = JSON.parse(read("guidelines.json"));
export const SYNTHETIC_CSV = read("synthetic.csv");
