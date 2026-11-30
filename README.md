# Rookery

A TypeScript chess application that ships a complete board UI and headless tooling, but **no chess logic yet**. The rules engine and the bots are typed interfaces whose stubs throw `NotImplementedError`.

## Running

```
npm ci
npm run dev          # the UI (sandbox mode until the engine exists)
npm run build        # typecheck + production bundle
npm run perft -- --position kiwipete --depth 4 [--divide]
npm run tournament -- --a main --b greedy --games 100 --movetime 50 [--pgn out.pgn]
npm run bench
```

Each CLI accepts `--help`. While the engine is missing the CLIs exit with code 2 and a clear message.

## Architecture

- `src/core` - position types, FEN parse/serialise, squares, coordinate moves, seeded RNG, errors.
- `src/game` - game-agnostic machinery: `Game` and `Searcher` interfaces, clock, time management, bot registry, match runner, tournament runner, adjudication, Elo estimate, SPRT, reports.
- `src/engine` - the chess contract (`rules.ts`: `ChessRules`, `Board`) and its stubs, the bot stubs and registry (`bots.ts`: `random`, `greedy`, `main`), plus working code written against the interfaces: generic-game adapter, perft, benchmark, named positions, bot levels. `createChessRules()` in `index.ts` is the single place the implementation is plugged in.
- `src/pgn` - PGN writer.
- `src/cli` - perft, tournament and bench commands.
- `src/worker` - bot Web Worker, its protocol and a promise-based client.
- `src/ui` - vanilla TS interface: store/reducer, controller, view models and DOM views (board with drag-and-drop and click-to-move, promotion picker, captured tray, move list, clocks, new-game and settings dialogs, FEN box, banners, four themes). Settings persist in localStorage.

When the rules throw `NotImplementedError` the UI shows an "Engine not implemented" banner and switches to sandbox mode, where pieces can be moved freely with no rules.

## Known gaps

- No chess rules: legal move generation, make/unmake, check, checkmate, stalemate, draw rules and SAN are all stubs.
- No bots: `random`, `greedy` and `main` are registered but throw.
- There is no automated test suite.
- Undo does not refund clock time. No PGN import, no opening book, no draw offers or resignation in the UI.

## License

MIT, see `LICENSE`.
