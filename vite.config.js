import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vite';
import { readVersion } from './src/version.ts';

const git = (...args) => execFileSync('git', args, { cwd: import.meta.dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

/** Zet de versie van het spel in de pagina. Tijdens het bouwen gebeurt dat bij elke keer verversen opnieuw. */
const version = {
  name: 'versie',
  transformIndexHtml() {
    // GitHub zet CI aan. Overal anders is het je eigen kopie.
    const { text, commit } = readVersion(git, !process.env.CI);
    return [
      { tag: 'meta', injectTo: 'head', attrs: { name: 'version', content: text } },
      { tag: 'meta', injectTo: 'head', attrs: { name: 'commit', content: commit } },
    ];
  },
};

export default defineConfig({ plugins: [version] });
