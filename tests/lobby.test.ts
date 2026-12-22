import { describe, expect, it } from 'vitest';
import { COUNTDOWN_SECONDS, Lobby, MAX_NAME_LENGTH, cleanName, shouldRush } from '../src/sim/lobby';

function lobbyWith(...names: string[]): Lobby {
  const lobby = new Lobby(0, names[0]!);
  names.slice(1).forEach((name, i) => lobby.add(i + 1, name));
  return lobby;
}

describe('klaar en aftellen', () => {
  it('kan ook met één speler, om te oefenen', () => {
    const lobby = lobbyWith('Thomas');
    expect(lobby.state().phase).toBe('garden');
    lobby.setReady(0, true);
    expect(lobby.state().phase).toBe('countdown');
  });

  it('begint geen oefenronde als je alleen overblijft', () => {
    const lobby = lobbyWith('Thomas', 'Sander');
    lobby.setReady(0, true);
    lobby.remove(1);
    expect(lobby.state()).toMatchObject({ phase: 'garden', players: [{ ready: false }] });
  });

  it('telt af van 5 als iedereen klaar is en start daarna', () => {
    const lobby = lobbyWith('Thomas', 'Sander');
    lobby.setReady(0, true);
    expect(lobby.state().phase).toBe('garden');
    lobby.setReady(1, true);
    expect(lobby.state()).toMatchObject({ phase: 'countdown', countdown: COUNTDOWN_SECONDS });
    const seen: number[] = [];
    for (let i = 0; i < 30 * COUNTDOWN_SECONDS; i++) if (lobby.tick(1 / 30)) seen.push(lobby.state().countdown);
    expect(seen).toEqual([4, 3, 2, 1, 0]);
    expect(lobby.state().phase).toBe('started');
  });

  it.each([
    ['iemand niet meer klaar is', (l: Lobby) => l.setReady(1, false)],
    ['iemand binnenkomt', (l: Lobby) => l.add(2, 'Nieuw')],
    ['iemand weggaat', (l: Lobby) => l.remove(1)],
  ])('stopt met aftellen als %s', (_, change) => {
    const lobby = lobbyWith('Thomas', 'Sander');
    lobby.setReady(0, true);
    lobby.setReady(1, true);
    change(lobby);
    expect(lobby.state().phase).toBe('garden');
    expect(lobby.tick(10)).toBe(false);
  });

  it('vraagt na afloop iedereen opnieuw om klaar te zijn', () => {
    const lobby = lobbyWith('Thomas', 'Sander');
    lobby.setReady(0, true);
    lobby.setReady(1, true);
    lobby.tick(COUNTDOWN_SECONDS);
    lobby.reset();
    expect(lobby.state().phase).toBe('garden');
    expect(lobby.state().players.every((p) => !p.ready)).toBe(true);
  });
});

describe('gamemode kiezen', () => {
  it('zet iedereen op niet klaar en stopt het aftellen', () => {
    const lobby = lobbyWith('Thomas', 'Sander');
    expect(lobby.state().mode).toBe('impostor');
    lobby.setReady(0, true);
    lobby.setReady(1, true);
    lobby.setMode('petryk');
    expect(lobby.state()).toMatchObject({ mode: 'petryk', phase: 'garden', players: [{ ready: false }, { ready: false }] });
    expect(lobby.tick(10)).toBe(false);
  });

  it('verandert niets als het dezelfde is of als de ronde bezig is', () => {
    const lobby = lobbyWith('Thomas');
    lobby.setReady(0, true);
    lobby.setMode('impostor');
    expect(lobby.state().phase).toBe('countdown');
    lobby.tick(COUNTDOWN_SECONDS);
    lobby.setMode('petryk');
    expect(lobby.state()).toMatchObject({ mode: 'impostor', phase: 'started' });
    lobby.reset();
    lobby.setMode('petryk');
    lobby.reset();
    expect(lobby.state().mode).toBe('petryk');
  });
});

describe('namen', () => {
  it('ruimt namen op', () => {
    expect(cleanName('  Thomas\n\t de   Duif ')).toBe('Thomas de Duif');
    expect(cleanName('\u202e\u0000')).toBe('Player');
    expect(Array.from(cleanName('🐦'.repeat(40)))).toHaveLength(MAX_NAME_LENGTH);
  });

  it('geeft dubbele namen een nummer', () => {
    const lobby = lobbyWith('Duif', 'duif', 'Duif', 'EenHeleLangeNaam', 'EenHeleLangeNaam');
    expect(lobby.state().players.map((p) => p.name)).toEqual([
      'Duif', 'duif 2', 'Duif 3', 'EenHeleLangeNaam', 'EenHeleLangeNa 2',
    ]);
  });

  it('laat je eigen naam staan als je hem opnieuw opslaat', () => {
    const lobby = lobbyWith('Thomas', 'Sander');
    lobby.rename(1, 'Sander');
    expect(lobby.state().players[1]!.name).toBe('Sander');
  });
});

describe('ren naar Start', () => {
  it('geldt alleen voor wie nog niet klaar is, vanaf de eerste die klaar is tot het aftellen', () => {
    const lobby = new Lobby(0, 'Thomas');
    lobby.add(1, 'Sander');
    lobby.add(2, 'Derde');
    const who = () => [0, 1, 2].filter((id) => shouldRush(lobby.state(), id));
    expect(who()).toEqual([]);
    lobby.setReady(1, true);
    expect(who()).toEqual([0, 2]);
    lobby.setMode('petryk');
    expect(who()).toEqual([]);
    for (const id of [0, 1]) lobby.setReady(id, true);
    expect(who()).toEqual([2]);
    lobby.setReady(2, true);
    expect(lobby.state().phase).toBe('countdown');
    expect(who()).toEqual([]);
  });
});
