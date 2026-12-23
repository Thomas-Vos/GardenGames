import type { Seat } from './announcer';
import { JoinError } from './guestRoom';
import { PREFIX, type MakePeer } from './network';
import { LIST_ADDRESS } from './openGardens';
import { randomText } from './ownCode';
import { PeerChannel } from './peerChannel';

const TIMEOUT_MS = 10_000;

/** Probeert op de PeerJS-server het adres van de lijst te krijgen. Er is er altijd maar één die het heeft. */
export function claimSeat(makePeer: MakePeer): Promise<Seat> {
  return new Promise((resolve, reject) => {
    const peer = makePeer(PREFIX + LIST_ADDRESS, { token: randomText() });
    let settled = false;
    const seat: Seat = { onVisitor: () => {}, onLost: () => {}, leave: () => peer.destroy() };
    const lost = () => {
      clearTimeout(timer);
      if (settled) return seat.onLost();
      settled = true;
      peer.destroy();
      reject(new JoinError('failed'));
    };
    const timer = setTimeout(lost, TIMEOUT_MS);
    peer.on('open', () => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      resolve(seat);
    });
    peer.on('connection', (connection) => {
      const channel = new PeerChannel(connection);
      connection.on('open', () => seat.onVisitor(channel));
    });
    peer.on('error', (error) => {
      if (error.type !== 'peer-unavailable' && error.type !== 'webrtc') lost();
    });
    peer.on('disconnected', lost);
  });
}
