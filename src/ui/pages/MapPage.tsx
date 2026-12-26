import { useEffect, useMemo, useState } from 'react';
import { useSession } from '../../app/session';
import { P2A_REGIONS, P2A_ROUTES, P2A_SUBLOCATIONS } from '../../content/p2a';
import {
  activeEvents,
  P2A_ENEMY_BY_ID,
  P2A_REGION_BY_ID,
  P2A_ROUTE_BY_ID,
  P2A_SUBLOCATION_BY_ID,
} from '../../engine/p2a';
import type { P2ARegionDef, P2ARouteDef, P2ASublocationDef, P2AState } from '../../engine/p2a';
import { Icon, Pager } from '../components/common';
import { P2WorldMap } from '../components/P2WorldMap';
import '../styles/p2-map.css';

type SheetTab = 'action' | 'info' | 'routes';

type MapView =
  | { kind: 'sub'; subId: string; tab: SheetTab }
  | { kind: 'region'; regionId: string; tab: 'info' | 'routes' }
  | { kind: 'route'; routeId: string };

const ROUTES_PER_PAGE = 3;

function regionQi(state: P2AState, region: P2ARegionDef): number {
  return state.regionStates?.[region.id]?.qi ?? region.qiLevel;
}

function regionDanger(state: P2AState, region: P2ARegionDef): number {
  return state.regionStates?.[region.id]?.danger ?? region.danger;
}

function regionControl(state: P2AState, region: P2ARegionDef): string {
  return state.regionStates?.[region.id]?.control ?? region.control;
}

function statusWord(status: string): string {
  if (status === 'blocked') return '阻断';
  if (status === 'risky') return '险道';
  return '畅通';
}

function currentSubAction(subId: string): MapView {
  return { kind: 'sub', subId, tab: 'action' };
}

export function MapPage() {
  const world = useSession((s) => s.world);
  const busy = useSession((s) => s.busy);
  const runCommand = useSession((s) => s.runCommand);
  const navigate = useSession((s) => s.navigate);

  const state = world?.p2a ?? null;
  const fallbackSub = P2A_SUBLOCATIONS[0];
  const currentSub = (state && P2A_SUBLOCATION_BY_ID[state.location.sublocationId]) || fallbackSub;
  const currentRegion =
    (state && P2A_REGION_BY_ID[state.location.regionId]) || P2A_REGION_BY_ID[currentSub.regionId] || P2A_REGIONS[0];
  const currentSubId = currentSub.id;
  const currentRegionId = currentRegion.id;

  const [view, setView] = useState<MapView>(() => currentSubAction(currentSubId));
  const [regionFocus, setRegionFocus] = useState<string>(currentRegionId);
  const [sheetOpen, setSheetOpen] = useState(true);
  const [routePage, setRoutePage] = useState(0);
  const [routeReturn, setRouteReturn] = useState<MapView | null>(null);

  // 走到新地方后，收起旧选择，回到「此刻此地」的行动面板。
  useEffect(() => {
    setRegionFocus(currentRegionId);
    setView(currentSubAction(currentSubId));
    setRouteReturn(null);
    setRoutePage(0);
    setSheetOpen(true);
  }, [currentSubId, currentRegionId]);

  const events = useMemo(() => (state ? activeEvents(state) : []), [state]);
  const liveNpcs = useMemo(() => (state ? Object.values(state.npcs ?? {}).filter((npc) => npc.alive) : []), [state]);

  if (!world || !state) {
    return (
      <div className="page p2-map-page" data-testid="p2-map-page">
        <div className="p2-map-frame p2-map-empty">
          <p className="p2-map-empty-kicker">天下 · 舆图</p>
          <h1>舆图未展</h1>
          <p>P2A 世界数据尚未初始化。回到洞府或刷新页面后再来展卷。</p>
        </div>
      </div>
    );
  }

  const day = world.clock.absoluteDay;
  const blocked =
    busy ||
    Boolean(world.pendingDecision) ||
    Boolean(world.currentAction) ||
    Boolean(world.ending) ||
    Boolean(state.activeCombat);

  const shownSubId = view.kind === 'sub' ? view.subId : null;
  const showSubs = (view.kind === 'sub' || view.kind === 'region') && view.tab !== 'routes';
  const selectedRouteId = view.kind === 'route' ? view.routeId : null;
  const totalRoutePages = Math.max(1, Math.ceil(P2A_ROUTES.length / ROUTES_PER_PAGE));
  const safeRoutePage = Math.min(routePage, totalRoutePages - 1);

  const routeInfo = (route: P2ARouteDef) => {
    const routeState = state.routeStates?.[route.id];
    const status = routeState?.status ?? 'open';
    const dangerModifier = routeState?.dangerModifier ?? route.dangerModifier ?? 0;
    const from = P2A_SUBLOCATION_BY_ID[route.fromSublocationId];
    const to = P2A_SUBLOCATION_BY_ID[route.toSublocationId];
    const atFrom = currentSubId === route.fromSublocationId;
    const atTo = currentSubId === route.toSublocationId;
    const destination = atFrom ? to : atTo ? from : null;
    const start = atFrom ? from : atTo ? to : null;
    const fromRegion = from ? P2A_REGION_BY_ID[from.regionId] : undefined;
    const toRegion = to ? P2A_REGION_BY_ID[to.regionId] : undefined;
    const risk = dangerModifier + (currentRegion.danger >= 3 ? 1 : 0);
    const index = P2A_ROUTES.findIndex((item) => item.id === route.id) + 1;
    return {
      route,
      from,
      to,
      fromRegion,
      toRegion,
      status,
      dangerModifier,
      atFrom,
      atTo,
      atEndpoint: atFrom || atTo,
      destination,
      start,
      risk,
      index,
    };
  };

  const goHere = () => {
    setRegionFocus(currentRegionId);
    setView(currentSubAction(currentSubId));
    setRouteReturn(null);
    setSheetOpen(true);
  };

  const openRegion = (regionId: string) => {
    setRegionFocus(regionId);
    setView({ kind: 'region', regionId, tab: 'info' });
    setRouteReturn(null);
    setSheetOpen(true);
  };

  const openSub = (subId: string) => {
    const sub = P2A_SUBLOCATION_BY_ID[subId];
    if (!sub) return;
    setRegionFocus(sub.regionId);
    setView({ kind: 'sub', subId, tab: 'action' });
    setRouteReturn(null);
    setSheetOpen(true);
  };

  const openRoute = (routeId: string) => {
    setRouteReturn(view);
    setView({ kind: 'route', routeId });
    setSheetOpen(true);
  };

  const selectTab = (tab: SheetTab) => {
    setRouteReturn(null);
    if (tab === 'routes') setRoutePage(0);
    setView((prev) => {
      if (prev.kind === 'sub') return { ...prev, tab };
      if (prev.kind === 'region') return { ...prev, tab: tab === 'routes' ? 'routes' : 'info' };
      return prev;
    });
  };

  const goBackFromRoute = () => {
    if (routeReturn) {
      setView(routeReturn);
      setRouteReturn(null);
    } else {
      setView(currentSubAction(currentSubId));
    }
    setSheetOpen(true);
  };

  const factsFor = (region: P2ARegionDef) => {
    const qi = regionQi(state, region);
    const danger = regionDanger(state, region);
    const control = regionControl(state, region);
    return (
      <div className="p2-map-facts" aria-label="区域风物">
        <span className="p2-map-fact">
          <i>灵气</i>
          <b>{qi}</b>
          <em>×{region.qiMult.toFixed(2)}</em>
        </span>
        <span className="p2-map-fact">
          <i>危险</i>
          <b>{danger}</b>
        </span>
        <span className="p2-map-fact">
          <i>层</i>
          <b>{region.layer}</b>
        </span>
        <span className="p2-map-fact p2-map-fact--control">
          <i>控制势力</i>
          <b>{control}</b>
        </span>
      </div>
    );
  };

  const presenceForSub = (sub: P2ASublocationDef) => {
    const npcsHere = liveNpcs.filter((npc) => npc.sublocationId === sub.id);
    const eventsHere = events.filter((event) => event.sublocationId === sub.id);
    return (
      <>
        <p className="p2-map-presence">
          <span className="p2-map-presence-key">此地人物</span>
          <span
            className="p2-map-presence-val"
            title={npcsHere.length ? npcsHere.map((npc) => npc.name).join('、') : '暂无人物'}
          >
            {npcsHere.length ? npcsHere.map((npc) => npc.name).join('、') : '暂无人踪'}
          </span>
        </p>
        <p className="p2-map-presence">
          <span className="p2-map-presence-key">天下事</span>
          <span
            className={`p2-map-presence-val ${eventsHere.length ? 'is-event' : ''}`}
            title={eventsHere.length ? eventsHere.map((event) => event.title).join('、') : '此刻无事'}
          >
            {eventsHere.length ? eventsHere.map((event) => event.title).join('、') : '此刻无事'}
          </span>
        </p>
      </>
    );
  };

  const presenceForRegion = (region: P2ARegionDef) => {
    const npcsHere = liveNpcs.filter((npc) => npc.regionId === region.id);
    const eventsHere = events.filter((event) => event.regionId === region.id);
    return (
      <>
        <p className="p2-map-presence">
          <span className="p2-map-presence-key">域内人物</span>
          <span
            className="p2-map-presence-val"
            title={npcsHere.length ? npcsHere.map((npc) => npc.name).join('、') : '暂无人踪'}
          >
            {npcsHere.length ? npcsHere.map((npc) => npc.name).join('、') : '暂无人踪'}
          </span>
        </p>
        <p className="p2-map-presence">
          <span className="p2-map-presence-key">天下事</span>
          <span
            className={`p2-map-presence-val ${eventsHere.length ? 'is-event' : ''}`}
            title={eventsHere.length ? eventsHere.map((event) => event.title).join('、') : '此刻无事'}
          >
            {eventsHere.length ? eventsHere.map((event) => event.title).join('、') : '此刻无事'}
          </span>
        </p>
      </>
    );
  };

  const travelButton = (route: P2ARouteDef, destination: P2ASublocationDef) => {
    const info = routeInfo(route);
    const disabled = blocked || info.status === 'blocked';
    return (
      <button
        key={`travel-${route.id}`}
        type="button"
        className="btn btn-primary p2-map-action-btn"
        disabled={disabled}
        onClick={() => void runCommand({ type: 'p2Travel', routeId: route.id })}
        data-testid={`p2-travel-${route.id}`}
        title={`出发前往${destination.name}，${route.days} 日${info.status === 'blocked' ? '（此路暂被阻断）' : `（${route.name}）`}`}
      >
        <Icon name="arrowRight" size={14} />
        <span>出发前往{destination.shortName}</span>
        <em className="p2-map-action-days">{route.days} 日</em>
      </button>
    );
  };

  const walkButton = (target: P2ASublocationDef, keyPrefix = 'move') => (
    <button
      key={`${keyPrefix}-${target.id}`}
      type="button"
      className="btn btn-secondary p2-map-action-btn"
      disabled={blocked}
      onClick={() => void runCommand({ type: 'p2LocalMove', toSublocationId: target.id })}
      data-testid={`p2-move-${target.id}`}
      title={`步行前往${target.name}，1 日`}
    >
      <Icon name="arrowRight" size={14} />
      <span>步行前往{target.shortName}</span>
      <em className="p2-map-action-days">1 日</em>
    </button>
  );

  const exploreRow = (
    <div className="p2-map-action-row p2-map-action-row--explore">
      <button
        type="button"
        className="btn btn-primary p2-map-action-btn"
        disabled={blocked}
        onClick={() => void runCommand({ type: 'p2Explore', mode: 'near' })}
        data-testid="p2-explore-near"
      >
        <Icon name="eye" size={14} />
        <span>近处看看 · 1 日</span>
      </button>
      <button
        type="button"
        className="btn btn-secondary p2-map-action-btn"
        disabled={blocked}
        onClick={() => void runCommand({ type: 'p2Explore', mode: 'deep' })}
        data-testid="p2-explore-deep"
      >
        <Icon name="sparkle" size={14} />
        <span>深入探查 · 3 日</span>
      </button>
    </div>
  );

  const subActionDeck = (sub: P2ASublocationDef) => {
    const isCurrentSub = sub.id === currentSubId;
    const sameRegion = sub.regionId === currentRegionId;
    const localMoves = isCurrentSub
      ? P2A_SUBLOCATIONS.filter((item) => item.regionId === sub.regionId && item.id !== sub.id)
      : sameRegion
        ? [sub]
        : [];
    const incidentRoutes = P2A_ROUTES.filter(
      (route) => route.fromSublocationId === sub.id || route.toSublocationId === sub.id,
    );
    const travelInfos = incidentRoutes
      .map(routeInfo)
      .filter((info) => info.atEndpoint && info.destination);
    const stuckInfos = incidentRoutes.map(routeInfo).filter((info) => !info.atEndpoint || !info.destination);

    const walkTargets: P2ASublocationDef[] = [];
    for (const info of stuckInfos) {
      for (const endpointId of [info.route.fromSublocationId, info.route.toSublocationId]) {
        const endpoint = P2A_SUBLOCATION_BY_ID[endpointId];
        if (!endpoint) continue;
        if (endpoint.regionId !== currentRegionId) continue;
        if (endpoint.id === currentSubId) continue;
        if (endpoint.id === sub.id) continue;
        if (walkTargets.some((item) => item.id === endpoint.id)) continue;
        walkTargets.push(endpoint);
      }
    }

    const hasAny = isCurrentSub || localMoves.length > 0 || travelInfos.length > 0 || stuckInfos.length > 0 || walkTargets.length > 0;
    if (!hasAny) {
      return (
        <div className="p2-map-hints">
          <p className="p2-map-hint">此地暂无可行行动。可点上方「此刻」回到当前所在，或去「行路」另择一条路线。</p>
        </div>
      );
    }

    return (
      <div className="p2-map-actions">
        {isCurrentSub && exploreRow}
        {localMoves.length > 0 && (
          <div className="p2-map-action-row p2-map-action-row--move">
            {localMoves.map((target) => walkButton(target, isCurrentSub ? 'move' : 'move-here'))}
          </div>
        )}
        {travelInfos.length > 0 && (
          <div className="p2-map-action-row p2-map-action-row--travel">
            {travelInfos.map((info) => (info.destination ? travelButton(info.route, info.destination) : null))}
          </div>
        )}
        {walkTargets.length > 0 && (
          <div className="p2-map-action-row p2-map-action-row--endpoint">
            {walkTargets.map((target) => walkButton(target, 'move-endpoint'))}
          </div>
        )}
        {stuckInfos.length > 0 && (
          <div className="p2-map-hints">
            {stuckInfos.map((info) => (
              <p key={info.route.id} className="p2-map-hint">
                <Icon name="warning" size={12} />
                <span>
                  需先到 {info.from?.shortName ?? '起点'} 或 {info.to?.shortName ?? '终点'}，方可启程走「{info.route.name}」。
                </span>
              </p>
            ))}
          </div>
        )}
        {!isCurrentSub && sameRegion && stuckInfos.length === 0 && travelInfos.length === 0 && (
          <p className="p2-map-note">同域步行只需 1 日；跨域须沿路线启程。</p>
        )}
      </div>
    );
  };

  const subInfoPanel = (sub: P2ASublocationDef) => {
    const region = P2A_REGION_BY_ID[sub.regionId] ?? currentRegion;
    const dangerMod = sub.dangerModifier;
    return (
      <div className="p2-map-info">
        {factsFor(region)}
        <div className="p2-map-tags" aria-label="地点标签">
          {sub.tags.map((tag) => (
            <span className="p2-map-tag" key={tag}>
              {tag}
            </span>
          ))}
          {dangerMod > 0 && <span className="p2-map-tag p2-map-tag--warn">危险 +{dangerMod}</span>}
          {!sub.tags.includes(sub.kind) && <span className="p2-map-tag p2-map-tag--kind">{sub.kind}</span>}
        </div>
        {presenceForSub(sub)}
      </div>
    );
  };

  const routesPanel = () => {
    const page = safeRoutePage;
    const pageRoutes = P2A_ROUTES.slice(page * ROUTES_PER_PAGE, page * ROUTES_PER_PAGE + ROUTES_PER_PAGE);
    return (
      <div className="p2-map-routes">
        <div className="p2-map-route-list" aria-label="八条跨域路线">
          {pageRoutes.map((route) => {
            const info = routeInfo(route);
            return (
              <button
                key={route.id}
                type="button"
                className={`p2-map-route-row is-${info.status} ${info.dangerModifier >= 2 || info.status === 'risky' ? 'is-risky' : ''}`}
                data-testid={`p2-route-${route.id}`}
                onClick={() => openRoute(route.id)}
                title={`${route.name}：${info.from?.name ?? ''} ⇄ ${info.to?.name ?? ''}，全程 ${route.days} 日，危险 +${info.dangerModifier}，${statusWord(info.status)}`}
              >
                <span className="p2-map-route-no" aria-hidden="true">
                  {info.index}
                </span>
                <span className="p2-map-route-main">
                  <strong>{route.name}</strong>
                  <small>
                    {info.from?.shortName ?? '—'} ⇄ {info.to?.shortName ?? '—'} · 危险 +{info.dangerModifier} · {statusWord(info.status)}
                  </small>
                </span>
                <span className="p2-map-route-side" aria-hidden="true">
                  <b>{route.days}日</b>
                  <i className={`is-${info.status}`}>{statusWord(info.status)}</i>
                </span>
              </button>
            );
          })}
        </div>
        <Pager
          page={page}
          total={totalRoutePages}
          onChange={(next) => setRoutePage(Math.max(0, Math.min(totalRoutePages - 1, next)))}
          label="行路分页"
          testId="p2-map-routes-pager"
        />
      </div>
    );
  };

  const regionPanel = (region: P2ARegionDef) => {
    const subsHere = P2A_SUBLOCATIONS.filter((sub) => sub.regionId === region.id);
    const enemies = region.encounters.map((id) => P2A_ENEMY_BY_ID[id]?.name ?? id).join('、');
    return (
      <div className="p2-map-info">
        <p className="p2-map-desc">{region.description}</p>
        {factsFor(region)}
        {presenceForRegion(region)}
        <p className="p2-map-presence">
          <span className="p2-map-presence-key">物产 · 常见遭遇</span>
          <span
            className="p2-map-presence-val"
            title={`物产：${region.resources.join('、')}；常见遭遇：${enemies}`}
          >
            {region.resources.join('、')}
          </span>
        </p>
        <div className="p2-map-sublinks" role="group" aria-label={`${region.name}域内地点`}>
          {subsHere.map((sub) => (
            <button
              key={sub.id}
              type="button"
              className={`p2-map-sublink ${sub.id === currentSubId ? 'is-current' : ''}`}
              data-testid={`p2-sub-link-${sub.id}`}
              onClick={() => openSub(sub.id)}
              title={`查看${sub.name}的详情`}
            >
              {sub.shortName}
              {sub.id === currentSubId && <i aria-hidden="true">此刻</i>}
            </button>
          ))}
        </div>
        <p className="p2-map-note">点选舆图上的地点，或上方匾额，展开详情与行动。</p>
      </div>
    );
  };

  let kicker = '';
  let title = '';
  let sheetTabs: { id: SheetTab; label: string }[] = [];
  let activeTab: SheetTab = 'action';
  let sheetBody: React.ReactNode = null;
  let sheetKind: 'sub' | 'region' | 'route' = 'sub';

  if (view.kind === 'sub') {
    const sub = P2A_SUBLOCATION_BY_ID[view.subId] ?? currentSub;
    const region = P2A_REGION_BY_ID[sub.regionId] ?? currentRegion;
    const isCurrentSub = sub.id === currentSubId;
    const sameRegion = sub.regionId === currentRegionId;
    kicker = `${isCurrentSub ? '当前所在' : sameRegion ? '同域地点' : '异地他乡'} · ${region.name}`;
    title = sub.name;
    sheetKind = 'sub';
    sheetTabs = [
      { id: 'action', label: '行动' },
      { id: 'info', label: '风物' },
      { id: 'routes', label: '行路' },
    ];
    activeTab = view.tab;
    sheetBody =
      view.tab === 'routes' ? (
        routesPanel()
      ) : (
        <>
          <p className="p2-map-subline" title={sub.description}>
            {sub.description}
          </p>
          {view.tab === 'action' ? subActionDeck(sub) : subInfoPanel(sub)}
        </>
      );
  } else if (view.kind === 'region') {
    const region = P2A_REGION_BY_ID[view.regionId] ?? currentRegion;
    kicker = `区域聚焦 · ${region.layer} 层`;
    title = region.name;
    sheetKind = 'region';
    sheetTabs = [
      { id: 'info', label: '风物' },
      { id: 'routes', label: '行路' },
    ];
    activeTab = view.tab;
    sheetBody = view.tab === 'routes' ? routesPanel() : regionPanel(region);
  } else {
    const route = P2A_ROUTE_BY_ID[view.routeId] ?? P2A_ROUTES[0];
    const info = routeInfo(route);
    kicker = `行路八线 · 第 ${info.index} 线`;
    title = route.name;
    sheetKind = 'route';
    const walkableEndpoints: P2ASublocationDef[] = [];
    if (!info.atEndpoint) {
      for (const endpointId of [route.fromSublocationId, route.toSublocationId]) {
        const endpoint = P2A_SUBLOCATION_BY_ID[endpointId];
        if (!endpoint) continue;
        if (endpoint.regionId !== currentRegionId) continue;
        if (endpoint.id === currentSubId) continue;
        walkableEndpoints.push(endpoint);
      }
    }
    const blockedRoute = info.status === 'blocked';
    const risky = info.status !== 'blocked' && (info.risk >= 2 || info.status === 'risky');
    sheetBody = (
      <>
        <p className="p2-map-desc">{route.description}</p>
        <div className="p2-map-facts">
          <span className="p2-map-fact">
            <i>全程</i>
            <b>{route.days}</b>
            <em>日</em>
          </span>
          <span className="p2-map-fact">
            <i>危险修正</i>
            <b>+{info.dangerModifier}</b>
          </span>
          <span className={`p2-map-fact p2-map-fact--status is-${info.status}`}>
            <i>路况</i>
            <b>{statusWord(info.status)}</b>
          </span>
        </div>
        <p className="p2-map-presence">
          <span className="p2-map-presence-key">两端</span>
          <span
            className="p2-map-presence-val"
            title={`${info.from?.name ?? ''}（${info.fromRegion?.name ?? ''}） ⇄ ${info.to?.name ?? ''}（${info.toRegion?.name ?? ''}）`}
          >
            {info.from?.shortName ?? '—'}（{info.fromRegion?.name ?? '—'}） ⇄ {info.to?.shortName ?? '—'}（{info.toRegion?.name ?? '—'}）
          </span>
        </p>
        {blockedRoute && (
          <p className="p2-map-warn">
            <Icon name="warning" size={13} /> 此路暂被阻断，须待路况转好再行。
          </p>
        )}
        {risky && (
          <p className="p2-map-warn">
            <Icon name="warning" size={13} /> 凶险：此路可能遭遇强敌，出发前请备好回春丹并量力而行。
          </p>
        )}
        {info.atEndpoint && info.destination ? (
          <>
            <div className="p2-map-action-row">
              {travelButton(route, info.destination)}
            </div>
            <p className="p2-map-note">
              自{info.start?.shortName ?? '此地'}启程，{route.days} 日后抵达{info.destination.name}
              {blockedRoute ? '。此路目下阻断。' : '。'}
            </p>
          </>
        ) : (
          <>
            <div className="p2-map-hints">
              <p className="p2-map-hint">
                <Icon name="warning" size={12} />
                <span>
                  需先到 {info.from?.shortName ?? '起点'} 或 {info.to?.shortName ?? '终点'} 方可启程；当前不在这条路线的端点。
                </span>
              </p>
            </div>
            {walkableEndpoints.length > 0 ? (
              <div className="p2-map-action-row p2-map-action-row--endpoint">
                {walkableEndpoints.map((endpoint) => walkButton(endpoint, 'move-route-endpoint'))}
              </div>
            ) : (
              <p className="p2-map-note">可先回「此刻」所在地，去「行路」另择一条能抵达端点的路线。</p>
            )}
          </>
        )}
      </>
    );
  }

  const tabsNode = sheetTabs.length > 0 && (
    <div className="p2-map-tabs" role="tablist" aria-label="地点详情分区">
      {sheetTabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={activeTab === tab.id}
          className={`p2-map-tab ${activeTab === tab.id ? 'is-active' : ''}`}
          data-testid={`p2-map-tab-${tab.id}`}
          onClick={() => selectTab(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="page p2-map-page" data-testid="p2-map-page">
      <div className="p2-map-frame">
        <div className="p2-map-viewport">
          <P2WorldMap
            state={state}
            events={events}
            focusedRegionId={regionFocus}
            selectedSubId={shownSubId}
            selectedRouteId={selectedRouteId}
            showSubs={showSubs}
            onSelectRegion={openRegion}
            onSelectSub={openSub}
            onSelectRoute={(routeId) => {
              setRouteReturn(null);
              setView({ kind: 'route', routeId });
              setSheetOpen(true);
            }}
          />

          <div className="p2-map-top">
            <button
              type="button"
              className="p2-map-here"
              onClick={goHere}
              data-testid="p2-map-here"
              title={`回到此刻所在：${currentRegion.name} ${currentSub.name}`}
            >
              <span className="p2-map-here-kicker">
                <span>玄洲七域舆图</span>
                <span className="p2-map-day">第 {day} 日</span>
              </span>
              <span className="p2-map-here-name" data-testid="p2-current-location">
                {currentRegion.name} · {currentSub.name}
              </span>
            </button>

            <nav className="p2-map-nav" aria-label="舆图入口">
              <button
                type="button"
                className="p2-map-nav-btn"
                onClick={() => navigate('worldlog')}
                data-testid="p2-map-worldlog"
                aria-label={`天下纪事，${events.length} 件天下事`}
                title="天下纪事"
              >
                <Icon name="seal" size={15} />
                <span>纪事</span>
                {events.length > 0 && (
                  <em className="p2-map-nav-count" aria-hidden="true">
                    {events.length}
                  </em>
                )}
              </button>
              <button
                type="button"
                className="p2-map-nav-btn"
                onClick={() => navigate('npcs')}
                data-testid="p2-map-npcs"
                aria-label="江湖众生"
                title="江湖众生"
              >
                <Icon name="user" size={15} />
                <span>众生</span>
              </button>
              <button
                type="button"
                className="p2-map-nav-btn"
                onClick={() => navigate('home')}
                data-testid="p2-map-home"
                aria-label="回洞府"
                title="回洞府"
              >
                <Icon name="home" size={15} />
                <span>洞府</span>
              </button>
            </nav>
          </div>

          {sheetOpen && (
            <div className="p2-map-legend" aria-hidden="true">
              <span>
                <i className="p2-map-legend-mark p2-map-legend-mark--event">事</i> 天下事
              </span>
              <span>
                <i className="p2-map-legend-mark p2-map-legend-mark--npc">人</i> 江湖客
              </span>
              <span className="p2-map-legend-hint">点线问路</span>
            </div>
          )}
        </div>

        {sheetOpen ? (
          <section
            className={`p2-map-sheet p2-map-sheet--${sheetKind}`}
            aria-label="地点详情"
            data-testid="p2-map-sheet"
          >
            <header className="p2-map-sheet-head">
              {view.kind === 'route' && (
                <button
                  type="button"
                  className="p2-map-sheet-iconbtn"
                  onClick={goBackFromRoute}
                  aria-label="返回上一视图"
                  data-testid="p2-map-back"
                >
                  <Icon name="arrowLeft" size={18} />
                </button>
              )}
              <div className="p2-map-sheet-heading">
                <p className="p2-map-sheet-kicker">{kicker}</p>
                <h2 className="p2-map-sheet-title">{title}</h2>
              </div>
              {tabsNode}
              <button
                type="button"
                className="p2-map-sheet-iconbtn p2-map-sheet-close"
                onClick={() => setSheetOpen(false)}
                aria-label="收起地点详情，露出整幅舆图"
                data-testid="p2-map-close"
              >
                <Icon name="close" size={18} />
              </button>
            </header>
            <div className="p2-map-sheet-body" role={tabsNode ? 'tabpanel' : undefined} aria-busy={blocked}>
              {sheetBody}
            </div>
          </section>
        ) : (
          <button
            type="button"
            className="p2-map-reopen"
            onClick={() => setSheetOpen(true)}
            data-testid="p2-map-reopen"
          >
            <Icon name="eye" size={15} /> 展开地点
          </button>
        )}
      </div>
    </div>
  );
}
