import { useSession } from '../../app/session';
import type { WorldState } from '../../engine/types';
import { Modal, Icon } from './common';

export function PendingDecisionModal({ world }: { world: WorldState }) {
  const busy = useSession((s) => s.busy);
  const runCommand = useSession((s) => s.runCommand);
  const pending = world.pendingDecision;
  if (!pending) return null;

  const isChoice = pending.kind === 'event_choice';
  const icon = isChoice ? 'sparkle' : pending.tone === 'danger' ? 'warning' : 'sparkle';
  const tone = pending.tone ?? (isChoice ? 'normal' : 'normal');

  return (
    <Modal
      title={pending.title}
      subtitle={pending.subtitle}
      tone={tone}
      icon={icon}
      size="lg"
      testId="pending-decision"
    >
      <div className="event-body">{pending.body}</div>

      {isChoice ? (
        <>
          <div className="choice-list" role="group" aria-label="事件选项">
            {pending.options.map((option, index) => {
              const firstEnabledIndex = pending.options.findIndex((item) => !item.disabledReason);
              const autoFocus = index === firstEnabledIndex;
              return (
                <button
                  key={option.id}
                  type="button"
                  className={`choice-btn ${option.tone === 'risky' ? 'choice-btn--risky' : ''}`}
                  disabled={busy || Boolean(option.disabledReason)}
                  onClick={() => void runCommand({ type: 'chooseEvent', optionId: option.id })}
                  data-autofocus={autoFocus ? 'true' : undefined}
                  data-testid={`event-option-${option.id}`}
                >
                  <span className="choice-main">
                    <span className="choice-top">
                      <span className="choice-label">{option.label}</span>
                      {option.chanceLabel && (
                        <span className={`choice-chance ${option.tone === 'risky' ? 'is-risky' : ''}`}>{option.chanceLabel}</span>
                      )}
                    </span>
                    {option.description && <span className="choice-desc">{option.description}</span>}
                    {option.disabledReason && (
                      <span className="choice-disabled">
                        <Icon name="warning" size={14} /> {option.disabledReason}
                      </span>
                    )}
                  </span>
                  <span className="choice-arrow" aria-hidden="true">
                    <Icon name="chevronRight" size={18} />
                  </span>
                </button>
              );
            })}
          </div>
          <p className="event-footnote">因果由心。选定之后，此事便不可更改。</p>
        </>
      ) : (
        <div className="event-result-actions">
          <button
            type="button"
            className={`btn ${pending.tone === 'danger' ? 'btn-secondary' : 'btn-primary'} btn-block`}
            disabled={busy}
            onClick={() => void runCommand({ type: 'acknowledgeDecision' })}
            data-autofocus="true"
            data-testid="ack-decision"
          >
            <Icon name="check" size={18} />
            {busy ? '推演中…' : '继续'}
          </button>
        </div>
      )}
    </Modal>
  );
}
