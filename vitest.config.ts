import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Sommige tests spelen minuten van het spel na. Op de computers van GitHub duurt dat een stuk langer dan thuis.
  // Alleen de map tests/, want in .claude/worktrees/ staan soms werkkopieën van het hele spel, met dezelfde tests.
  test: { testTimeout: 60_000, include: ['tests/**/*.test.ts'] },
});
