import { useSession } from '../../app/session';
import { P2A_NPCS, P2A_REGIONS, P2A_ROUTES, P2A_SUBLOCATIONS } from '../../content/p2a';
import { activeEvents, P2A_ENEMY_BY_ID } from '../../engine/p2a';
import { Chip, Icon, PageHead } from '../components/common';

export function MapPage() {
  const world = useSession((s) => s.world);
  const busy = useSession((s) => s.busy);
  const runCommand = useSession((s) => s.runCommand);
  const navigate = useSession((s) => s.navigate);
  if (!world?.p2a) {
    return (
      <div className="page p2-page" data-testid="p2-map-page">
        <PageHead eyebrow="天下 · 舆图" title="舆图未展" lead="P2A 世界数据尚未初始化。" />
      </div>
    );
  }
  const state = world.p2a;
  const currentSub = P2A_SUBLOCATIONS.find((sub) => sub.id === state.location.sublocationId);
  const currentRegion = P2A_REGIONS.find((region) => region.id === state.location.regionId);
  if (!currentSub || !currentRegion) return null;
  const day = world.clock.absoluteDay;
  const events = activeEvents(state);
  const blocked = busy || Boolean(world.pendingDecision) || Boolean(world.currentAction) || Boolean(world.ending) || Boolean(state.activeCombat);
  const localSubs = P2A_SUBLOCATIONS.filter((sub) => sub.regionId === currentRegion.id);
  const localNpcs = Object.values(state.npcs).filter(
    (npc) => npc.alive && npc.regionId === currentRegion.id,
  );
  const encounterNames = currentRegion.encounters
    .map((id) => P2A_ENEMY_BY_ID[id]?.name ?? id)
    .join('、');

  return (
    <div className="page p2-page p2-map-page" data-testid="p2-map-page">
      <PageHead
        eyebrow="天下 · 舆图"
        title="玄洲七域，一隅风起"
        lead="区域只是山河的名字；你此刻所立之处，才是有风有人的地方。出发、探索、赶路，都会让世界往前走。"
      />
      <div className="p2-head-actions">
        <button type="button" className="btn btn-secondary" onClick={() => navigate('worldlog')} data-testid="p2-map-worldlog">
          <Icon name="seal" size={17} /> 天下纪事 · {events.length}
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => navigate('npcs')} data-testid="p2-map-npcs">
          <Icon name="user" size={17} /> 江湖众生
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => navigate('home')}>
          <Icon name="home" size={17} /> 回洞府
        </button>
      </div>

      <section className="card p2-card p2-current-card" aria-label="当前所在">
        <div className="p2-card-head">
          <div>
            <p className="p2-kicker">此时此地</p>
            <h2 className="p2-title" data-testid="p2-current-location">
              {currentRegion.name} · {currentSub.name}
            </h2>
            <p className="p2-muted">{currentSub.description}</p>
          </div>
          <div className="p2-badge-col">
            <Chip>灵气 {currentRegion.qiLevel}（×{currentRegion.qiMult.toFixed(2)}）</Chip>
            <Chip>危险 {currentRegion.danger}</Chip>
            <Chip>{currentRegion.layer} 层内容</Chip>
          </div>
        </div>
        <p className="p2-meta">
          控制势力：{currentRegion.control} · 第 {day} 日 · 此地资源：{currentRegion.resources.join('、')} · 常见遭遇：{encounterNames}
        </p>
        <div className="p2-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={blocked}
            onClick={() => void runCommand({ type: 'p2Explore', mode: 'near' })}
            data-testid="p2-explore-near"
          >
            <Icon name="eye" size={17} /> 近处看看 · 1 日
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={blocked}
            onClick={() => void runCommand({ type: 'p2Explore', mode: 'deep' })}
            data-testid="p2-explore-deep"
          >
            <Icon name="sparkle" size={17} /> 深入探查 · 3 日
          </button>
        </div>
        <p className="p2-hint">
          探索可能获得碎灵石、丹药或遭遇战；同一地点反复搜刮会逐渐枯竭，遭遇风险也会升高。
        </p>
      </section>

      <section className="p2-section" aria-labelledby="p2-local-heading">
        <div className="p2-section-head">
          <h2 id="p2-local-heading" className="section-title">
            <span className="section-mark" aria-hidden="true" />
            {currentRegion.name} · 子地点
          </h2>
          <span className="p2-muted">区域内步行 1 日；跨区域须走下方路线</span>
        </div>
        <div className="p2-grid">
          {localSubs.map((sub) => {
            const isCurrent = sub.id === currentSub.id;
            const subEvents = events.filter((event) => event.sublocationId === sub.id);
            const npcsHere = localNpcs.filter((npc) => npc.sublocationId === sub.id);
            return (
              <article
                key={sub.id}
                className={`card p2-card p2-sub-card ${isCurrent ? 'p2-sub-card--current' : ''}`}
                data-testid={`p2-sub-${sub.id}`}
              >
                <div className="p2-card-head">
                  <h3>{sub.name}</h3>
                  {isCurrent ? <span className="p2-tag p2-tag--current">当前所在</span> : <span className="p2-muted">{sub.kind}</span>}
                </div>
                <p className="p2-muted">{sub.description}</p>
                <div className="p2-tags">
                  {sub.tags.map((tag) => (
                    <span className="p2-tag" key={tag}>{tag}</span>
                  ))}
                  {sub.dangerModifier > 0 && <span className="p2-tag p2-tag--warn">危险 +{sub.dangerModifier}</span>}
                </div>
                {subEvents.length > 0 && (
                  <p className="p2-warn">天下事：{subEvents.map((event) => event.title).join('、')}</p>
                )}
                {npcsHere.length > 0 && (
                  <p className="p2-muted">此处人物：{npcsHere.map((npc) => npc.name).join('、')}</p>
                )}
                {!isCurrent && (
                  <div className="p2-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={blocked}
                      onClick={() => void runCommand({ type: 'p2LocalMove', toSublocationId: sub.id })}
                      data-testid={`p2-move-${sub.id}`}
                    >
                      <Icon name="arrowRight" size={15} /> 步行前往 · 1 日
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section className="p2-section" aria-labelledby="p2-routes-heading">
        <div className="p2-section-head">
          <h2 id="p2-routes-heading" className="section-title">
            <span className="section-mark" aria-hidden="true" />
            八条跨域路线
          </h2>
        </div>
        <div className="p2-route-list">
          {P2A_ROUTES.map((route) => {
            const from = P2A_SUBLOCATIONS.find((sub) => sub.id === route.fromSublocationId);
            const to = P2A_SUBLOCATIONS.find((sub) => sub.id === route.toSublocationId);
            const atFrom = state.location.sublocationId === route.fromSublocationId;
            const atTo = state.location.sublocationId === route.toSublocationId;
            const atEndpoint = atFrom || atTo;
            const routeState = state.routeStates[route.id];
            const destination = atFrom ? to : atTo ? from : null;
            const risk = (route.dangerModifier ?? 0) + (currentRegion.danger >= 3 ? 1 : 0);
            return (
              <article key={route.id} className={`card p2-route-card ${atEndpoint ? 'p2-route-card--ready' : ''}`} data-testid={`p2-route-${route.id}`}>
                <div className="p2-route-main">
                  <h3>{route.name}</h3>
                  <p className="p2-muted">{from?.name} ⇄ {to?.name} · 全路线 {route.days} 日 · 危险修正 +{route.dangerModifier}</p>
                  <p className="p2-muted">{route.description}</p>
                  {risk >= 2 && <p className="p2-warn">凶险：此路可能遭遇强敌，出发前请备好回春丹并量力而行。</p>}
                  {routeState?.status === 'risky' && !atEndpoint && <span className="p2-tag p2-tag--warn">险道</span>}
                </div>
                <div className="p2-actions">
                  {atEndpoint && destination ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={blocked || routeState?.status === 'blocked'}
                      onClick={() => void runCommand({ type: 'p2Travel', routeId: route.id })}
                      data-testid={`p2-travel-${route.id}`}
                    >
                      <Icon name="arrowRight" size={15} /> 出发前往{destination.name} · {route.days} 日
                    </button>
                  ) : (
                    <span className="p2-muted">需先到{from?.name}或{to?.name}方可启程</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="p2-section" aria-labelledby="p2-regions-heading">
        <div className="p2-section-head">
          <h2 id="p2-regions-heading" className="section-title">
            <span className="section-mark" aria-hidden="true" />
            玄洲七域
          </h2>
          <span className="p2-muted">其余六域将在 P2B 开放</span>
        </div>
        <div className="p2-grid">
          {P2A_REGIONS.map((region) => {
            const regionEvents = events.filter((event) => event.regionId === region.id);
            const isCurrent = region.id === currentRegion.id;
            const regionNpcs = P2A_NPCS.filter((npc) => npc.regionId === region.id);
            return (
              <article
                key={region.id}
                className={`card p2-card ${isCurrent ? 'p2-sub-card--current' : ''}`}
                data-testid={`p2-region-${region.id}`}
              >
                <div className="p2-card-head">
                  <h3>{region.name}</h3>
                  <span className="p2-tag">{region.layer} 层</span>
                </div>
                <p className="p2-muted">{region.description}</p>
                <p className="p2-meta">
                  灵气 {region.qiLevel}（×{region.qiMult.toFixed(2)}） · 危险 {region.danger} · {region.control}
                </p>
                <p className="p2-meta">
                  子地点：{P2A_SUBLOCATIONS.filter((sub) => sub.regionId === region.id).map((sub) => sub.name).join('、')}
                </p>
                <p className="p2-meta">常驻人物：{regionNpcs.map((npc) => npc.name).join('、')}</p>
                {regionEvents.length > 0 && (
                  <p className="p2-warn">天下事：{regionEvents.map((event) => event.title).join('、')}</p>
                )}
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
