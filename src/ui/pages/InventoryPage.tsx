import { ITEM_BY_ID } from '../../content';
import { canTakePill, getPhysiqueFor, getPillEffectMultiplier, getStageRequirement } from '../../engine';
import type { ItemDefId } from '../../engine/types';
import { useSession } from '../../app/session';
import { Chip, Icon, PageHead, ProgressBar } from '../components/common';

const ITEM_KIND_LABELS: Record<string, string> = {
  cultivation_pill: '修炼丹',
  healing_pill: '疗伤丹',
  calming_pill: '静心丹',
  breakthrough_pill: '破境丹',
};

export function InventoryPage() {
  const world = useSession((s) => s.world);
  const busy = useSession((s) => s.busy);
  const runCommand = useSession((s) => s.runCommand);
  if (!world) return null;
  const player = world.characters.find((c) => c.id === world.playerId) ?? world.characters[0];
  const account = world.accounts.find((item) => item.ownerRef.id === player.id);
  const stones = account?.stones ?? 0;
  const inventory = world.items.filter((item) => item.ownerRef.id === player.id && item.qty > 0);
  const req = getStageRequirement(player);

  return (
    <div className="page inventory-page">
      <PageHead
        eyebrow="行囊 · 随身之物"
        title="一囊风月，半瓶丹药"
        lead="P1 开放基础行囊与丹药。物品都会真实消耗；丹药会累积丹毒，修至圆满时不宜再服增修丹。"
      />

      <div className="inventory-top">
        <section className="card currency-card" aria-label="碎灵石">
          <div className="currency-icon" aria-hidden="true">
            <Icon name="seal" size={26} />
          </div>
          <div>
            <p className="kicker">碎灵石</p>
            <p className="currency-value">{stones.toLocaleString('zh-CN')}</p>
            <p className="field-hint">P1 仅用于部分事件中的交换，不设商店与交易市场。</p>
          </div>
        </section>

        <section className="card toxicity-card" aria-label="丹毒状态">
          <div className="toxicity-head">
            <div>
              <p className="kicker">丹毒</p>
              <p className="toxicity-value">{player.pillToxicity} <small>/ 100</small></p>
            </div>
            <Chip tone={player.pillToxicity >= 60 ? 'danger' : player.pillToxicity >= 20 ? 'gold' : 'jade'}>
              {player.pillToxicity >= 60 ? '积毒已深' : player.pillToxicity >= 20 ? '略有积毒' : '丹毒尚轻'}
            </Chip>
          </div>
          <ProgressBar value={player.pillToxicity} max={100} tone={player.pillToxicity >= 60 ? 'cinnabar' : 'gold'} label="丹毒" />
          <p className="field-hint">
            丹药效果 ×{getPillEffectMultiplier(player).toFixed(2)} · 破境 −{Math.min(12, Math.floor(player.pillToxicity * 0.1))} · 修炼 ×{Math.max(0.8, 1 - player.pillToxicity / 500).toFixed(2)}。每日自然消退 1 点；凡体丹毒累积 ×0.8。
          </p>
        </section>
      </div>

      <section className="card inventory-list-card" aria-labelledby="inventory-heading">
        <div className="section-heading-row">
          <h2 id="inventory-heading" className="section-title">
            <span className="section-mark" aria-hidden="true" />
            丹药与随身物
          </h2>
          <span className="muted">{inventory.reduce((sum, item) => sum + item.qty, 0)} 件</span>
        </div>
        {inventory.length === 0 ? (
          <div className="empty-state">
            <Icon name="bag" size={32} />
            <p className="empty-state-title">行囊空空</p>
            <p className="empty-state-text">修炼丹与伤药可在尘缘历练中获得；初始行囊由出身决定。</p>
            <button type="button" className="btn btn-secondary" onClick={() => useSession.getState().navigate('cultivation')}>
              去尘缘历练
              <Icon name="arrowRight" size={15} />
            </button>
          </div>
        ) : (
          <ul className="item-list">
            {inventory.map((item) => {
              const def = ITEM_BY_ID[item.defId as ItemDefId];
              if (!def) return null;
              const disabledReason = canTakePill(world, player, item.defId);
              const isBreakthrough = def.kind === 'breakthrough_pill';
              return (
                <li className="item-card" key={item.uid}>
                  <div className="item-mark" aria-hidden="true">
                    <Icon name={isBreakthrough ? 'sparkle' : def.kind === 'healing_pill' ? 'heart' : def.kind === 'calming_pill' ? 'moon' : 'leaf'} size={22} />
                  </div>
                  <div className="item-main">
                    <div className="item-head">
                      <h3 className="item-name">{def.name}</h3>
                      <span className="item-qty">×{item.qty}</span>
                      <Chip tone="muted">{ITEM_KIND_LABELS[def.kind]}</Chip>
                    </div>
                    <p className="item-desc">{def.description}</p>
                    <div className="item-meta">
                      {def.toxicity > 0 && <span>服后丹毒 +{Math.max(1, Math.round(def.toxicity * getPhysiqueFor(player).pillToxicityMult))}</span>}
                      {def.kind === 'cultivation_pill' && (
                        <span>
                          当前约增修为 {Math.max(1, Math.round((req * (def.cultivationPct ?? 12) * getPillEffectMultiplier(player)) / 100))}（按当前小境需求）
                        </span>
                      )}
                      {def.kind === 'healing_pill' && <span>恢复 35% 生命</span>}
                      {def.kind === 'calming_pill' && <span>心魔 −8</span>}
                      {isBreakthrough && <span>炼气→筑基时 +20 个百分点 · 失败严重度 −1</span>}
                    </div>
                    {disabledReason && !isBreakthrough && <p className="item-disabled"><Icon name="warning" size={14} /> {disabledReason}</p>}
                  </div>
                  <div className="item-action">
                    {isBreakthrough ? (
                      <span className="item-tag">破境时使用</span>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={busy || Boolean(disabledReason)}
                        onClick={() => void runCommand({ type: 'startAction', action: 'takePill', pillDefId: item.defId })}
                        data-testid={`inventory-use-${def.id}`}
                      >
                        服用
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="field-hint inventory-note">
          <Icon name="eye" size={14} /> 装备、炼丹、商店与交易将在后续阶段开放。本阶段不设尚未作用的装备栏。
        </p>
      </section>
    </div>
  );
}
