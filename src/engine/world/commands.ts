import { EVENT_BY_ID } from '../../content';
import type { Command, DispatchResult, WorldState } from '../types';
import { nextId } from '../core/ids';
import {
  cancelAction,
  continueCurrentAction,
  startAction,
} from '../cultivation/actions';
import {
  makeEventResultDecision,
  resolveEventChoice,
} from '../events/events';
import { setEnding } from './ending';

function reject(message: string): DispatchResult {
  return { ok: false, message, stoppedReason: 'rejected' };
}

function chooseEvent(state: WorldState, optionId: string): DispatchResult {
  const pending = state.pendingDecision;
  if (!pending || pending.kind !== 'event_choice') return reject('当前没有需要选择的事件。');
  const pendingOption = pending.options.find((option) => option.id === optionId);
  if (!pendingOption) return reject('事件选项不存在。');
  if (pendingOption.disabledReason) return reject(pendingOption.disabledReason);
  const event = pending.eventId ? EVENT_BY_ID[pending.eventId] : undefined;
  if (!event) return reject('事件数据缺失，无法作出选择。');
  const choice = event.choices.find((candidate) => candidate.id === optionId);
  if (!choice) return reject('事件选项不存在。');
  if (choice.requireStones) {
    // resolveEventChoice re-checks affordability; do it before mutation.
    const account = state.accounts.find((a) => a.ownerRef.id === state.playerId);
    if ((account?.stones ?? 0) < choice.requireStones) return reject('碎灵石不足。');
  }

  const resolution = resolveEventChoice(state, event, optionId);
  if (resolution.hpZero) {
    setEnding(state, 'hp_zero');
    return { ok: false, message: `伤重不治。`, stoppedReason: 'ending' };
  }
  const resultDecision = makeEventResultDecision(event, resolution);
  resultDecision.id = nextId(state, 'pending');
  state.pendingDecision = resultDecision;
  return {
    ok: true,
    message: resolution.success ? `${event.title}：得偿所愿。` : `${event.title}：未能如愿。`,
    stoppedReason: 'pending',
  };
}

function acknowledgeDecision(state: WorldState): DispatchResult {
  const pending = state.pendingDecision;
  if (!pending) return reject('当前没有待确认的结果。');
  if (pending.kind === 'event_choice') {
    return reject('请先对事件作出选择，不能直接跳过。');
  }
  state.pendingDecision = null;
  if (state.ending) {
    return { ok: true, message: state.ending.title, stoppedReason: 'ending' };
  }
  return {
    ok: true,
    message: pending.kind === 'breakthrough_result' ? '收功定神。' : '此事已了。',
    stoppedReason: state.currentAction ? 'checkpoint' : 'completed',
  };
}

/**
 * Execute one command on a caller-owned draft state. If the command is
 * rejected, callers should keep their previous state (the app always clones
 * before dispatch); successful commands mutate the draft in place.
 */
export function executeCommand(state: WorldState, command: Command): DispatchResult {
  if (state.ending) {
    if (command.type === 'acknowledgeDecision') return acknowledgeDecision(state);
    return reject('此世已终。请开始新一世，或读取其他存档。');
  }
  switch (command.type) {
    case 'startAction':
      return startAction(state, command);
    case 'continueAction':
      return continueCurrentAction(state);
    case 'cancelAction':
      return cancelAction(state);
    case 'chooseEvent':
      return chooseEvent(state, command.optionId);
    case 'acknowledgeDecision':
      return acknowledgeDecision(state);
    default:
      return reject('未知命令。');
  }
}
