import { gardensOrNone } from './gardenWatch';
import type { GuestRoom } from './guestRoom';
import { bestGardens, worthMoving, type OpenGarden } from './openGardens';

/** Zoveel tuinen proberen we, voordat we je eigen tuin openzetten. */
const TRIES = 3;

export interface Search {
  ask(): Promise<OpenGarden[]>;
  visit(garden: OpenGarden): Promise<GuestRoom>;
  /** De code van je eigen open tuin, als die er is. */
  ownCode: string | null;
  /** Onwaar zodra je niet meer wilt. */
  wanted(): boolean;
}

export interface Found {
  room: GuestRoom;
  garden: OpenGarden;
}

/** Snel spelen: zoekt de beste open tuin en gaat er binnen. Null als dat nergens lukt. */
export async function findGarden(search: Search): Promise<Found | null> {
  const gardens = await gardensOrNone(search.ask).catch(() => []);
  return enterFirst(search, bestGardens(gardens, search.ownCode).slice(0, TRIES));
}

/** Voor wie alleen in zijn open tuin staat te wachten: is er ergens anders wel iemand? */
export async function findCompany(search: Search & { ownCode: string }): Promise<Found | null> {
  const gardens = await gardensOrNone(search.ask).catch(() => []);
  const garden = worthMoving(gardens, search.ownCode);
  return enterFirst(search, garden ? [garden] : []);
}

/** Een tuin op de lijst kan net vol of weg zijn, of nooit hebben bestaan. Dan gewoon de volgende. */
async function enterFirst(search: Search, gardens: OpenGarden[]): Promise<Found | null> {
  for (const garden of gardens) {
    if (!search.wanted()) return null;
    const room = await search.visit(garden).catch(() => null);
    if (!room) continue;
    if (search.wanted()) return { room, garden };
    room.leave();
    return null;
  }
  return null;
}
