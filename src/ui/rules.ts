import { HIDE_TIME, OUTSIDE_TIME, PRACTICE_ANIMALS, SEEK_TIME } from '../sim/hide';
import { ANGRY_TIME } from '../sim/impostor';
import type { GameMode } from '../sim/modes';
import { CALL_TIME, CHILD_POINTS, POINTS_PER_SECOND, ROUND_TIME } from '../sim/petryk';
import { ROUND_ANIMALS } from '../sim/round';

/** De uitleg van elke gamemode, voor het paneel bij de voerbak. */
export const rules: Record<GameMode, readonly string[]> = {
  impostor: [
    `In een grote tuin lopen ${ROUND_ANIMALS} dieren. Sommige zijn spelers, de rest is AI.`,
    'In de schuur word je een willekeurig dier. Alleen jij weet welk.',
    'Doe de AI-dieren na: loop rond, pik en kijk om je heen. Stilstaan valt op.',
    'Pik vlak bij een dier om het aan te vallen. Een speler ligt er dan uit.',
    `Was het een AI-dier? Dan achtervolgt het je ${ANGRY_TIME} seconden, en een pik maakt je trager.`,
    'De laatste speler die overblijft, wint.',
    'Ben je alleen? Dan is het een oefenronde zonder einde. Stoppen doe je in het menu.',
  ],
  petryk: [
    'Midden in de tuin ligt een slablaadje. Loop eroverheen om het te pakken.',
    `Elke seconde dat je het vasthoudt, krijg je ${POINTS_PER_SECOND} punt. Je loopt dan wel iets trager.`,
    'Heeft een ander het? Pik vlak bij die speler om het blaadje af te pakken. Niemand gaat dood.',
    `Roept het kindje "Petryk, kapustochka!"? Ren er binnen ${CALL_TIME} seconden met het blaadje heen voor ${CHILD_POINTS} extra punten. Je houdt het blaadje.`,
    'Je bent het dier dat je zelf gekozen hebt. AI-dieren lopen alleen maar rond.',
    `Na ${ROUND_TIME / 60} minuten wint de speler met de meeste punten.`,
    'Ben je alleen? Dan is het een oefenronde.',
  ],
  hide: [
    'Iedereen begint op het kleed. Eén speler is de zoeker. Wie dat is, wisselt elke ronde.',
    `De anderen rennen het huis in en verstoppen zich. Daar hebben ze ${HIDE_TIME} seconden voor. De zoeker ziet dan niets.`,
    'De binnendeur is open: er is een hal, een woonkamer, een slaapkamer en een badkamer. Kruip onder, achter, in of boven op iets.',
    'Ben je te laat binnen? Dan kom je op een willekeurige vrije verstopplek terecht.',
    `Daarna heeft de zoeker ${SEEK_TIME / 60} minuten. Pik vlak bij een dier om het te vinden. Door een muur heen lukt dat niet.`,
    `Verstoppers mogen van plek wisselen, maar blijven binnen. Wie langer dan ${OUTSIDE_TIME} seconden buiten is, ligt eruit.`,
    'Is iedereen gevonden, dan wint de zoeker. Zit er na de tijd nog iemand verstopt, dan winnen de overgebleven verstoppers.',
    `Ben je alleen? Dan zoek jij in een oefenronde ${PRACTICE_ANIMALS} AI-dieren.`,
  ],
};
