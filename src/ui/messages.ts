import type { JoinProblem } from '../net/guestRoom';
import { CODE_LENGTH } from '../net/code';
import type { Trip } from '../net/travel';

/** Wat de speler ziet als meedoen niet lukt of als een tuin wegvalt. */
export const problems: Record<JoinProblem, string> = {
  'bad-code': `Dat is geen kamercode. Een code heeft ${CODE_LENGTH} letters en cijfers, zonder 0, O, 1, I of L.`,
  'own-code': 'Dat is de code van je eigen tuin. Vul de code van een vriend in.',
  'not-found': 'Er is geen tuin met deze code. Controleer de code en vraag of je vriend het spel open heeft.',
  offline: 'Geen verbinding met de PeerJS-server. Controleer je internet en probeer het zo opnieuw.',
  failed: 'De tuin bestaat, maar verbinden lukt niet. Probeer het opnieuw of gebruik een ander netwerk.',
  lost: 'De verbinding met de host is weggevallen. Je bent terug in je eigen tuin.',
  version: 'Jullie hebben een andere versie van het spel. Ververs allebei de pagina voor de nieuwste.',
  full: 'Deze tuin is vol.',
  started: 'In deze tuin is het spel al begonnen. Probeer het straks opnieuw.',
  'host-away': 'Deze speler is op bezoek in een andere tuin. Vraag de code van die tuin.',
  'host-gone': 'De host is weg. Je bent terug in je eigen tuin.',
  'host-stopped': 'De host heeft zijn tuin gesloten. Je bent terug in je eigen tuin.',
  removed: 'De host heeft je uit de tuin gezet.',
  'not-open': 'Deze tuin staat niet meer open. Kies een andere.',
  replaced: 'Je bent opnieuw binnengekomen in deze tuin.',
};

export const BAD_INVITE = 'Deze uitnodiging klopt niet. Vraag je vriend om een nieuwe link.';

/** Waarom je niet aankwam. Je staat dan al in je eigen tuin. */
export function tripProblem(problem: JoinProblem, { kind, host }: Trip): string {
  if (problem === 'own-code') return 'Dit is de link naar je eigen tuin. Stuur hem naar een vriend.';
  if (problem === 'offline') return `${problems.offline} Je bent in je eigen tuin.`;
  if (problem === 'not-found' && kind === 'invite') return 'De tuin van deze uitnodiging is nu niet open. Vraag of je vriend het spel open heeft. Je bent in je eigen tuin.';
  if (kind !== 'invite' && ['not-found', 'failed', 'lost', 'host-gone'].includes(problem)) return `${host ?? 'De host'} is niet teruggekomen. Je bent in je eigen tuin.`;
  return problems[problem];
}

export const SEARCHING = { title: 'Op zoek naar een open tuin…', note: 'Je vliegt er zo vanzelf heen.' };

/** Wat er in beeld staat zolang je onderweg bent. */
export function tripText({ kind, host }: Trip): { title: string; note: string } {
  if (kind === 'invite') return { title: `Op weg naar ${host ? `de tuin van ${host}` : 'de tuin van je vriend'}…`, note: 'Je vliegt er zo vanzelf heen.' };
  if (kind === 'return') return { title: `Terug naar de tuin van ${host ?? 'je vriend'}…`, note: 'Je vliegt er zo vanzelf heen.' };
  return { title: 'De host is even weg', note: `Is ${host ?? 'de host'} terug, dan vlieg je er vanzelf weer heen.` };
}
