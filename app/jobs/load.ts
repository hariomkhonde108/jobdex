import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { mergeLiveFiles, type LiveData, type LiveFile } from "../live-jobs";

const LIVE_DIR = path.join(process.cwd(), "data", "live-jobs");

/** Reads every importer output in data/live-jobs at build time. Missing directory → empty pilot. */
export function loadLiveJobs(): LiveData {
  let names: string[] = [];
  try {
    names = readdirSync(LIVE_DIR).filter((name) => name.endsWith(".json"));
  } catch {
    return mergeLiveFiles([]);
  }
  const files = names.flatMap((name) => {
    try {
      const file = JSON.parse(readFileSync(path.join(LIVE_DIR, name), "utf8")) as LiveFile;
      return Array.isArray(file.boards) && Array.isArray(file.postings) ? [file] : [];
    } catch {
      return [];
    }
  });
  return mergeLiveFiles(files);
}
