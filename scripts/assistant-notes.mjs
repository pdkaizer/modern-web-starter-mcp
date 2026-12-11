// The starter ships the same notes for AI assistants twice: CLAUDE.md (Claude Code) and
// AGENTS.md (Codex and others). Only the first three lines differ (the title and who the file
// is for); everything after must match, or one set of assistants gets out-of-date conventions.
// Used by build-data.mjs; kept separate so it can be tested without running the build.

export const HEADER_LINES = 3;

/**
 * Where AGENTS.md stops matching CLAUDE.md after the header, or null when they match.
 * Line numbers are 1-based, as an editor shows them.
 */
export function assistantNotesMismatch(claude, agents) {
  const a = claude.replace(/\r\n/g, '\n').split('\n').slice(HEADER_LINES);
  const b = agents.replace(/\r\n/g, '\n').split('\n').slice(HEADER_LINES);
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    if (a[i] !== b[i]) {
      return { line: i + HEADER_LINES + 1, claude: a[i] ?? '(end of file)', agents: b[i] ?? '(end of file)' };
    }
  }
  return null;
}
