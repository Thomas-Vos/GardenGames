import { ARROW_AFTER, FIGHTERS, FIGHT_TIME, HEARTS, REFILL_PACE, SAFE_TIME, START_SAFE_TIME } from '../sim/freeForAll';
import { HIDER_RUN_TIME, HIDE_TIME, OUTSIDE_TIME, PRACTICE_ANIMALS, SEEKER_RUN_TIME, SEEK_TIME } from '../sim/hide';
import { ANGRY_TIME } from '../sim/impostor';
import type { GameMode } from '../sim/modes';
import { REFILL, RUN_TIME } from '../sim/stamina';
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
  ffa: [
    'Ieder voor zich. Je hebt één leven, en wie als laatste overblijft, wint.',
    `Je begint met ${HEARTS} harten. Elke treffer kost er een, en harten komen niet terug.`,
    'Klik vlak bij een ander om die te raken. Blijf niet staan: na een pik ben je zelf een makkelijk doel.',
    `Wie geraakt is, knippert en kan ${SAFE_TIME} seconde niet nog eens geraakt worden. De eerste ${START_SAFE_TIME} seconden is niemand te raken.`,
    `Je bent het dier dat je zelf gekozen hebt. AI-dieren vechten mee tot er ${FIGHTERS} vechters zijn. Bij hen staat AI voor de naam.`,
    `Rennen (Shift) kan ${RUN_TIME} seconden achter elkaar, ook voor AI-dieren. Een leeg balkje is pas na ${REFILL.walking / REFILL_PACE} seconden lopen of ${REFILL.standing / REFILL_PACE} seconden stilstaan weer vol. Alleen jij ziet je balkje.`,
    `Na ${ARROW_AFTER / 60} minuut wijst een pijl naar je dichtstbijzijnde tegenstander. Verstoppen helpt dan niet meer.`,
    `Na ${FIGHT_TIME / 60} minuten wint wie de meeste harten heeft. Is dat gelijk, dan tellen de treffers.`,
    'Liggen alle spelers eruit, dan winnen de AI-dieren.',
    `Ben je alleen? Dan vecht je in een oefenronde tegen ${FIGHTERS - 1} AI-dieren.`,
  ],
  hide: [
    'Iedereen begint op het kleed. Eén speler is de zoeker. Wie dat is, wisselt elke ronde.',
    `De anderen rennen het huis in en verstoppen zich. Daar hebben ze ${HIDE_TIME} seconden voor. De zoeker ziet dan niets.`,
    'De binnendeur is open: er is een hal, een woonkamer, een slaapkamer en een badkamer. Kruip onder, achter, in of boven op iets.',
    'Ben je te laat binnen? Dan kom je op een willekeurige vrije verstopplek terecht.',
    `Daarna heeft de zoeker ${SEEK_TIME / 60} minuten. Klik vlak bij een dier om het te vinden. Door een muur heen lukt dat niet.`,
    `Verstoppers mogen van plek wisselen, maar blijven binnen. Wie langer dan ${OUTSIDE_TIME} seconden buiten is, ligt eruit.`,
    `Rennen (Shift) kan de zoeker ${SEEKER_RUN_TIME} seconden achter elkaar en een verstopper ${HIDER_RUN_TIME}; daarna moet je even op adem komen. Alleen jij ziet je balkje.`,
    'Is iedereen gevonden, dan wint de zoeker. Zit er na de tijd nog iemand verstopt, dan winnen de overgebleven verstoppers.',
    `Ben je alleen? Dan zoek jij in een oefenronde ${PRACTICE_ANIMALS} AI-dieren.`,
  ],
};
