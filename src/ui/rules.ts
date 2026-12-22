import { ANGRY_TIME } from '../sim/impostor';
import type { GameMode } from '../sim/modes';
import { RUN_TIME } from '../sim/stamina';
import { CARRY_RUN_TIME, CALL_TIME, CHILD_POINTS, POINTS_PER_SECOND, ROUND_TIME } from '../sim/petryk';
import { ROUND_ANIMALS } from '../sim/round';

/** De uitleg van elke gamemode, voor het paneel bij de voerbak. */
export const rules: Record<GameMode, readonly string[]> = {
  impostor: [
    `In een grote tuin lopen ${ROUND_ANIMALS} dieren. Sommige zijn spelers, de rest is AI.`,
    'In de schuur word je een willekeurig dier. Alleen jij weet welk.',
    'Doe de AI-dieren na: loop rond, pik en kijk om je heen. Stilstaan valt op.',
    'Klik vlak bij een dier om het aan te vallen. Een speler ligt er dan uit.',
    `Was het een AI-dier? Dan achtervolgt het je ${ANGRY_TIME} seconden, en een pik maakt je trager.`,
    `Rennen (Shift) kan ${RUN_TIME} seconden achter elkaar; daarna moet je even op adem komen. Alleen jij ziet je balkje. AI-dieren worden net zo moe, maar een boos dier niet.`,
    'De laatste speler die overblijft, wint.',
    'Ben je alleen? Dan is het een oefenronde zonder einde. Stoppen doe je met Esc.',
  ],
  petryk: [
    'Midden in de tuin ligt een slablaadje. Loop eroverheen om het te pakken.',
    `Elke seconde dat je het vasthoudt, krijg je ${POINTS_PER_SECOND} punt. Je loopt dan wel iets trager.`,
    'Heeft een ander het? Klik vlak bij die speler om het blaadje af te pakken. Niemand gaat dood.',
    `Roept het kindje "Petryk, kapustochka!"? Ren er binnen ${CALL_TIME} seconden met het blaadje heen voor ${CHILD_POINTS} extra punten. Je houdt het blaadje.`,
    `Rennen (Shift) kan ${RUN_TIME} seconden achter elkaar; daarna moet je even op adem komen. Alleen jij ziet je balkje. Met het blaadje is het na ${CARRY_RUN_TIME} seconden leeg. Afpakken geeft je een half balkje terug.`,
    'Je bent het dier dat je zelf gekozen hebt. AI-dieren lopen alleen maar rond.',
    `Na ${ROUND_TIME / 60} minuten wint de speler met de meeste punten.`,
    'Ben je alleen? Dan is het een oefenronde.',
  ],
};
