import type { ReactNode } from 'react';
import { useSession, type GamePage } from '../../app/session';
import { BIRTHPLACE_BY_ID } from '../../content';
import { P2A_SUBLOCATION_BY_ID } from '../../engine/p2a';
import {
  formatRealmLabel,
  getAge,
  getHeartDemonBand,
  getMaxHp,
  getMaxQi,
  getRemainingLifespanDays,
} from '../../engine';
import type { WorldState } from '../../engine/types';
import { getGuidance, getLifespanWarning } from '../helpers';
import { Icon, type IconName, Seal } from './common';

interface NavItem {
  id: GamePage;
  label: string;
  icon: IconName;
}

const NAV_TOP: NavItem[] = [
  { id: 'home', label: '洞府', icon: 'home' },
  { id: 'cultivation', label: '修行', icon: 'cultivate' },
  { id: 'map', label: '天下', icon: 'leaf' },
  { id: 'npcs', label: '江湖', icon: 'user' },
  { id: 'more', label: '更多', icon: 'more' },
];

const SIDEBAR_GROUPS: { title: string; items: NavItem[] }[] = [
  { title: '洞府', items: [{ id: 'home', label: '洞府', icon: 'home' }] },
  {
    title: '修行',
    items: [
      { id: 'character', label: '人物属性', icon: 'user' },
      { id: 'cultivation', label: '修炼', icon: 'cultivate' },
      { id: 'inventory', label: '行囊', icon: 'bag' },
    ],
  },
  {
    title: '天下',
    items: [
      { id: 'map', label: '舆图 · 探索', icon: 'leaf' },
      { id: 'worldlog', label: '天下纪事', icon: 'seal' },
    ],
  },
  {
    title: '江湖',
    items: [{ id: 'npcs', label: '众生 · 人物', icon: 'user' }],
  },
  {
    title: '更多',
    items: [
      { id: 'more', label: '更多', icon: 'more' },
      { id: 'saves', label: '存档管理', icon: 'save' },
      { id: 'help', label: '帮助与版本', icon: 'help' },
    ],
  },
];

function isGroupActive(page: GamePage, group: 'home' | 'practice' | 'world' | 'jianghu' | 'more'): boolean {
  if (group === 'home') return page === 'home';
  if (group === 'practice') return page === 'character' || page === 'cultivation' || page === 'inventory';
  if (group === 'world') return page === 'map' || page === 'worldlog';
  if (group === 'jianghu') return page === 'npcs';
  return page === 'more' || page === 'saves' || page === 'help';
}

function isNavActive(page: GamePage, id: GamePage): boolean {
  if (id === 'home') return page === 'home';
  if (id === 'cultivation') return isGroupActive(page, 'practice');
  if (id === 'map') return isGroupActive(page, 'world');
  if (id === 'npcs') return isGroupActive(page, 'jianghu');
  if (id === 'more') return isGroupActive(page, 'more');
  return page === id;
}

export function GameShell({ page, world, children }: { page: GamePage; world: WorldState; children: ReactNode }) {
  const navigate = useSession((s) => s.navigate);
  const busy = useSession((s) => s.busy);
  const storageWarning = useSession((s) => s.storageWarning);
  const player = world.characters.find((c) => c.id === world.playerId) ?? world.characters[0];
  const p2Sublocation = world.p2a ? P2A_SUBLOCATION_BY_ID[world.p2a.location.sublocationId] : null;
  const location = p2Sublocation?.shortName ?? BIRTHPLACE_BY_ID[player.birthPlaceId]?.name ?? '未知之地';
  const lifespanWarning = getLifespanWarning(player, world.clock.absoluteDay);
  const guidance = getGuidance(world);
  const age = getAge(player, world.clock.absoluteDay);
  const recent = world.history.slice(-3).reverse();
  const maxHp = getMaxHp(player);
  const maxQi = getMaxQi(player);

  const go = (target: GamePage) => (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    navigate(target);
  };

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        跳到主要内容
      </a>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#/home" onClick={go('home')}>
            <Seal>长</Seal>
            <span className="brand-text">
              <span className="brand-title">大道长生</span>
              <span className="brand-sub">太虚历 · 玄洲</span>
            </span>
          </a>
          <div className="topbar-context" aria-label="当前状态">
            <span className="context-date">{formatWorldDateShort(world.clock.absoluteDay)}</span>
            <span className="context-dot" aria-hidden="true">
              ·
            </span>
            <span>{location}</span>
            <span className="context-dot" aria-hidden="true">
              ·
            </span>
            <span className="context-realm">{formatRealmLabel(player)}</span>
          </div>
          <div className="topbar-actions">
            <a className="topbar-link" href="#/character" onClick={go('character')} aria-label="打开人物属性">
              <Icon name="user" size={18} />
              <span>人物</span>
            </a>
            <a className="topbar-link" href="#/inventory" onClick={go('inventory')} aria-label="打开行囊">
              <Icon name="bag" size={18} />
              <span>行囊</span>
            </a>
          </div>
        </div>
        {storageWarning && (
          <div className="storage-banner" role="alert">
            <Icon name="warning" size={16} />
            <span>{storageWarning}</span>
          </div>
        )}
      </header>

      <div className="app-layout">
        <aside className="sidebar" aria-label="主导航">
          <div className="sidebar-inner">
            {SIDEBAR_GROUPS.map((group) => (
              <div className="nav-group" key={group.title}>
                <p className="nav-group-title">{group.title}</p>
                <nav aria-label={`${group.title}导航`}>
                  {group.items.map((item) => {
                    const active = page === item.id;
                    return (
                      <a
                        key={item.id}
                        href={`#/${item.id}`}
                        className={`side-link ${active ? 'is-active' : ''}`}
                        aria-current={active ? 'page' : undefined}
                        onClick={go(item.id)}
                      >
                        <Icon name={item.icon} size={19} />
                        <span>{item.label}</span>
                      </a>
                    );
                  })}
                </nav>
              </div>
            ))}
            <div className="sidebar-note">
              <span className="sidebar-note-mark" aria-hidden="true">
                “
              </span>
              <p>大道五十，天衍四九，人遁其一。</p>
              <span className="sidebar-note-source">玄洲残卷</span>
            </div>
            <p className="sidebar-version">P2A · 世界一角 · 可玩切片</p>
          </div>
        </aside>

        <main id="main-content" className="main-col" tabIndex={-1} aria-busy={busy} data-testid="game-main">
          {children}
        </main>

        <aside className="right-rail" aria-label="修行侧记">
          <div className="rail-card rail-profile">
            <div className="rail-profile-top">
              <Seal small>{player.name.slice(0, 1)}</Seal>
              <div>
                <p className="rail-name">{player.name}</p>
                <p className="rail-sub">
                  {age} 岁 · {formatRealmLabel(player)}
                </p>
              </div>
            </div>
            <div className="rail-meters">
              <RailMeter label="生命" value={player.hp} max={maxHp} tone="cinnabar" />
              <RailMeter label="灵力" value={player.qi} max={maxQi} tone="jade" />
            </div>
            <div className="rail-facts">
              <span>心魔 {player.heartDemon} · {getHeartDemonBand(player.heartDemon).label}</span>
              <span>因果 {player.karma > 0 ? `+${player.karma}` : player.karma}</span>
            </div>
            {lifespanWarning && (
              <p className="rail-warning">
                <Icon name="hourglass" size={14} /> {lifespanWarning}
              </p>
            )}
            <p className="rail-age-note">
              余寿约 {Math.ceil(getRemainingLifespanDays(player, world.clock.absoluteDay) / 360)} 年
            </p>
          </div>

          <div className="rail-card">
            <p className="rail-kicker">此时指引</p>
            <h2 className="rail-title">{guidance.title}</h2>
            <p className="rail-text">{guidance.text}</p>
            <a className="rail-link" href={`#/${guidance.page}`} onClick={go(guidance.page)}>
              前往{guidance.page === 'cultivation' ? '修炼' : guidance.page === 'home' ? '洞府' : '处理'}
              <Icon name="arrowRight" size={14} />
            </a>
          </div>

          <div className="rail-card rail-journal">
            <p className="rail-kicker">近事</p>
            {recent.length ? (
              <ul className="rail-journal-list">
                {recent.map((entry) => (
                  <li key={entry.id}>
                    <span className="rail-journal-day">第 {entry.day} 日</span>
                    <span className="rail-journal-title">{entry.title}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rail-text">尚无记事。入世之后，每一步都会落在命簿上。</p>
            )}
            <a className="rail-link" href="#/home" onClick={go('home')}>
              查看洞府记事
              <Icon name="arrowRight" size={14} />
            </a>
          </div>
        </aside>
      </div>

      <nav className="bottom-nav" aria-label="底部导航">
        {NAV_TOP.map((item) => {
          const active = isNavActive(page, item.id);
          return (
            <a
              key={item.id}
              href={`#/${item.id}`}
              className={`bottom-link ${active ? 'is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={go(item.id)}
            >
              <Icon name={item.icon} size={22} />
              <span>{item.label}</span>
            </a>
          );
        })}
      </nav>
    </div>
  );
}

function RailMeter({ label, value, max, tone }: { label: string; value: number; max: number; tone: 'cinnabar' | 'jade' }) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  return (
    <div className="rail-meter">
      <div className="rail-meter-label">
        <span>{label}</span>
        <span>
          {Math.floor(value)}/{Math.floor(max)}
        </span>
      </div>
      <div className="rail-meter-track">
        <div className={`rail-meter-fill rail-meter-fill--${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function formatWorldDateShort(day: number): string {
  // Imported here to keep the header bundle free of extra app-layer state.
  const year = 1024 + Math.floor((60 + day) / 360);
  const dayOfYear = ((60 + day) % 360 + 360) % 360;
  const monthNames = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月'];
  const dayLabels = ['初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十', '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'];
  return `${year}年 ${monthNames[Math.floor(dayOfYear / 30)]}${dayLabels[dayOfYear % 30]}`;
}
