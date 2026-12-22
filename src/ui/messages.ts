import type { JoinProblem } from '../net/guestRoom';
import { CODE_LENGTH } from '../net/code';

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
  'host-stopped': 'De host heeft zijn tuin gesloten. Je bent terug in je eigen tuin.',
};
