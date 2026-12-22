/** Zonder tekens die op elkaar lijken: geen 0/O, 1/I/L. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 5;

export function createCode(): string {
  let code = '';
  while (code.length < CODE_LENGTH) {
    const byte = crypto.getRandomValues(new Uint8Array(1))[0]!;
    // Waarden boven het laatste veelvoud overslaan, zodat elk teken even vaak voorkomt.
    if (byte < 256 - (256 % ALPHABET.length)) code += ALPHABET[byte % ALPHABET.length];
  }
  return code;
}

/** Maakt van getypte tekst een code, of null als het geen geldige code kan zijn. */
export function parseCode(text: string): string | null {
  const code = text.toUpperCase().replace(/[\s-]/g, '');
  const valid = code.length === CODE_LENGTH && [...code].every((character) => ALPHABET.includes(character));
  return valid ? code : null;
}
