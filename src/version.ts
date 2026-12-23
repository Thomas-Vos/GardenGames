/** Voert een opdracht van git uit en geeft terug wat eruit komt. Mislukt dat, dan is het een fout. */
type Git = (...args: string[]) => string;

export interface Version {
  /** Wat spelers zien en met elkaar kunnen vergelijken. */
  text: string;
  /** De korte code van de commit, of leeg als die onbekend is. */
  commit: string;
}

/**
 * Het nummer is het aantal commits, dus het wordt bij elke push vanzelf hoger.
 * `local` is waar op je eigen computer: daar kan de code anders zijn dan die commit.
 */
export function readVersion(git: Git, local: boolean): Version {
  const ask = (...args: string[]): string => {
    try {
      return git(...args).trim();
    } catch {
      return '';
    }
  };
  const commit = ask('rev-parse', '--short', 'HEAD');
  // Is niet de hele geschiedenis opgehaald, dan klopt het aantal niet.
  const isWhole = ask('rev-parse', '--is-shallow-repository') === 'false';
  const number = isWhole ? ask('rev-list', '--count', 'HEAD') : '';
  return { text: `versie ${number || commit || 'onbekend'}${local ? ' (lokaal)' : ''}`, commit };
}

/** De versie van deze pagina. Vite zet hem erin, zie vite.config.js. */
export function pageVersion(): Version {
  const read = (name: string) => document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content ?? '';
  return { text: read('version') || 'versie onbekend', commit: read('commit') };
}
