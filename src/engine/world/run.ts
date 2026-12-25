import type { Command, DispatchResult, WorldState } from '../types';
import { executeCommand } from './commands';

/**
 * Synchronous helper for unit tests, balance simulations and fuzzers: run a
 * command and keep advancing checkpoints until the action finishes, a decision
 * appears, or an ending is reached. The app uses the same command loop with an
 * async autosave between steps.
 */
export function runToStable(
  state: WorldState,
  command: Command,
  onStep?: (state: WorldState, result: DispatchResult) => void,
): { result: DispatchResult; steps: number; lastResult: DispatchResult } {
  let steps = 0;
  let result = executeCommand(state, command);
  steps += 1;
  onStep?.(state, result);
  let lastResult = result;
  while (
    result.ok &&
    state.currentAction &&
    !state.pendingDecision &&
    !state.ending &&
    steps < 10000
  ) {
    result = executeCommand(state, { type: 'continueAction' });
    steps += 1;
    lastResult = result;
    onStep?.(state, result);
    if (!result.ok || result.stoppedReason === 'rejected' || result.stoppedReason === 'ending') break;
  }
  return { result, steps, lastResult };
}
