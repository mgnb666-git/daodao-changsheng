import { useSession } from '../../app/session';
import {
  activeEvents,
  P2A_REGION_BY_ID,
  P2A_SUBLOCATION_BY_ID,
} from '../../engine/p2a';

/** P2A playable-layer summary shown on Home. P1 home content stays untouched. */
export function P2HomeStrip() {
  const world = useSession((s) => s.world);
  const navigate = useSession((s) => s.navigate);
  if (!world?.p2a) return null;
  const state = world.p2a;
  const sub = P2A_SUBLOCATION_BY_ID[state.location.sublocationId];
  const region = P2A_REGION_BY_ID[state.location.regionId];
  if (!sub || !region) return null;
  const events = activeEvents(state);
  const nearby = events.filter((event) => event.regionId === region.id);
  const latest = state.chronicle.slice(-2).reverse();
  return (
    <section className="card p2-home-strip" data-testid="p2-home-strip" aria-label="P2A 天下近况">
      <div className="p2-home-strip-top">
        <div>
          <p className="p2-kicker">P2A · 世界一角</p>
          <h2 className="p2-home-location" data-testid="p2-home-location">
            {region.name} · {sub.name}
          </h2>
          <p className="p2-muted">
            灵气 {region.qiLevel} 级（×{region.qiMult.toFixed(2)}） · 危险 {region.danger} 级 · 势力：{region.control}
          </p>
        </div>
        <div className="p2-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('map')} data-testid="p2-home-map">
            展开舆图
          </button>
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => navigate('worldlog')} data-testid="p2-home-worldlog">
            天下纪事{events.length > 0 ? ` · ${events.length}` : ''}
          </button>
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => navigate('npcs')} data-testid="p2-home-npcs">
            江湖众生
          </button>
        </div>
      </div>
      {nearby.length > 0 && (
        <p className="p2-home-event">
          <span className="p2-tag p2-tag--event">此地正有天下事</span>
          {nearby.map((event) => `${event.title}（余 ${Math.max(0, event.endDay - world.clock.absoluteDay)} 日）`).join('；')}
        </p>
      )}
      {latest.length > 0 && (
        <ul className="p2-home-chronicle">
          {latest.map((entry) => (
            <li key={entry.id}>
              <span>第 {entry.day} 日</span>
              {entry.text}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
