// The build's check that the starter's AGENTS.md matches its CLAUDE.md after the header.
// Run with `npm test`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assistantNotesMismatch } from '../scripts/assistant-notes.mjs';

const CLAUDE = '# CLAUDE.md\n\nFor Claude Code and others.\nRead it first.\n\n## Tokens\n- `--accent-*`\n';
const AGENTS = '# AGENTS.md\n\nFor Codex and others.\nRead it first.\n\n## Tokens\n- `--accent-*`\n';

test('different headers with the same notes match', () => {
  assert.equal(assistantNotesMismatch(CLAUDE, AGENTS), null);
  assert.equal(assistantNotesMismatch(CLAUDE, AGENTS.replace(/\n/g, '\r\n')), null, 'Windows line endings are fine');
});

test('a changed, missing or extra line after the header is reported with its line number', () => {
  assert.deepEqual(assistantNotesMismatch(CLAUDE, AGENTS.replace('`--accent-*`', '`--accent-*`, `--accent-2-*`')),
    { line: 7, claude: '- `--accent-*`', agents: '- `--accent-*`, `--accent-2-*`' });
  assert.deepEqual(assistantNotesMismatch(CLAUDE + '- `--focus-ring`\n', AGENTS),
    { line: 8, claude: '- `--focus-ring`', agents: '' });
  assert.equal(assistantNotesMismatch(CLAUDE, AGENTS + 'extra\n').agents, 'extra');
  assert.equal(assistantNotesMismatch(CLAUDE, AGENTS.replace('Read it first.', 'Read it.')).line, 4, 'line 4 is not header');
});

test('the template ships matching CLAUDE.md and AGENTS.md', () => {
  assert.equal(assistantNotesMismatch(readFileSync('template/CLAUDE.md', 'utf8'), readFileSync('template/AGENTS.md', 'utf8')), null);
});
