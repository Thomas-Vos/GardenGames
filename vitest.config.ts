import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Sommige tests spelen minuten van het spel na. Op de computers van GitHub duurt dat een stuk langer dan thuis.
  test: { testTimeout: 60_000 },
});
