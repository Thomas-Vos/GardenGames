/** Een plek om kleine dingen te onthouden. Tests geven er hun eigen aan. */
export interface Store {
  /** Wat er stond, of undefined. Controleer het altijd: iedereen kan het aanpassen. */
  read(key: string): unknown;
  /** Undefined haalt het weg. */
  write(key: string, value: unknown): void;
}

/**
 * `localStorage` geldt voor de hele browser, `sessionStorage` voor dit ene tabblad.
 * Mag het spel niets bewaren, dan onthoudt het alles tot je het tabblad sluit.
 */
export function browserStore(area: 'localStorage' | 'sessionStorage'): Store {
  const memory = new Map<string, unknown>();
  return {
    read(key) {
      if (memory.has(key)) return memory.get(key);
      try {
        return JSON.parse(window[area].getItem(key) ?? 'null') ?? undefined;
      } catch {
        return undefined;
      }
    },
    write(key, value) {
      memory.delete(key);
      try {
        if (value === undefined) window[area].removeItem(key);
        else window[area].setItem(key, JSON.stringify(value));
      } catch {
        memory.set(key, value);
      }
    },
  };
}
