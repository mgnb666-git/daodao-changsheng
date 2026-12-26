import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export type IconName =
  | 'home'
  | 'cultivate'
  | 'user'
  | 'bag'
  | 'more'
  | 'save'
  | 'help'
  | 'arrowLeft'
  | 'arrowRight'
  | 'chevronRight'
  | 'close'
  | 'plus'
  | 'minus'
  | 'check'
  | 'warning'
  | 'download'
  | 'upload'
  | 'trash'
  | 'play'
  | 'hourglass'
  | 'heart'
  | 'shield'
  | 'sword'
  | 'eye'
  | 'sparkle'
  | 'leaf'
  | 'moon'
  | 'reset'
  | 'seal';

const ICON_PATHS: Record<IconName, ReactNode> = {
  home: (
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
      <path d="M9.5 21v-6h5v6" />
    </>
  ),
  cultivate: (
    <>
      <path d="M12 3c2.1 3 5 4.7 5 8.1a5 5 0 0 1-10 0C7 7.7 9.9 6 12 3Z" />
      <path d="M7 17.5c-1.7 1-2.5 2.5-2.7 4.5h15.4c-.2-2-1-3.5-2.7-4.5" />
      <path d="M12 13v3" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.8 21c.5-4 3.3-6.4 7.2-6.4s6.7 2.4 7.2 6.4" />
    </>
  ),
  bag: (
    <>
      <path d="M5 8.5h14l1.4 11.2a1.5 1.5 0 0 1-1.5 1.7H5.1a1.5 1.5 0 0 1-1.5-1.7L5 8.5Z" />
      <path d="M8.5 8.5V7a3.5 3.5 0 0 1 7 0v1.5" />
      <path d="M9 13.2c1.7 1.3 4.3 1.3 6 0" />
    </>
  ),
  more: (
    <>
      <rect x="4" y="4" width="6.4" height="6.4" rx="1.4" />
      <rect x="13.6" y="4" width="6.4" height="6.4" rx="1.4" />
      <rect x="4" y="13.6" width="6.4" height="6.4" rx="1.4" />
      <rect x="13.6" y="13.6" width="6.4" height="6.4" rx="1.4" />
    </>
  ),
  save: (
    <>
      <path d="M5 3.8h11l3 3V20H5V3.8Z" />
      <path d="M8 3.8v5h7v-5" />
      <path d="M8 20v-6.4h8V20" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.4 9.2a2.8 2.8 0 1 1 4.5 2.2c-1.3.9-1.9 1.6-1.9 3" />
      <path d="M12 17.6h.01" />
    </>
  ),
  arrowLeft: (
    <>
      <path d="M20 12H4" />
      <path d="m10 6-6 6 6 6" />
    </>
  ),
  arrowRight: (
    <>
      <path d="M4 12h16" />
      <path d="m14 6 6 6-6 6" />
    </>
  ),
  chevronRight: <path d="m9 5 7 7-7 7" />,
  close: (
    <>
      <path d="m6 6 12 12" />
      <path d="M18 6 6 18" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  minus: <path d="M5 12h14" />,
  check: <path d="m4.5 12.5 5 5 10-11" />,
  warning: (
    <>
      <path d="M12 3.5 22 20H2L12 3.5Z" />
      <path d="M12 9.5v5" />
      <path d="M12 17.2h.01" />
    </>
  ),
  download: (
    <>
      <path d="M12 3.5v11.5" />
      <path d="m7.5 11 4.5 4.5 4.5-4.5" />
      <path d="M4 20.5h16" />
    </>
  ),
  upload: (
    <>
      <path d="M12 15.5V4" />
      <path d="m7.5 8 4.5-4.5L16.5 8" />
      <path d="M4 20.5h16" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16" />
      <path d="M9 7V4.5h6V7" />
      <path d="m6.5 7 .8 13.5h9.4L17.5 7" />
      <path d="M10 11v5.5M14 11v5.5" />
    </>
  ),
  play: <path d="M7 4.5 19 12 7 19.5v-15Z" />,
  hourglass: (
    <>
      <path d="M6 3.5h12M6 20.5h12" />
      <path d="M7.5 3.5c0 5 9 5.5 9 8.5 0-3 9-3.5 9-8.5" transform="translate(-2.5 0)" />
      <path d="M7.5 20.5c0-5 9-5.5 9-8.5 0 3 9 3.5 9 8.5" transform="translate(-2.5 0)" />
    </>
  ),
  heart: <path d="M12 20.2S4 15 4 8.8A4.3 4.3 0 0 1 12 6.2a4.3 4.3 0 0 1 8 2.6c0 6.2-8 11.4-8 11.4Z" />,
  shield: (
    <>
      <path d="M12 3 20 6v6c0 4.5-3.2 7.6-8 9-4.8-1.4-8-4.5-8-9V6l8-3Z" />
      <path d="m8.7 12 2.3 2.3 4.4-4.5" />
    </>
  ),
  sword: (
    <>
      <path d="m20 4-9.5 9.5" />
      <path d="m4 20 3.2-.8L18 8.4 15.6 6 5 16.8 4 20Z" />
      <path d="m12.5 9.5 2.8 2.8" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  sparkle: (
    <>
      <path d="M12 3c.7 4.5 2.5 6.3 7 7-4.5.7-6.3 2.5-7 7-.7-4.5-2.5-6.3-7-7 4.5-.7 6.3-2.5 7-7Z" />
      <path d="M19 16.5c.3 1.8 1 2.5 2.8 2.8-1.8.3-2.5 1-2.8 2.8-.3-1.8-1-2.5-2.8-2.8 1.8-.3 2.5-1 2.8-2.8Z" />
    </>
  ),
  leaf: (
    <>
      <path d="M20 4c-9 0-15 4.5-15 11.5 0 2.5 1 4 1 4s1.6-.2 3-1" />
      <path d="M20 4c.2 8-4 14.5-11 15" />
      <path d="M5 19c3.5-4 7-6.5 11.5-9" />
    </>
  ),
  moon: <path d="M20 15.2A8.6 8.6 0 0 1 8.8 4 8.7 8.7 0 1 0 20 15.2Z" />,
  reset: (
    <>
      <path d="M4 5v5h5" />
      <path d="M4.7 10A8 8 0 1 1 5 15.7" />
    </>
  ),
  seal: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </>
  ),
};

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={`icon ${className ?? ''}`}
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICON_PATHS[name]}
    </svg>
  );
}

export function Seal({ children, small = false }: { children: ReactNode; small?: boolean }) {
  return <span className={`seal ${small ? 'seal--small' : ''}`}>{children}</span>;
}

export function ProgressBar({
  value,
  max,
  tone = 'gold',
  label,
  showValue = false,
}: {
  value: number;
  max: number;
  tone?: 'gold' | 'jade' | 'cinnabar' | 'ink';
  label?: string;
  showValue?: boolean;
}) {
  const safeMax = max > 0 ? max : 1;
  const pct = Math.max(0, Math.min(100, (value / safeMax) * 100));
  return (
    <div className="progress-wrap">
      <div
        className="progress"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={Math.round(max)}
        aria-valuenow={Math.round(value)}
        aria-label={label}
      >
        <div className={`progress-fill progress-fill--${tone}`} style={{ width: `${pct}%` }} />
      </div>
      {showValue && (
        <span className="progress-value">
          {Math.floor(value).toLocaleString('zh-CN')} / {Math.floor(max).toLocaleString('zh-CN')}
        </span>
      )}
    </div>
  );
}

interface ModalProps {
  title: string;
  subtitle?: string;
  tone?: 'normal' | 'good' | 'danger';
  onClose?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  icon?: IconName;
  testId?: string;
  closeLabel?: string;
}

export function Modal({
  title,
  subtitle,
  tone = 'normal',
  onClose,
  children,
  footer,
  size = 'md',
  icon,
  testId,
  closeLabel = '关闭',
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const panel = panelRef.current;
    const focusables = () =>
      panel
        ? Array.from(
            panel.querySelectorAll<HTMLElement>(
              'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ),
          ).filter((el) => el.offsetParent !== null || el === document.activeElement)
        : [];
    const focusTimer = window.setTimeout(() => {
      const items = focusables();
      const preferred = panel?.querySelector<HTMLElement>('[data-autofocus="true"]');
      (preferred ?? items[0] ?? panel)?.focus?.();
    }, 30);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (onCloseRef.current) {
          event.preventDefault();
          onCloseRef.current();
        }
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusables();
      if (!items.length) {
        event.preventDefault();
        panel?.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey) {
        if (document.activeElement === first || document.activeElement === panel) {
          event.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown, true);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, []);

  const dialog = (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && onClose) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={`modal-panel modal-panel--${size} modal-panel--${tone}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        tabIndex={-1}
        data-testid={testId}
      >
        <div className="modal-head">
          <div className="modal-heading">
            {icon && (
              <span className="modal-icon" aria-hidden="true">
                <Icon name={icon} size={22} />
              </span>
            )}
            <div>
              {subtitle && <p className="modal-kicker">{subtitle}</p>}
              <h2 id={titleId} className="modal-title">
                {title}
              </h2>
            </div>
          </div>
          {onClose && (
            <button type="button" className="icon-btn modal-close" aria-label={closeLabel} onClick={onClose}>
              <Icon name="close" size={20} />
            </button>
          )}
        </div>
        <div id={bodyId} className="modal-body">
          {children}
        </div>
        {footer && <div className="modal-actions">{footer}</div>}
      </div>
    </div>
  );
  return createPortal(dialog, document.body);
}

export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel = '取消',
  onConfirm,
  onCancel,
  danger = false,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
  busy?: boolean;
}) {
  return (
    <Modal
      title={title}
      size="sm"
      onClose={onCancel}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={onConfirm}
            disabled={busy}
            data-autofocus="true"
          >
            {busy ? '处理中…' : confirmLabel}
          </button>
        </>
      }
    >
      {children}
    </Modal>
  );
}

export function PageHead({
  eyebrow,
  title,
  lead,
  actions,
}: {
  eyebrow: string;
  title: string;
  lead?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div className="page-head-text">
        <p className="eyebrow">
          <span className="eyebrow-line" aria-hidden="true" />
          {eyebrow}
        </p>
        <h1 className="page-title">{title}</h1>
        {lead && <p className="page-lead">{lead}</p>}
      </div>
      {actions && <div className="page-head-actions">{actions}</div>}
    </div>
  );
}

export interface ScreenTabItem {
  id: string;
  label: string;
  badge?: string | number;
  content: ReactNode;
}

/**
 * One-screen section switcher. Inactive sections are unmounted so long pages do
 * not exist as a tall document underneath the visible screen.
 */
export function ScreenTabs({
  items,
  initialId,
  activeId,
  onActiveChange,
  ariaLabel = '页面分区',
  className = '',
}: {
  items: ScreenTabItem[];
  initialId?: string;
  activeId?: string;
  onActiveChange?: (id: string) => void;
  ariaLabel?: string;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const first = items.find((item) => item.id === initialId) ?? items[0];
  const [innerActive, setInnerActive] = useState(first?.id ?? '');
  const active = activeId ?? innerActive;
  const current = items.find((item) => item.id === active) ?? items[0];
  const select = (id: string) => {
    if (activeId === undefined) setInnerActive(id);
    onActiveChange?.(id);
  };
  return (
    <div className={`screen-tabs ${className}`}>
      <div className="screen-tabbar" role="tablist" aria-label={ariaLabel}>
        {items.map((item) => {
          const selected = item.id === current?.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`${uid}-tab-${item.id}`}
              aria-selected={selected}
              aria-controls={`${uid}-panel-${item.id}`}
              tabIndex={selected ? 0 : -1}
              className={`screen-tab ${selected ? 'is-active' : ''}`}
              onClick={() => select(item.id)}
              data-testid={`screen-tab-${item.id}`}
            >
              <span>{item.label}</span>
              {item.badge !== undefined && item.badge !== '' && (
                <em className="screen-tab-badge">{item.badge}</em>
              )}
            </button>
          );
        })}
      </div>
      {current && (
        <div
          className="screen-tab-panel"
          role="tabpanel"
          id={`${uid}-panel-${current.id}`}
          aria-labelledby={`${uid}-tab-${current.id}`}
        >
          {current.content}
        </div>
      )}
    </div>
  );
}

/** Tap-only pager. Every page must fit the viewport; the pager never scrolls. */
export function Pager({
  page,
  total,
  onChange,
  label = '分页',
  testId,
}: {
  page: number;
  total: number;
  onChange: (next: number) => void;
  label?: string;
  testId?: string;
}) {
  if (total <= 1) return null;
  return (
    <div className="screen-pager" role="group" aria-label={label} data-testid={testId}>
      <button
        type="button"
        className="screen-pager-btn"
        onClick={() => onChange(page - 1)}
        disabled={page <= 0}
        aria-label={`${label}：上一页`}
        data-testid={testId ? `${testId}-prev` : undefined}
      >
        <Icon name="arrowLeft" size={16} />
        <span>上一页</span>
      </button>
      <span className="screen-pager-label" aria-live="polite">
        {page + 1} / {total}
      </span>
      <button
        type="button"
        className="screen-pager-btn"
        onClick={() => onChange(page + 1)}
        disabled={page >= total - 1}
        aria-label={`${label}：下一页`}
        data-testid={testId ? `${testId}-next` : undefined}
      >
        <span>下一页</span>
        <Icon name="arrowRight" size={16} />
      </button>
    </div>
  );
}

export function Chip({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'gold' | 'jade' | 'danger' | 'muted';
}) {
  return <span className={`chip chip--${tone}`}>{children}</span>;
}

export function Collapsible({ summary, children, open = false }: { summary: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="fold" open={open}>
      <summary>{summary}</summary>
      <div className="fold-body">{children}</div>
    </details>
  );
}
