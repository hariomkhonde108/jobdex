import assert from "node:assert/strict";
import { test } from "node:test";
import { coverage, filterPostings, mergeLiveFiles } from "../app/live-jobs.ts";

const posting = (token, id, title, india_match, extra = {}) => ({
  employer: token, board_token: token, posting_id: id, title, published_location: "Bengaluru, India",
  eligibility: null, eligibility_source: null, india_match, software_internship: /software/i.test(title),
  application_url: `https://job-boards.greenhouse.io/${token}/jobs/${id}`, first_published: null, updated_at: null,
  last_checked_at: "2026-12-03T00:00:00Z", source: "greenhouse", ...extra,
});
const board = (token, at, extra = {}) => ({
  employer: token, board_token: token, career_url: `https://job-boards.greenhouse.io/${token}`, last_attempt_at: at,
  status: "ok", http_status: 200, error: null, last_success_at: at, total_openings: 1, india_or_remote_kept: 1, ...extra,
});
const source = (selection) => ({ provider: "greenhouse", name: "Greenhouse", endpoint: "", documentation: "", board_selection: selection, scope: "" });

test("newest check per board wins, so closed postings are not resurrected", () => {
  const old = { source: source("india"), generated_at: "2026-12-01", boards: [board("a", "2026-12-01")],
    postings: [posting("a", "1", "Software Intern", "bengaluru")] };
  const fresh = { source: source("all"), generated_at: "2026-12-03", boards: [board("a", "2026-12-03", { total_openings: 0, india_or_remote_kept: 0 })], postings: [] };
  const merged = mergeLiveFiles([old, fresh]);
  assert.equal(merged.postings.length, 0);
  assert.equal(coverage(merged).zeroOpenings, 1);
  assert.equal(merged.sources.length, 2);
});

test("a failed board is counted as failed, never as zero openings", () => {
  const file = { source: source("india"), generated_at: "x", postings: [],
    boards: [board("gone", "2026-12-03", { status: "failed", error: "HTTP 404", total_openings: null, last_success_at: null })] };
  assert.deepEqual(coverage(mergeLiveFiles([file])), { checked: 1, ok: 0, failed: 1, zeroOpenings: 0, postings: 0 });
});

test("default pilot view uses posting location and excludes unclear remote roles", () => {
  const postings = [
    posting("a", "1", "Software Engineering Intern", "bengaluru"),
    posting("b", "2", "Software Intern", "remote_india", { published_location: "Remote - India" }),
    posting("c", "3", "Software Intern", "remote_unclear", { published_location: "Remote" }),
    posting("d", "4", "Software Intern", "india", { published_location: "Pune, India" }),
    posting("e", "5", "Marketing Intern", "bengaluru"),
    posting("f", "6", "Software Intern", "bengaluru", { application_url: null }),
  ];
  assert.deepEqual(filterPostings(postings, "software-internship", "bengaluru-or-remote-india", "").map((p) => p.posting_id), ["1", "2"]);
  assert.deepEqual(filterPostings(postings, "software-internship", "remote_unclear", "").map((p) => p.posting_id), ["3"]);
  assert.deepEqual(filterPostings(postings, "internship", "bengaluru", "").map((p) => p.posting_id), ["1", "5"]);
  assert.equal(filterPostings(postings, "software-internship", "india", "").length, 3);
});
