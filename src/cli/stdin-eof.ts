// =============================================================================
// stdin EOF — Ctrl+D in a TTY, or a piped stdin running out of input — must end
// the REPL gracefully instead of leaving the process alive on the timers that
// bootstrap() installs (memory consolidation, blackboard heartbeat, metrics).
//
// readline emits "close" on EOF; v1.25.6 registered no handler, so `echo "" |
// orbloop` printed the banner and then hung until Ctrl+C.
//
// Two invariants (both covered by tests2/repl-eof.test.ts):
//   1. EOF while idle  → quit immediately, through the same path as /exit
//                        (save transcript + session state, exit code 0).
//   2. EOF mid-turn    → let the running turn finish (never cut tool execution
//                        in half), then quit.
//
// Scope: the human REPL only. The desktop engine child (src/engine.ts) reads
// JSONL from stdin and keeps its own EOF semantics — it is not routed here.
// =============================================================================

export interface EofExitGuard {
  /** A turn was enqueued; EOF must now wait for it. */
  beginTurn(): void;
  /** A turn finished; quits now if EOF already arrived and nothing is running. */
  endTurn(): void;
  /** stdin reached EOF (readline "close"). Idempotent. */
  onEof(): void;
  /** True once EOF was seen — callers use it to stop prompting. */
  eofSeen(): boolean;
}

/**
 * @param exit Graceful shutdown (the same call /exit makes). May be async and
 *             must be idempotent: the guard can ask for it more than once.
 */
export function createEofExitGuard(exit: () => void | Promise<void>): EofExitGuard {
  let turns = 0;
  let eof = false;
  const quitIfIdle = (): void => {
    if (eof && turns === 0) void exit();
  };
  return {
    beginTurn() { turns++; },
    endTurn() { if (turns > 0) turns--; quitIfIdle(); },
    onEof() { if (eof) return; eof = true; quitIfIdle(); },
    eofSeen() { return eof; },
  };
}
