import { parseCode } from './code';

const MARK = '#tuin=';

/**
 * Een link waarmee een vriend meteen naar deze tuin vliegt. De code staat achter het hekje:
 * dat deel stuurt een browser nooit naar de website.
 */
export const inviteLink = (page: string, code: string): string => page.split('#')[0] + MARK + code;

/** De code uit het adres, 'bad' als er iets staat dat geen code is, of null als er geen uitnodiging is. */
export function readInvite(hash: string): string | null {
  if (!hash.toLowerCase().startsWith(MARK)) return null;
  // Een chatprogramma plakt er soms een punt of een haakje achter.
  return parseCode(hash.slice(MARK.length).replace(/[^a-z0-9]+$/i, '')) ?? 'bad';
}
