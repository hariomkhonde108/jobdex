// Pure types and logic for the live-openings pilot. No Node or React imports so it can be
// used by server components, client components and node:test.

export type IndiaMatch = "bengaluru" | "india" | "remote_india" | "remote_unclear";

export type Posting = {
  employer: string;
  board_token: string;
  posting_id: string;
  title: string | null;
  published_location: string | null;
  eligibility: string | null;
  eligibility_source: string | null;
  india_match: IndiaMatch;
  software_internship: boolean;
  application_url: string | null;
  first_published: string | null;
  updated_at: string | null;
  last_checked_at: string;
  source: string;
};

export type Board = {
  employer: string;
  board_token: string;
  career_url: string;
  last_attempt_at: string;
  status: "ok" | "failed";
  http_status: number | null;
  error: string | null;
  last_success_at: string | null;
  total_openings: number | null;
  india_or_remote_kept: number | null;
};

export type LiveSource = { provider: string; name: string; endpoint: string; documentation: string; board_selection: string; scope: string };

export type LiveFile = { source: LiveSource; generated_at: string; boards: Board[]; postings: Posting[] };

export type LiveData = { sources: LiveSource[]; generatedAt: string | null; boards: Board[]; postings: Posting[] };

/**
 * Merge importer outputs. Per board, the file with the most recent check attempt wins and
 * supplies both the board status and that board's postings, so a closed posting in a newer
 * run is never resurrected from an older file.
 */
export function mergeLiveFiles(files: LiveFile[]): LiveData {
  // Board tokens are only unique within one applicant tracking system, so keys include it.
  const winner = new Map<string, { board: Board; file: LiveFile }>();
  for (const file of files) {
    for (const board of file.boards) {
      const key = `${file.source.provider}\u0000${board.board_token}`;
      const current = winner.get(key);
      if (!current || board.last_attempt_at > current.board.last_attempt_at) winner.set(key, { board, file });
    }
  }
  const postings = new Map<string, Posting>();
  for (const { board, file } of winner.values()) {
    for (const posting of file.postings) {
      if (posting.board_token !== board.board_token) continue;
      postings.set(`${file.source.provider}\u0000${posting.board_token}\u0000${posting.posting_id}`, posting);
    }
  }
  const sources = [...new Map(files.map((file) => [file.source.board_selection, file.source])).values()];
  const generatedAt = files.map((file) => file.generated_at).sort().at(-1) ?? null;
  return {
    sources, generatedAt,
    boards: [...winner.values()].map(({ board }) => board).sort((a, b) => a.board_token.localeCompare(b.board_token)),
    postings: [...postings.values()].sort((a, b) =>
      a.employer.localeCompare(b.employer, "en", { sensitivity: "base" }) || (a.title ?? "").localeCompare(b.title ?? "")),
  };
}

export type RoleScope = "software-internship" | "internship" | "all";
export type PlaceScope = "bengaluru-or-remote-india" | "bengaluru" | "remote_india" | "india" | "remote_unclear";

export const INTERNSHIP = /\b(intern|interns|internship|internships|co-?op)\b/i;

export const roleLabels: Record<RoleScope, string> = {
  "software-internship": "Software internships",
  internship: "All internships",
  all: "All roles",
};

export const placeLabels: Record<PlaceScope, string> = {
  "bengaluru-or-remote-india": "Bengaluru or remote from India",
  bengaluru: "Bengaluru",
  remote_india: "Remote, open to India",
  india: "Anywhere in India (incl. remote from India)",
  remote_unclear: "Remote, India eligibility unclear",
};

export function matchesRole(posting: Posting, role: RoleScope): boolean {
  if (role === "software-internship") return posting.software_internship;
  if (role === "internship") return INTERNSHIP.test(posting.title ?? "");
  return true;
}

/** Location filters use only the posting's own published location and eligibility. */
export function matchesPlace(posting: Posting, place: PlaceScope): boolean {
  switch (place) {
    case "bengaluru-or-remote-india": return posting.india_match === "bengaluru" || posting.india_match === "remote_india";
    case "bengaluru": return posting.india_match === "bengaluru";
    case "remote_india": return posting.india_match === "remote_india";
    case "india": return posting.india_match !== "remote_unclear";
    case "remote_unclear": return posting.india_match === "remote_unclear";
  }
}

export function filterPostings(postings: Posting[], role: RoleScope, place: PlaceScope, query: string): Posting[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return postings.filter((posting) => {
    if (!posting.application_url || !matchesRole(posting, role) || !matchesPlace(posting, place)) return false;
    if (!words.length) return true;
    const text = [posting.title, posting.employer, posting.published_location, posting.eligibility].join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export type Coverage = { checked: number; ok: number; failed: number; zeroOpenings: number; postings: number };

export function coverage(data: LiveData): Coverage {
  const ok = data.boards.filter((board) => board.status === "ok");
  return {
    checked: data.boards.length, ok: ok.length, failed: data.boards.length - ok.length,
    zeroOpenings: ok.filter((board) => board.total_openings === 0).length, postings: data.postings.length,
  };
}
