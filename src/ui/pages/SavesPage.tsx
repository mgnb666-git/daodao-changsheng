import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AUTO_SLOTS,
  MANUAL_SLOTS,
  QUICK_SLOT,
  exportFileName,
  exportSaveText,
  importSaveText,
  slotLabel,
} from '../../app/save/coordinator';
import type { ImportResult, SaveEnvelope } from '../../app/save/format';
import { useSession } from '../../app/session';
import { Chip, ConfirmDialog, Icon, Modal, PageHead, Pager, ScreenTabs } from '../components/common';
import { formatUpdatedAt } from '../helpers';

let lastManualPage = 0;

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
}

function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function SavesPage() {
  const world = useSession((s) => s.world);
  const saves = useSession((s) => s.saves);
  const busy = useSession((s) => s.busy);
  const storageWarning = useSession((s) => s.storageWarning);
  const loadSave = useSession((s) => s.loadSave);
  const saveManualSlot = useSession((s) => s.saveManualSlot);
  const saveQuickSlot = useSession((s) => s.saveQuickSlot);
  const deleteSlot = useSession((s) => s.deleteSlot);
  const importEnvelope = useSession((s) => s.importEnvelope);
  const refreshSaves = useSession((s) => s.refreshSaves);
  const goTitle = useSession((s) => s.goTitle);
  const showToast = useSession((s) => s.showToast);

  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [importResult, setImportResult] = useState<{ envelope: SaveEnvelope; fileName: string } | null>(null);
  const [importTarget, setImportTarget] = useState('manual_1');
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [autoPage, setAutoPage] = useState(0);
  const [manualPage, setManualPageState] = useState(lastManualPage);
  const [saveTab, setSaveTab] = useState('manual');
  const setManualPage = (next: number) => {
    lastManualPage = next;
    setManualPageState(next);
  };
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void refreshSaves();
  }, [refreshSaves]);

  const findSave = (slotId: string) => saves.find((env) => env.slotId === slotId) ?? null;
  const firstEmptyManual = MANUAL_SLOTS.find((slotId) => !findSave(slotId));
  const manualOccupied = Boolean(findSave(importTarget));
  const activeWorldExists = Boolean(world);

  const beginLoad = (env: SaveEnvelope) => {
    if (!activeWorldExists) {
      void loadSave(env.slotId);
      return;
    }
    setConfirm({
      title: `读取「${env.meta.characterName}」的命簿？`,
      message: `当前进度会切换到该存档。自动存档记录已保留；手动存档不受影响。若当前有未保存到手动槽的进度，返回后仍可读取最近的自动存档。`,
      confirmLabel: '读取此存档',
      onConfirm: async () => {
        await loadSave(env.slotId);
      },
    });
  };

  const beginSaveManual = (slotId: string) => {
    if (!world) return;
    const existing = findSave(slotId);
    const run = async () => {
      await saveManualSlot(slotId);
    };
    if (existing) {
      setConfirm({
        title: `覆盖${slotLabel(slotId)}？`,
        message: `该槽位已有「${existing.meta.characterName}」的命簿。覆盖后旧存档不可恢复；如需保留，请先导出。`,
        confirmLabel: '覆盖保存',
        danger: true,
        onConfirm: run,
      });
    } else {
      void run();
    }
  };

  const beginQuickSave = () => {
    if (!world) return;
    const existing = findSave(QUICK_SLOT);
    const run = async () => {
      await saveQuickSlot();
    };
    if (existing) {
      setConfirm({
        title: '覆盖快速存档？',
        message: `快速存档中已有「${existing.meta.characterName}」的命簿。覆盖后不可恢复。`,
        confirmLabel: '覆盖快速存档',
        danger: true,
        onConfirm: run,
      });
    } else {
      void run();
    }
  };

  const beginDelete = (env: SaveEnvelope) => {
    setConfirm({
      title: `删除${slotLabel(env.slotId)}？`,
      message: `将永久删除「${env.meta.characterName}」的这份命簿（${env.meta.worldDateLabel}）。删除后不可恢复；如需保留，请先导出。`,
      confirmLabel: '永久删除',
      danger: true,
      onConfirm: async () => {
        await deleteSlot(env.slotId);
      },
    });
  };

  const exportOne = (env: SaveEnvelope) => {
    downloadText(exportFileName(env), exportSaveText(env));
    showToast(`已导出：${exportFileName(env)}`, 'success');
  };

  const handleFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      if (file.size > 8 * 1024 * 1024) {
        setImportError('文件超过 8MB 上限，已拒绝导入。');
        return;
      }
      const text = await file.text();
      const result: ImportResult = await importSaveText(text);
      if (!result.ok || !result.envelope) {
        setImportError(result.error ?? '导入校验失败。');
        showToast(result.error ?? '导入校验失败。', 'danger');
        return;
      }
      setImportTarget(firstEmptyManual ?? 'manual_1');
      setImportResult({ envelope: result.envelope, fileName: file.name });
    } catch (error) {
      const message = error instanceof Error ? error.message : '读取文件失败。';
      setImportError(message);
      showToast(message, 'danger');
    }
  };

  const confirmImport = async () => {
    if (!importResult || importing) return;
    setImporting(true);
    const ok = await importEnvelope(importResult.envelope, importTarget);
    setImporting(false);
    if (ok) {
      setSaveTab('manual');
      setManualPage(Math.max(0, MANUAL_SLOTS.indexOf(importTarget)));
      setImportResult(null);
    }
  };

  const runConfirm = async () => {
    if (!confirm || confirmBusy) return;
    setConfirmBusy(true);
    try {
      await confirm.onConfirm();
    } finally {
      setConfirmBusy(false);
      setConfirm(null);
    }
  };

  const renderSlot = (slotId: string, autoSlot = false) => {
    const env = findSave(slotId);
    const kind = autoSlot ? '自动' : slotId === QUICK_SLOT ? '快速' : '手动';
    if (!env) {
      return (
        <article className="slot-card slot-card--empty" key={slotId} aria-label={`${slotLabel(slotId)}，空`}>
          <div className="slot-head">
            <span className="slot-kind">{kind}</span>
            <h3 className="slot-title">{slotLabel(slotId)}</h3>
          </div>
          <p className="slot-empty-text">
            {autoSlot ? '下一次自动存档会写入此处。' : '尚未写入命簿。'}
          </p>
          <div className="slot-actions">
            {!autoSlot && world && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={busy}
                onClick={() => (slotId === QUICK_SLOT ? beginQuickSave() : beginSaveManual(slotId))}
                data-testid={`save-${slotId}`}
              >
                <Icon name="save" size={15} />
                保存至此
              </button>
            )}
            {autoSlot && <span className="slot-hint">自动轮换 · 保留最新 3 份</span>}
          </div>
        </article>
      );
    }
    const meta = env.meta;
    return (
      <article className={`slot-card ${meta.isAlive ? '' : 'slot-card--ending'}`} key={slotId} aria-label={`${slotLabel(slotId)}，${meta.characterName}`}>
        <div className="slot-head">
          <span className="slot-kind">{kind}</span>
          <h3 className="slot-title">{slotLabel(slotId)}</h3>
          {!meta.isAlive && <Chip tone="muted">已终</Chip>}
        </div>
        <div className="slot-main">
          <p className="slot-name">{meta.characterName}</p>
          <p className="slot-meta">
            {meta.originLabel} · {meta.realmLabel}·{meta.stageLabel} · {meta.age} 岁
          </p>
          <p className="slot-meta slot-meta--dim">
            {meta.worldDateLabel} · {meta.locationName}
          </p>
          <p className="slot-summary">{meta.summary}</p>
          <p className="slot-time">
            <Icon name="hourglass" size={13} /> {formatUpdatedAt(env.updatedAt)}
            {meta.endingLabel ? ` · 结局：${meta.endingLabel}` : ''}
          </p>
        </div>
        <div className="slot-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy}
            onClick={() => beginLoad(env)}
            data-testid={`load-${slotId}`}
          >
            <Icon name="play" size={14} />
            读取
          </button>
          {!autoSlot && world && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy}
              onClick={() => (slotId === QUICK_SLOT ? beginQuickSave() : beginSaveManual(slotId))}
              data-testid={`overwrite-${slotId}`}
            >
              <Icon name="save" size={14} />
              覆盖保存
            </button>
          )}
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => exportOne(env)} data-testid={`export-${slotId}`}>
            <Icon name="download" size={14} />
            导出
          </button>
          <button type="button" className="btn btn-quiet btn-sm btn-quiet-danger" onClick={() => beginDelete(env)} disabled={busy} data-testid={`delete-${slotId}`}>
            <Icon name="trash" size={14} />
            删除
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="page saves-page">
      <PageHead
        eyebrow="存档 · 本地命簿"
        title="本地命簿"
        actions={
          <div className="saves-head-actions">
            {world && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={beginQuickSave} disabled={busy} data-testid="quick-save">
                <Icon name="save" size={16} />
                快速保存
              </button>
            )}
            {!world && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void goTitle()}>
                <Icon name="arrowLeft" size={16} />
                返回标题
              </button>
            )}
          </div>
        }
      />

      {storageWarning && (
        <div className="inline-warning" role="alert">
          <Icon name="warning" size={16} />
          <span>{storageWarning}</span>
        </div>
      )}

      <div className="saves-toolbar card">
        <div className="saves-toolbar-text">
          <span>
            {world
              ? `当前：${world.characters.find((c) => c.id === world.playerId)?.name ?? '—'} · 自动存档`
              : '未载入命簿 · 可读取或导入'}
          </span>
        </div>
        <div className="saves-toolbar-buttons">
          <label className="btn btn-secondary file-button">
            <Icon name="upload" size={16} />
            导入
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(event) => void handleFileSelected(event)}
              data-testid="import-save-input"
              aria-label="选择要导入的存档文件"
            />
          </label>
          <button type="button" className="btn btn-quiet" onClick={() => void refreshSaves()} data-testid="refresh-saves">
            <Icon name="reset" size={15} />
            刷新
          </button>
        </div>
      </div>

      {importError && (
        <div className="inline-warning" role="alert" data-testid="import-error">
          <Icon name="warning" size={16} />
          <span>{importError}</span>
        </div>
      )}

      <ScreenTabs
        ariaLabel="存档分类"
        initialId="manual"
        activeId={saveTab}
        onActiveChange={setSaveTab}
        items={[
          {
            id: 'manual',
            label: '手动',
            badge: '6',
            content: (
              <div className="saves-deck">
                <Pager
                  page={Math.min(manualPage, MANUAL_SLOTS.length - 1)}
                  total={MANUAL_SLOTS.length}
                  onChange={setManualPage}
                  label="手动存档"
                  testId="saves-manual-pager"
                />
                <div className="slot-grid slot-grid--single">
                  {renderSlot(MANUAL_SLOTS[Math.min(manualPage, MANUAL_SLOTS.length - 1)])}
                </div>
              </div>
            ),
          },
          {
            id: 'auto',
            label: '自动',
            badge: '3',
            content: (
              <div className="saves-deck">
                <Pager
                  page={Math.min(autoPage, AUTO_SLOTS.length - 1)}
                  total={AUTO_SLOTS.length}
                  onChange={setAutoPage}
                  label="自动存档"
                  testId="saves-auto-pager"
                />
                <div className="slot-grid slot-grid--single">
                  {renderSlot(AUTO_SLOTS[Math.min(autoPage, AUTO_SLOTS.length - 1)], true)}
                </div>
                <p className="saves-inline-note">每个检查点、行动结束、事件选择后自动写入；最新 3 份轮换。</p>
              </div>
            ),
          },
          {
            id: 'quick',
            label: '快速',
            content: (
              <div className="saves-deck">
                <div className="slot-grid slot-grid--single">{renderSlot(QUICK_SLOT)}</div>
                <p className="saves-inline-note">快速档只有一个槽位，可在行动途中快速落笔。</p>
              </div>
            ),
          },
          {
            id: 'info',
            label: '说明',
            content: (
              <div className="saves-info card">
                <p><Icon name="save" size={15} /> 手动 6 槽、快速 1 档、自动 3 份轮换；存档只存在此浏览器本地。</p>
                <p><Icon name="download" size={15} /> 导出的 JSON 含完整命簿；导入前会校验格式、版本与校验和，不会执行文件内容。</p>
                <p><Icon name="eye" size={15} /> 不同浏览器、来源或设备不会自动共享；清站点数据或无痕模式会丢失本地档。</p>
                <p><Icon name="warning" size={15} /> 重要进度请定期导出；当前不提供云存档。</p>
              </div>
            ),
          },
        ]}
      />

      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          confirmLabel={confirm.confirmLabel}
          danger={confirm.danger}
          busy={confirmBusy}
          onConfirm={() => void runConfirm()}
          onCancel={() => {
            if (!confirmBusy) setConfirm(null);
          }}
        >
          <p>{confirm.message}</p>
        </ConfirmDialog>
      )}

      {importResult && (
        <Modal
          title="导入存档确认"
          subtitle={`文件：${importResult.fileName}`}
          icon="upload"
          tone="normal"
          onClose={() => {
            if (!importing) setImportResult(null);
          }}
          size="md"
          testId="import-preview-modal"
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setImportResult(null)} disabled={importing}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void confirmImport()}
                disabled={importing}
                data-autofocus="true"
                data-testid="confirm-import"
              >
                <Icon name="check" size={17} />
                {importing ? '写入中…' : `写入${slotLabel(importTarget)}`}
              </button>
            </>
          }
        >
          <div className="import-preview">
            <div className="import-check">
              <Icon name="check" size={16} /> 格式、版本与校验和均已通过
            </div>
            <div className="import-char">
              <strong>{importResult.envelope.meta.characterName}</strong>
              <span>
                {importResult.envelope.meta.originLabel} · {importResult.envelope.meta.realmLabel}·
                {importResult.envelope.meta.stageLabel} · {importResult.envelope.meta.age} 岁
              </span>
            </div>
            <dl className="preview-grid">
              <div>
                <dt>太虚历</dt>
                <dd>{importResult.envelope.meta.worldDateLabel}</dd>
              </div>
              <div>
                <dt>地点</dt>
                <dd>{importResult.envelope.meta.locationName}</dd>
              </div>
              <div>
                <dt>状态</dt>
                <dd>{importResult.envelope.meta.isAlive ? '仍在修行' : `已终：${importResult.envelope.meta.endingLabel ?? '结局'}`}</dd>
              </div>
              <div>
                <dt>存档时间</dt>
                <dd>{formatUpdatedAt(importResult.envelope.updatedAt)}</dd>
              </div>
              <div>
                <dt>内容版本</dt>
                <dd>{importResult.envelope.contentVersion}</dd>
              </div>
              <div>
                <dt>校验算法</dt>
                <dd>{importResult.envelope.checksum.algorithm}</dd>
              </div>
            </dl>
            <p className="long-text">{importResult.envelope.meta.summary}</p>
            <div className="field">
              <label className="field-label" htmlFor="import-target">
                导入到哪个手动槽位？
              </label>
              <select
                id="import-target"
                className="text-input"
                value={importTarget}
                onChange={(event) => setImportTarget(event.target.value)}
                data-testid="import-target"
              >
                {MANUAL_SLOTS.map((slotId) => (
                  <option key={slotId} value={slotId}>
                    {slotLabel(slotId)}
                    {findSave(slotId) ? ` · 已占用（将覆盖「${findSave(slotId)?.meta.characterName}」）` : ' · 空'}
                  </option>
                ))}
              </select>
              {manualOccupied && (
                <p className="field-error">
                  所选槽位已有命簿，确认导入会覆盖它。如需保留旧档，请先在列表里导出。
                </p>
              )}
            </div>
            <p className="field-hint">导入后不会自动读取；请回到列表点击该槽位的“读取”。</p>
          </div>
        </Modal>
      )}
    </div>
  );
}
