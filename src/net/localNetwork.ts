/**
 * Vanaf Android 17 mag een browser pas met apparaten op je eigen wifi praten als jij dat goedvindt ("Apparaten in de
 * buurt"). Zonder die toestemming komt er geen enkel bericht door naar een host op dezelfde wifi. De browser vraagt er
 * zelf niet om bij een verbinding tussen spelers, maar wel als een pagina een adres op je eigen wifi opent. Dat doen we
 * hier dus één keer, en alleen na een tik van de speler.
 */

/** De eerste Android die dit tegenhoudt. */
const FIRST_ANDROID = 17;
/** Zo lang mag het duren om je eigen adres te vinden. */
const LOOK_MS = 2000;
/** Zo lang wachten we op je antwoord. Daarna proberen we het gewoon nog eens. */
const ANSWER_MS = 30_000;
/** Hier luistert niemand. Je router zegt dan meteen nee, en de browser hoeft niets anders meer te vragen. */
const PORT = 47110;

/** Welke Android dit is, of null op een ander apparaat of als de browser het niet vertelt. */
export async function androidVersion(): Promise<number | null> {
  const { userAgentData, userAgent } = navigator as Navigator & {
    userAgentData?: { platform: string; getHighEntropyValues(hints: string[]): Promise<{ platformVersion?: string }> };
  };
  if (!userAgentData) {
    // Firefox zet het gewoon in zijn naam. Chrome zegt daar altijd 10.
    const found = /Firefox/.test(userAgent) ? /Android (\d+)/.exec(userAgent) : null;
    return found && Number(found[1]);
  }
  if (userAgentData.platform !== 'Android') return null;
  try {
    const { platformVersion } = await userAgentData.getHighEntropyValues(['platformVersion']);
    return parseInt(platformVersion ?? '', 10) || null;
  } catch {
    return null;
  }
}

/**
 * Eén adres op dezelfde wifi als `own`: meestal je router. Null als `own` geen adres van een thuisnetwerk is, zoals op
 * mobiel internet.
 */
export function addressNearby(own: string): string | null {
  const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(own)?.slice(1).map(Number);
  if (!parts) return null;
  const [a, b, c, d] = parts as [number, number, number, number];
  const isHome = a === 10 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168);
  return isHome ? `${a}.${b}.${c}.${d === 1 ? 2 : 1}` : null;
}

/** Het adres van dit apparaat op de wifi. Chrome op een telefoon verbergt dat niet; andere browsers soms wel. */
async function ownAddress(): Promise<string | null> {
  const connection = new RTCPeerConnection();
  try {
    return await new Promise((resolve) => {
      setTimeout(() => resolve(null), LOOK_MS);
      connection.onicecandidate = ({ candidate }) => {
        if (!candidate) return resolve(null);
        const address = candidate.candidate.split(' ')[4] ?? '';
        if (addressNearby(address)) resolve(address);
      };
      connection.createDataChannel('adres');
      connection.setLocalDescription().catch(() => resolve(null));
    });
  } finally {
    connection.close();
  }
}

/** Het adres waarmee de vraag tevoorschijn komt, of null als dit op dit apparaat niet speelt. */
export async function findQuestion(): Promise<string | null> {
  try {
    if ((await androidVersion() ?? 0) < FIRST_ANDROID) return null;
    const own = await ownAddress();
    return own && addressNearby(own);
  } catch {
    return null;
  }
}

/**
 * Laat de browser om toestemming vragen en wacht tot je antwoordde. Of je ja zei, vertelt de browser niet. Zonder
 * toestemming gaat er niets naar `address`, en daarna alleen een poging tot verbinden op een poort waar niets luistert.
 */
export async function askPermission(address: string): Promise<void> {
  const url = `https://${address}:${PORT}/`;
  const answered = fetch(url, { mode: 'no-cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' }).then(() => {}, () => {});
  await Promise.race([answered, new Promise<void>((done) => setTimeout(done, ANSWER_MS))]);
}
