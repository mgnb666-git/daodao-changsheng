import { useState } from 'react';
import { useSession } from '../../app/session';
import type { WorldState } from '../../engine/types';
import { Modal, Icon, Pager } from './common';

function chunkBody(text: string, size = 300): string[] {
  const clean = text.trim();
  if (!clean) return [''];
  const pages: string[] = [];
  let rest = clean;
  while (rest.length > size) {
    const candidates = ['\n', '。', '；', '！', '？', '…'];
    let cut = -1;
    for (const mark of candidates) {
      const found = rest.lastIndexOf(mark, size);
      if (found > cut) cut = found;
    }
    if (cut < size * 0.45) cut = size - 1;
    pages.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) pages.push(rest);
  return pages;
}

export function PendingDecisionModal({ world }: { world: WorldState }) {
  const busy = useSession((s) => s.busy);
  const runCommand = useSession((s) => s.runCommand);
  const pending = world.pendingDecision;
  const [reading, setReading] = useState(false);
  const [readPage, setReadPage] = useState(0);
  if (!pending) return null;

  const isChoice = pending.kind === 'event_choice';
  const icon = isChoice ? 'sparkle' : pending.tone === 'danger' ? 'warning' : 'sparkle';
  const tone = pending.tone ?? (isChoice ? 'normal' : 'normal');
  const pages = chunkBody(pending.body);
  const safePage = Math.min(readPage, pages.length - 1);
  const longBody = pages.length > 1;
  const bodyText = isChoice && !reading
    ? longBody
      ? `${pending.body.trim().slice(0, 112)}…`
      : pending.body
    : pages[safePage];

  return (
    <Modal
      title={pending.title}
      subtitle={pending.subtitle}
      tone={tone}
      icon={icon}
      size="lg"
      testId="pending-decision"
    >
      <div className="event-body">{bodyText}</div>
      {isChoice && longBody && !reading && (
        <button
          type="button"
          className="btn btn-quiet btn-sm event-read-toggle"
          onClick={() => {
            setReadPage(0);
            setReading(true);
          }}
          data-testid="event-read-full"
        >
          读事件全文
        </button>
      )}

      {isChoice && reading ? (
        <div className="event-reading">
          {longBody && (
            <Pager
              page={safePage}
              total={pages.length}
              onChange={setReadPage}
              label="事件全文"
              testId="event-read-pager"
            />
          )}
          <div className="event-result-actions">
            <button
              type="button"
              className="btn btn-secondary btn-block"
              onClick={() => setReading(false)}
              data-testid="event-back-options"
            >
              <Icon name="arrowLeft" size={16} /> 返回选项
            </button>
          </div>
        </div>
      ) : isChoice ? (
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
          {!longBody && <p className="event-footnote">因果由心。选定之后，此事便不可更改。</p>}
        </>
      ) : (
        <div className="event-result-actions">
          {longBody && (
            <Pager
              page={safePage}
              total={pages.length}
              onChange={setReadPage}
              label="事件结果"
              testId="event-result-pager"
            />
          )}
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
