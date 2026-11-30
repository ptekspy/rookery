import { START_FEN } from '../core/fen';

export interface NamedPosition {
  readonly name: string;
  readonly fen: string;
  readonly description: string;
}

/**
 * Well-known public test positions, addressable by name from the CLIs
 * (`npm run perft -- --position kiwipete`).
 */
export const NAMED_POSITIONS: readonly NamedPosition[] = [
  { name: 'startpos', fen: START_FEN, description: 'The initial position' },
  {
    name: 'kiwipete',
    fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
    description: 'Dense middlegame with castling, pins, en passant and promotions nearby',
  },
  {
    name: 'endgame',
    fen: '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
    description: 'Rook endgame with discovered checks and a pinned en passant capture',
  },
  {
    name: 'promotions',
    fen: 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',
    description: 'Promotions, under-promotions and castling rights under attack',
  },
  {
    name: 'talkchess',
    fen: 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',
    description: 'Catches several common move-generator bugs at shallow depth',
  },
  {
    name: 'symmetric',
    fen: 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10',
    description: 'Quiet symmetrical middlegame',
  },
];

/** Resolve a position argument: a known name, or a FEN string passed through unchanged. */
export function resolvePositionArg(arg: string): string {
  const named = NAMED_POSITIONS.find((entry) => entry.name === arg.trim().toLowerCase());
  return named ? named.fen : arg;
}
