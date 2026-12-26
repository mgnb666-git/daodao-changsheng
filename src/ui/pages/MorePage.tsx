import { useState } from 'react';
import { useSession } from '../../app/session';
import { APP_VERSION, CONTENT_VERSION, SCHEMA_VERSION } from '../../app/version';
import { ConfirmDialog, Icon, Modal, PageHead } from '../components/common';

export function MorePage() {
  const world = useSession((s) => s.world);
  const navigate = useSession((s) => s.navigate);
  const goTitle = useSession((s) => s.goTitle);
  const busy = useSession((s) => s.busy);
  const saves = useSession((s) => s.saves);
  const [confirmTitle, setConfirmTitle] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  const autoCount = saves.filter((env) => env.slotKind === 'auto').length;
  const manualCount = saves.filter((env) => env.slotKind === 'manual').length;
  const player = world?.characters.find((c) => c.id === world.playerId);

  return (
    <div className="page more-page">
      <PageHead eyebrow="更多 · 归途" title="门与路" />

      <div className="more-grid">
        <button type="button" className="card more-link-card" onClick={() => navigate('saves')} data-testid="more-saves">
          <span className="more-icon">
            <Icon name="save" size={24} />
          </span>
          <span className="more-link-body">
            <strong>存档管理</strong>
            <span>自动档 {autoCount}/3 · 手动档 {manualCount}/6 · 快速档 1</span>
            <small>读取、保存、覆盖、删除、导出与导入</small>
          </span>
          <Icon name="chevronRight" size={20} />
        </button>

        <button type="button" className="card more-link-card" onClick={() => navigate('help')} data-testid="more-help">
          <span className="more-icon">
            <Icon name="help" size={24} />
          </span>
          <span className="more-link-body">
            <strong>帮助与版本</strong>
            <span>玩法、公式、快捷键与 P2A 范围</span>
            <small>不把未完成的内容说成已完成</small>
          </span>
          <Icon name="chevronRight" size={20} />
        </button>

        <button type="button" className="card more-link-card" onClick={() => setAboutOpen(true)} data-testid="more-about">
          <span className="more-icon">
            <Icon name="seal" size={24} />
          </span>
          <span className="more-link-body">
            <strong>关于此卷</strong>
            <span>大道长生 · P2A v{APP_VERSION}</span>
            <small>版本、玩法范围与在线地址</small>
          </span>
          <Icon name="chevronRight" size={20} />
        </button>

        <button
          type="button"
          className="card more-link-card more-link-card--danger"
          onClick={() => setConfirmTitle(true)}
          disabled={busy}
          data-testid="more-title"
        >
          <span className="more-icon">
            <Icon name="arrowLeft" size={24} />
          </span>
          <span className="more-link-body">
            <strong>返回标题 · 暂合此卷</strong>
            <span>{world ? '当前进度会自动存档，手动存档不受影响' : '当前没有载入命簿'}</span>
            <small>可稍后从标题页继续此世，或读取其他存档</small>
          </span>
          <Icon name="chevronRight" size={20} />
        </button>
      </div>

      {aboutOpen && (
        <Modal
          title="关于此卷"
          subtitle="大道长生 · P2A 世界一角"
          icon="seal"
          size="md"
          testId="more-about-modal"
          onClose={() => setAboutOpen(false)}
        >
          <div className="more-about">
            <p>
              《大道长生》是一款单机、离线、移动端优先的文字修仙人生模拟器。P1「核心修炼卷」开放凡人→炼气→筑基的完整修炼、8
              个个人事件、破境与基础死亡、本地存档；P2A「世界一角」可玩切片进一步开放玄洲七域、16 子地点与 8 条路线、24
              名各行其是的 NPC、关系互动、1v1 回合战斗与四类天下事件。没有联网、账号、内购与广告。
            </p>
            <p>
              当前命途：{player ? `${player.name} · ${player.originLabel}` : '尚未入世'} · 游戏版本 v{APP_VERSION} · 内容版本{' '}
              {CONTENT_VERSION} · 存档结构 v{SCHEMA_VERSION}
            </p>
            <p>
              在线试玩：https://mgnb666-git.github.io/dadao-changsheng/
              <br />
              源码：https://github.com/mgnb666-git/dadao-changsheng
            </p>
          </div>
        </Modal>
      )}

      {confirmTitle && (
        <ConfirmDialog
          title="返回标题并暂合此卷？"
          confirmLabel="返回标题"
          cancelLabel="继续修行"
          onCancel={() => setConfirmTitle(false)}
          onConfirm={() => {
            setConfirmTitle(false);
            void goTitle();
          }}
        >
          <p>返回标题前会把当前进度写入自动存档。手动存档、快速存档与设置不会受影响。</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
