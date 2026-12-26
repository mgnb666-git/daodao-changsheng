import { useId, type CSSProperties } from 'react';
import { P2A_REGIONS, P2A_ROUTES, P2A_SUBLOCATIONS } from '../../content/p2a';
import { P2A_SUBLOCATION_BY_ID } from '../../engine/p2a';
import type { P2AState, P2AWorldEvent } from '../../engine/p2a';

/**
 * 玄洲七域舆图。
 *
 * 画的是一张按在一屏里的水墨舆图：SVG 只负责山河、云气与路线的笔墨，
 * 可点击的域/地点/路线都是真按钮，坐标以百分比落在同一个 340 × 320 的画幅上。
 * 因此画幅随可用高度伸缩时，热区仍然是 ≥44px 的手指大小。
 */
const W = 340;
const H = 320;

interface Point {
  x: number;
  y: number;
}

/** 七域在画幅上的锚点。坐标体系与 SVG viewBox 一致。 */
const REGION_POINT: Record<string, Point> = {
  taicang: { x: 70, y: 88 },
  taiqing: { x: 280, y: 82 },
  tianshu: { x: 176, y: 148 },
  qixia: { x: 50, y: 200 },
  daliang: { x: 144, y: 214 },
  xumi: { x: 288, y: 188 },
  xuehe: { x: 224, y: 274 },
};

/** 选中一域时，在其周围铺开的子地点。 */
const SUB_POINT: Record<string, Point> = {
  xiaxia_qingshi: { x: 44, y: 258 },
  xiaxia_gudu: { x: 106, y: 268 },
  qixia_lingyan: { x: 32, y: 144 },
  daliang_outer: { x: 70, y: 258 },
  daliang_inner: { x: 150, y: 272 },
  tianshu_shen: { x: 176, y: 94 },
  tianshu_old: { x: 102, y: 148 },
  tianshu_baifang: { x: 246, y: 136 },
  taiqing_outer: { x: 188, y: 94 },
  taiqing_wendao: { x: 310, y: 134 },
  xumi_outer: { x: 316, y: 136 },
  xumi_lianchi: { x: 316, y: 244 },
  xuehe_xixi: { x: 158, y: 268 },
  xuehe_kuang: { x: 304, y: 270 },
  taicang_chu: { x: 162, y: 96 },
  taicang_kuanggu: { x: 30, y: 140 },
};

/** 每域固定展示的子地点顺序（与原页面一致）。 */
const REGION_SUB_ORDER: Record<string, string[]> = P2A_REGIONS.reduce<Record<string, string[]>>((acc, region) => {
  acc[region.id] = P2A_SUBLOCATIONS.filter((sub) => sub.regionId === region.id).map((sub) => sub.id);
  return acc;
}, {});

interface RouteGeometry {
  d: string;
  marker: Point;
  shortName: string;
  toRegion: string;
  fromRegion: string;
}

/** 八条路线的贝塞尔笔势与耗时牌的位置。 */
const ROUTE_CONTROL: Record<string, Point> = {
  route_qixia_daliang: { x: 90, y: 236 },
  route_daliang_tianshu: { x: 176, y: 183 },
  route_tianshu_taiqing: { x: 230, y: 77 },
  route_tianshu_xumi: { x: 230, y: 176 },
  route_tianshu_taicang: { x: 116, y: 108 },
  route_daliang_taicang: { x: 94, y: 136 },
  route_taiqing_xumi: { x: 250, y: 136 },
  route_xumi_xuehe: { x: 280, y: 248 },
};

const ROUTE_SHORT_NAME: Record<string, string> = {
  route_qixia_daliang: '官道',
  route_daliang_tianshu: '商道',
  route_tianshu_taiqing: '山道',
  route_tianshu_xumi: '香道',
  route_tianshu_taicang: '矿区路',
  route_daliang_taicang: '山路',
  route_taiqing_xumi: '山径',
  route_xumi_xuehe: '险道',
};

const ROUTE_GEOMETRY: Record<string, RouteGeometry> = Object.fromEntries(
  P2A_ROUTES.map((route) => {
    const from = P2A_SUBLOCATION_BY_ID[route.fromSublocationId];
    const to = P2A_SUBLOCATION_BY_ID[route.toSublocationId];
    const p0 = REGION_POINT[from?.regionId ?? ''] ?? { x: W / 2, y: H / 2 };
    const p2 = REGION_POINT[to?.regionId ?? ''] ?? { x: W / 2, y: H / 2 };
    const ctrl = ROUTE_CONTROL[route.id] ?? { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 };
    const marker = {
      x: 0.25 * p0.x + 0.5 * ctrl.x + 0.25 * p2.x,
      y: 0.25 * p0.y + 0.5 * ctrl.y + 0.25 * p2.y,
    };
    const d = `M ${p0.x} ${p0.y} Q ${ctrl.x} ${ctrl.y} ${p2.x} ${p2.y}`;
    return [
      route.id,
      {
        d,
        marker,
        shortName: ROUTE_SHORT_NAME[route.id] ?? route.name,
        fromRegion: from?.regionId ?? '',
        toRegion: to?.regionId ?? '',
      },
    ] as [string, RouteGeometry];
  }),
);

function pct(p: Point): CSSProperties {
  return { left: `${(p.x / W) * 100}%`, top: `${(p.y / H) * 100}%` };
}

export interface P2WorldMapProps {
  state: P2AState;
  events: P2AWorldEvent[];
  focusedRegionId: string;
  selectedSubId: string | null;
  selectedRouteId: string | null;
  showSubs: boolean;
  onSelectRegion: (regionId: string) => void;
  onSelectSub: (subId: string) => void;
  onSelectRoute: (routeId: string) => void;
}

export function P2WorldMap({
  state,
  events,
  focusedRegionId,
  selectedSubId,
  selectedRouteId,
  showSubs,
  onSelectRegion,
  onSelectSub,
  onSelectRoute,
}: P2WorldMapProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const currentRegionId = state.location.regionId;
  const currentSubId = state.location.sublocationId;
  const liveNpcs = Object.values(state.npcs ?? {}).filter((npc) => npc.alive);

  const regionEvents = (regionId: string) => events.filter((event) => event.regionId === regionId).length;
  const regionNpcs = (regionId: string) => liveNpcs.filter((npc) => npc.regionId === regionId).length;
  const subEvents = (subId: string) => events.filter((event) => event.sublocationId === subId).length;
  const subNpcs = (subId: string) => liveNpcs.filter((npc) => npc.sublocationId === subId).length;

  const focusedSubs = (REGION_SUB_ORDER[focusedRegionId] ?? [])
    .map((id) => P2A_SUBLOCATION_BY_ID[id])
    .filter(Boolean);

  const incidentEndpoints = new Set<string>();
  if (selectedSubId) {
    for (const route of P2A_ROUTES) {
      if (route.fromSublocationId === selectedSubId) incidentEndpoints.add(route.id);
      if (route.toSublocationId === selectedSubId) incidentEndpoints.add(route.id);
    }
  }

  return (
    <div className="p2-map-canvas">
      <svg
        className="p2-map-art"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="0.8" y2="1">
            <stop offset="0" stopColor="#13252a" />
            <stop offset="0.45" stopColor="#0c1a1e" />
            <stop offset="1" stopColor="#081115" />
          </linearGradient>
          <linearGradient id={`${uid}-land`} x1="0.1" y1="0" x2="0.85" y2="1">
            <stop offset="0" stopColor="#2b453f" />
            <stop offset="0.42" stopColor="#1d3432" />
            <stop offset="0.78" stopColor="#13282b" />
            <stop offset="1" stopColor="#0d1e22" />
          </linearGradient>
          <linearGradient id={`${uid}-peak`} x1="0" y1="0" x2="0.25" y2="1">
            <stop offset="0" stopColor="#789583" />
            <stop offset="0.34" stopColor="#42615a" />
            <stop offset="0.72" stopColor="#223c3a" />
            <stop offset="1" stopColor="#112727" />
          </linearGradient>
          <linearGradient id={`${uid}-peakWarm`} x1="0" y1="0" x2="0.2" y2="1">
            <stop offset="0" stopColor="#a29272" />
            <stop offset="0.4" stopColor="#54655a" />
            <stop offset="1" stopColor="#162b2b" />
          </linearGradient>
          <linearGradient id={`${uid}-cliff`} x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0" stopColor="#5d3a34" />
            <stop offset="0.5" stopColor="#352222" />
            <stop offset="1" stopColor="#150e10" />
          </linearGradient>
          <linearGradient id={`${uid}-river`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#9fd0c3" stopOpacity="0.6" />
            <stop offset="0.55" stopColor="#4f8d86" stopOpacity="0.42" />
            <stop offset="1" stopColor="#2a5a5c" stopOpacity="0.12" />
          </linearGradient>
          <linearGradient id={`${uid}-blood`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#c25d47" stopOpacity="0.85" />
            <stop offset="0.6" stopColor="#81352c" stopOpacity="0.6" />
            <stop offset="1" stopColor="#3a1716" stopOpacity="0.2" />
          </linearGradient>
          <radialGradient id={`${uid}-moon`} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#f7e8c2" stopOpacity="0.9" />
            <stop offset="0.6" stopColor="#e3cc99" stopOpacity="0.45" />
            <stop offset="1" stopColor="#d4b274" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-jadeGlow`} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#5c9e88" stopOpacity="0.28" />
            <stop offset="1" stopColor="#5c9e88" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-warmGlow`} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#d4b274" stopOpacity="0.18" />
            <stop offset="1" stopColor="#d4b274" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}-bloodGlow`} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#b94e3c" stopOpacity="0.28" />
            <stop offset="1" stopColor="#b94e3c" stopOpacity="0" />
          </radialGradient>
          <pattern id={`${uid}-grain`} width="7" height="7" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.42" fill="#dcc99f" opacity="0.3" />
            <circle cx="4.5" cy="5.2" r="0.3" fill="#dcc99f" opacity="0.18" />
          </pattern>
          <filter id={`${uid}-soft`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="3.4" />
          </filter>
        </defs>

        {/* ---- night, moon, grain, washes ---- */}
        <rect width={W} height={H} fill={`url(#${uid}-bg)`} />
        <rect width={W} height={H} fill={`url(#${uid}-grain)`} opacity="0.55" />
        <ellipse cx="62" cy="118" rx="98" ry="88" fill={`url(#${uid}-jadeGlow)`} />
        <ellipse cx="290" cy="56" rx="82" ry="70" fill={`url(#${uid}-warmGlow)`} />
        <ellipse cx="232" cy="292" rx="84" ry="46" fill={`url(#${uid}-bloodGlow)`} />
        <circle cx="292" cy="40" r="20" fill={`url(#${uid}-moon)`} opacity="0.9" />
        <circle cx="292" cy="40" r="27" fill="none" stroke="#d4b274" strokeOpacity="0.14" />

        {/* ---- sea lines along the lower coast ---- */}
        <g fill="none" stroke="#8ac1b8" strokeOpacity="0.2" strokeWidth="0.7" strokeLinecap="round">
          <path d="M0 304 C 22 298 40 308 64 303 S 102 296 126 304 S 164 310 190 303 S 230 295 256 303 S 294 311 316 303 S 334 299 340 301" />
          <path d="M8 313 C 28 309 46 316 68 312 S 106 307 128 314 S 164 318 188 313 S 224 306 248 312 S 286 318 312 312 S 334 309 340 310" strokeOpacity="0.12" />
        </g>

        {/* ---- the landmass: a single brushed island ---- */}
        <path
          d="M16 96 C20 70 44 56 72 58 C94 48 120 46 142 54 C164 44 192 48 212 56 C236 46 264 48 286 58 C308 58 326 74 328 96 C336 114 330 134 332 154 C338 176 330 196 322 212 C330 230 328 252 320 268 C314 286 294 298 274 306 C250 318 226 320 200 316 C176 322 150 320 128 312 C106 316 82 308 64 294 C44 286 26 270 22 250 C10 232 8 212 12 192 C4 172 6 152 12 136 C10 118 12 104 16 96 Z"
          fill="#02080a"
          opacity="0.55"
          filter={`url(#${uid}-soft)`}
          transform="translate(0 3)"
        />
        <path
          d="M16 96 C20 70 44 56 72 58 C94 48 120 46 142 54 C164 44 192 48 212 56 C236 46 264 48 286 58 C308 58 326 74 328 96 C336 114 330 134 332 154 C338 176 330 196 322 212 C330 230 328 252 320 268 C314 286 294 298 274 306 C250 318 226 320 200 316 C176 322 150 320 128 312 C106 316 82 308 64 294 C44 286 26 270 22 250 C10 232 8 212 12 192 C4 172 6 152 12 136 C10 118 12 104 16 96 Z"
          fill={`url(#${uid}-land)`}
          stroke="#d4b274"
          strokeOpacity="0.36"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
        <path
          d="M26 101 C32 80 52 68 74 69 C96 60 118 58 140 65 C164 56 190 59 210 66 C236 57 260 58 282 68 C302 69 316 82 319 100 C326 118 321 136 322 155 C328 176 322 193 315 208 C320 228 318 248 311 263 C304 280 287 291 268 299 C245 311 222 313 199 309 C176 315 151 313 130 306 C108 309 85 302 69 289 C49 281 33 267 29 247 C18 230 16 212 20 193 C13 174 15 153 20 137 C19 122 21 110 26 101 Z"
          fill="none"
          stroke="#d4b274"
          strokeOpacity="0.16"
          strokeWidth="0.6"
          strokeDasharray="1.2 4.4"
        />
        <ellipse cx="74" cy="142" rx="40" ry="30" fill="#6ea78a" opacity="0.07" />
        <ellipse cx="170" cy="192" rx="56" ry="32" fill="#d4b274" opacity="0.05" />
        <ellipse cx="250" cy="262" rx="46" ry="28" fill="#b94e3c" opacity="0.08" />

        {/* ---- water: streams, a crimson river ---- */}
        <g fill="none" strokeLinecap="round">
          <path
            d="M104 102 C122 120 98 138 84 150 C66 166 44 178 38 200 C32 222 54 236 52 256 C50 274 42 290 30 302"
            stroke={`url(#${uid}-river)`}
            strokeWidth="2.5"
          />
          <path
            d="M104 102 C122 120 98 138 84 150 C66 166 44 178 38 200 C32 222 54 236 52 256 C50 274 42 290 30 302"
            stroke="#d6efe4"
            strokeOpacity="0.2"
            strokeWidth="0.6"
            strokeDasharray="1 5.5"
          />
          <path
            d="M264 98 C258 116 280 130 288 146 C294 158 300 164 310 168"
            stroke={`url(#${uid}-river)`}
            strokeWidth="1.8"
            opacity="0.75"
          />
          <path
            d="M192 138 C206 148 190 164 202 178 C214 192 230 196 244 198"
            stroke={`url(#${uid}-river)`}
            strokeWidth="1.6"
            opacity="0.55"
          />
          <path
            d="M212 280 C224 292 244 296 258 300 C280 304 292 312 302 318"
            stroke={`url(#${uid}-blood)`}
            strokeWidth="2.4"
          />
          <path
            d="M238 302 C236 308 244 311 254 313 M268 306 C266 311 274 314 282 314"
            stroke="#e07861"
            strokeOpacity="0.4"
            strokeWidth="0.8"
          />
        </g>

        {/* ---- 太苍山脉: tall northwest peaks ---- */}
        <g>
          <path
            d="M10 118 Q26 108 38 92 Q46 80 52 94 Q60 64 68 46 Q76 72 82 86 Q90 70 98 90 Q108 76 118 98 Q128 88 138 114 L142 122 Z"
            fill={`url(#${uid}-peak)`}
            stroke="#c3d4c0"
            strokeOpacity="0.2"
            strokeWidth="0.6"
          />
          <path d="M68 46 Q74 62 78 74 Q73 78 70 84 Q63 66 68 46 Z" fill="#f3e3bd" opacity="0.28" />
          <path d="M42 108 Q52 96 58 90 Q64 100 70 106 Q62 102 56 108 Z" fill="#0b1a1b" opacity="0.42" />
          <path d="M96 112 Q104 102 108 96 Q114 106 122 114 Z" fill="#0b1a1b" opacity="0.36" />
          <path d="M72 118 Q84 110 90 102 Q98 110 104 118 Z" fill="#0b1a1b" opacity="0.36" />
          <path d="M52 94 Q56 102 58 108 Q54 104 50 108 Z" fill="#d4b274" opacity="0.18" />
        </g>

        {/* ---- 太清山: cloud-borne peak in the northeast ---- */}
        <g>
          <path
            d="M240 104 Q252 96 262 80 Q270 64 276 82 Q284 54 292 38 Q300 62 304 80 Q312 68 320 88 Q326 80 334 100 L338 110 Z"
            fill={`url(#${uid}-peak)`}
            stroke="#c3d4c0"
            strokeOpacity="0.22"
            strokeWidth="0.6"
          />
          <path d="M292 38 Q297 54 300 66 Q296 70 293 76 Q287 58 292 38 Z" fill="#f7e8c6" opacity="0.32" />
          <path d="M268 96 Q276 86 281 80 Q287 90 293 96 Q285 92 280 97 Z" fill="#0b1a1b" opacity="0.4" />
          <path d="M308 102 Q316 94 321 88 Q326 96 332 102 Z" fill="#0b1a1b" opacity="0.32" />
          {/* 山间飞檐 */}
          <path d="M258 104 h16 l-3 -5 h-10 Z M262 99 v-5 h8 v5" fill="#0d1c1e" stroke="#d4b274" strokeOpacity="0.35" strokeWidth="0.5" />
        </g>

        {/* ---- 须弥山: soft hills and a small stupa ---- */}
        <g>
          <path
            d="M238 202 Q252 190 262 176 Q270 164 278 178 Q288 158 298 176 Q308 164 318 182 Q328 172 338 192 L340 206 Z"
            fill={`url(#${uid}-peakWarm)`}
            stroke="#c3d4c0"
            strokeOpacity="0.18"
            strokeWidth="0.6"
          />
          <path d="M288 160 Q292 170 296 175 Q291 174 287 178 Q283 169 288 160 Z" fill="#f0dfb7" opacity="0.18" />
          <g fill="#0d1c1e" stroke="#d4b274" strokeOpacity="0.34" strokeWidth="0.5">
            <path d="M268 192 Q278 182 288 192 Z" />
            <path d="M274 183 h8 v-8 h-8 Z" />
            <path d="M268 175 Q278 166 288 175 Z" />
            <path d="M278 166 v-8 M275 156 h6" />
          </g>
          <path d="M294 206 q8 -3 16 0 M300 212 q8 -3 16 0" fill="none" stroke="#cfe6d8" strokeOpacity="0.24" strokeWidth="0.6" />
        </g>

        {/* ---- 栖霞郡: low hills, pines ---- */}
        <g>
          <path
            d="M2 204 Q16 194 24 178 Q32 164 40 180 Q48 162 58 178 Q68 168 80 184 Q88 178 96 194 L98 206 Z"
            fill={`url(#${uid}-peak)`}
            stroke="#c3d4c0"
            strokeOpacity="0.18"
            strokeWidth="0.6"
            opacity="0.8"
          />
          <g fill="#17332f" stroke="#9ab9a6" strokeOpacity="0.22" strokeWidth="0.35">
            <path d="M72 200 l4 -10 l4 10 z M74 193 l2 -8 l2 8 z" />
            <path d="M84 202 l3.5 -9 l3.5 9 z M86 196 l1.5 -7 l1.5 7 z" />
            <path d="M62 202 l3.5 -9 l3.5 9 z" />
          </g>
          <path d="M20 204 q10 -4 20 0 q10 4 20 0" fill="none" stroke="#cfe6d8" strokeOpacity="0.16" strokeWidth="0.7" />
        </g>

        {/* ---- 天枢仙城: tower silhouettes in the centre ---- */}
        <g fill="#0a181b" stroke="#d4b274" strokeOpacity="0.34" strokeWidth="0.55" strokeLinejoin="round">
          <path d="M164 140 V126 H188 V140 Z M171 126 V114 H181 V126 Z M158 114 H194 L187 106 H165 Z M175 106 V96 H177 V106 Z" />
          <path d="M146 142 V132 H160 V142 Z M140 132 H166 L160 125 H146 Z M150 125 V117 H156 V125 Z" />
          <path d="M192 142 V131 H205 V142 Z M186 131 H211 L204 124 H193 Z M196 124 V116 H201 V124 Z" />
          <path d="M160 106 H176 L168 99 H168 Z" fill="#d4b274" fillOpacity="0.14" />
        </g>

        {/* ---- 大梁皇都: city wall and gate tower ---- */}
        <g fill="#0a181b" stroke="#d4b274" strokeOpacity="0.3" strokeWidth="0.55" strokeLinejoin="round">
          <path d="M106 212 H184 V204 H106 Z" />
          <path d="M110 204 V197 H117 V204 M124 204 V197 H131 V204 M139 204 V197 H146 V204 M154 204 V197 H161 V204 M169 204 V197 H176 V204" />
          <path d="M128 196 H166 L160 189 H134 Z M136 189 V180 H158 V189 Z M124 180 H170 L158 172 H136 Z" />
          <path d="M146 172 V160 M142 160 L146 155 L150 160" fill="none" />
        </g>
        <g fill="#0a181b" stroke="#d4b274" strokeOpacity="0.26" strokeWidth="0.5">
          <path d="M104 218 H188" />
          <path d="M120 186 l5 -10 l5 10 z M164 188 l4 -8 l4 8 z" />
        </g>

        {/* ---- 血河渊: crimson cliffs ---- */}
        <g>
          <path
            d="M174 318 Q182 302 192 308 Q200 288 212 300 Q220 280 232 296 Q240 286 250 300 Q262 282 274 298 Q284 288 294 302 Q304 294 314 308 L320 322 L168 322 Z"
            fill={`url(#${uid}-cliff)`}
            stroke="#b45b49"
            strokeOpacity="0.36"
            strokeWidth="0.6"
          />
          <path d="M206 302 Q212 294 218 298 Q224 288 230 300 Q222 306 216 306 Z" fill="#0d0a0c" opacity="0.5" />
          <path d="M262 300 Q270 288 278 296 Q282 300 284 306 Q272 304 262 300 Z" fill="#0d0a0c" opacity="0.45" />
          <path d="M232 296 Q238 306 234 314 M250 300 Q248 308 252 316 M286 298 Q282 306 286 314" fill="none" stroke="#d16850" strokeOpacity="0.4" strokeWidth="0.7" />
        </g>

        {/* ---- ruyi clouds & birds ---- */}
        <g fill="none" stroke="#d4b274" strokeOpacity="0.22" strokeWidth="1.05" strokeLinecap="round">
          <path d="M22 70 c3 -7 12 -7 15 -1 c5 -6 14 -4 16 2 c7 -1 11 3 11 7 h-44" />
          <path d="M306 112 c3 -6 10 -6 13 -1 c5 -5 12 -3 14 2 c5 -1 8 2 9 5 h-38" />
          <path d="M10 268 c3 -6 10 -6 13 -1 c5 -5 12 -3 14 2 h-30" />
          <path d="M150 62 c4 -7 12 -6 16 0 c5 -5 13 -3 15 2 c6 -1 10 3 11 6 h-46" />
          <path d="M118 210 c3 -5 9 -5 12 -1 c4 -4 11 -2 13 2 h-27" strokeOpacity="0.14" />
        </g>
        <g fill="none" stroke="#a9c9be" strokeOpacity="0.45" strokeWidth="0.6" strokeLinecap="round">
          <path d="M132 80 q4 -3 7 0 q3 -3 7 0 M150 72 q4 -3 7 0 q3 -3 7 0 M120 94 q3 -2 5 0 q2 -2 5 0" />
        </g>

        {/* ---- compass & seal ---- */}
        <g transform="translate(26 300)" opacity="0.72">
          <circle r="11" fill="none" stroke="#d4b274" strokeOpacity="0.5" strokeWidth="0.7" />
          <path d="M0 -9 L3 0 L0 9 L-3 0 Z" fill="#d4b274" fillOpacity="0.64" />
          <path d="M-9 0 H9 M0 -9 V9" stroke="#d4b274" strokeOpacity="0.26" strokeWidth="0.5" />
          <circle r="1.6" fill="#0c1417" stroke="#d4b274" strokeWidth="0.6" />
        </g>
        <g transform="translate(47 295)" opacity="0.88">
          <rect width="15" height="19" rx="1.6" fill="#7e2c22" fillOpacity="0.9" stroke="#d4b274" strokeOpacity="0.5" strokeWidth="0.5" />
          <path d="M7.5 2 V17 M3.8 5.5 H11.2 M3.8 9.5 H11.2 M4.3 13.5 H10.7" stroke="#e9cda3" strokeOpacity="0.85" strokeWidth="0.8" />
        </g>

        {/* ---- constellation lines for the focused region ---- */}
        {showSubs &&
          focusedSubs.map((sub) => {
            const pt = SUB_POINT[sub.id];
            const rp = REGION_POINT[focusedRegionId];
            if (!pt || !rp) return null;
            return (
              <line
                key={`link-${sub.id}`}
                x1={rp.x}
                y1={rp.y}
                x2={pt.x}
                y2={pt.y}
                className={`p2-map-link ${sub.id === currentSubId ? 'is-current' : ''}`}
              />
            );
          })}

        {/* ---- eight routes: ink under-stroke, coloured line, highlight ---- */}
        {P2A_ROUTES.map((route) => {
          const geo = ROUTE_GEOMETRY[route.id];
          const routeState = state.routeStates?.[route.id];
          const status = routeState?.status ?? 'open';
          const danger = (routeState?.dangerModifier ?? route.dangerModifier ?? 0);
          const highlighted =
            selectedRouteId === route.id ||
            (selectedSubId != null && incidentEndpoints.has(route.id)) ||
            (!selectedSubId && (focusedRegionId === geo.fromRegion || focusedRegionId === geo.toRegion));
          const risky = status === 'risky' || danger >= 2;
          return (
            <g key={route.id}>
              <path d={geo.d} fill="none" stroke="#041012" strokeWidth="4.4" strokeLinecap="round" opacity="0.55" />
              <path
                d={geo.d}
                fill="none"
                className={`p2-map-route-line is-${status} ${risky ? 'is-risky' : ''} ${highlighted ? 'is-active' : ''}`}
                strokeWidth={highlighted ? 2.3 : 1.4}
                strokeLinecap="round"
                strokeDasharray={status === 'blocked' ? '2 4.5' : risky ? '6 3.5' : undefined}
              />
            </g>
          );
        })}
      </svg>

      {/* Transparent, generous hit band over each route line. */}
      <svg
        className="p2-map-route-hit"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        {P2A_ROUTES.map((route) => {
          const geo = ROUTE_GEOMETRY[route.id];
          const from = P2A_SUBLOCATION_BY_ID[route.fromSublocationId];
          const to = P2A_SUBLOCATION_BY_ID[route.toSublocationId];
          return (
            <path
              key={route.id}
              d={geo.d}
              fill="none"
              stroke="transparent"
              strokeWidth="22"
              strokeLinecap="round"
              pointerEvents="stroke"
              data-route-line={route.id}
              onClick={() => onSelectRoute(route.id)}
              style={{ cursor: 'pointer' }}
            >
              <title>{`${route.name}：${from?.name ?? ''} ⇄ ${to?.name ?? ''}，${route.days} 日`}</title>
            </path>
          );
        })}
      </svg>

      {/* Duration plaques on the lines (read by the 行路 index; not touch targets). */}
      <div className="p2-map-route-tags" aria-hidden="true">
        {P2A_ROUTES.map((route) => {
          const geo = ROUTE_GEOMETRY[route.id];
          const routeState = state.routeStates?.[route.id];
          const status = routeState?.status ?? 'open';
          const danger = routeState?.dangerModifier ?? route.dangerModifier ?? 0;
          const risky = status === 'risky' || danger >= 2;
          return (
            <span
              key={route.id}
              className={`p2-map-route-tag is-${status} ${risky ? 'is-risky' : ''} ${selectedRouteId === route.id ? 'is-active' : ''}`}
              style={pct(geo.marker)}
            >
              {route.days}
              <i>日</i>
            </span>
          );
        })}
      </div>

      <div className="p2-map-hotspots">
        {P2A_REGIONS.map((region) => {
          const pt = REGION_POINT[region.id];
          const isCurrent = region.id === currentRegionId;
          const isFocused = region.id === focusedRegionId;
          const evCount = regionEvents(region.id);
          const npcCount = regionNpcs(region.id);
          const edge = region.id === 'taiqing' || region.id === 'xumi';
          return (
            <button
              key={region.id}
              type="button"
              className={`p2-map-region ${isCurrent ? 'is-current' : ''} ${isFocused ? 'is-focused' : ''} ${edge ? 'is-edge' : ''}`}
              style={pct(pt)}
              data-testid={`p2-region-${region.id}`}
              aria-pressed={isFocused}
              title={`${region.name}${isCurrent ? ' · 当前所在' : ''} · ${region.layer} 层 · 灵气 ${state.regionStates?.[region.id]?.qi ?? region.qiLevel} · 危险 ${state.regionStates?.[region.id]?.danger ?? region.danger} · ${evCount} 件天下事 · ${npcCount} 位江湖客`}
              onClick={() => onSelectRegion(region.id)}
            >
              <span className="p2-map-region-inner">
                <span className="p2-map-region-seal" aria-hidden="true">
                  {region.name.slice(0, 1)}
                </span>
                <span className="p2-map-region-name">{region.name}</span>
              </span>
              {(evCount > 0 || npcCount > 0) && (
                <span className="p2-map-badges" aria-hidden="true">
                  {evCount > 0 && (
                    <span className="p2-map-badge p2-map-badge--event" title={`天下事 ${evCount} 件`}>
                      事{evCount}
                    </span>
                  )}
                  {npcCount > 0 && (
                    <span className="p2-map-badge p2-map-badge--npc" title={`江湖客 ${npcCount} 位`}>
                      人{npcCount}
                    </span>
                  )}
                </span>
              )}
              {isCurrent && <span className="p2-map-now-tag">此刻</span>}
            </button>
          );
        })}

        {showSubs &&
          focusedSubs.map((sub) => {
            const pt = SUB_POINT[sub.id];
            if (!pt) return null;
            const isCurrent = sub.id === currentSubId;
            const selected = sub.id === selectedSubId;
            const evCount = subEvents(sub.id);
            const npcCount = subNpcs(sub.id);
            return (
              <button
                key={sub.id}
                type="button"
                className={`p2-map-sub ${sub.shortName.length >= 4 ? 'p2-map-sub--long' : ''} ${isCurrent ? 'is-current' : ''} ${selected ? 'is-selected' : ''}`}
                style={pct(pt)}
                data-testid={`p2-sub-${sub.id}`}
                aria-pressed={selected}
                title={`${sub.name}${isCurrent ? ' · 当前所在' : ''} · ${sub.kind}${evCount ? ` · ${evCount} 件天下事` : ''}${npcCount ? ` · ${npcCount} 位江湖客` : ''}`}
                onClick={() => onSelectSub(sub.id)}
              >
                <span className="p2-map-sub-name">{sub.shortName}</span>
                {evCount > 0 && (
                  <span className="p2-map-subbadge p2-map-subbadge--event" title={`天下事 ${evCount} 件`} aria-hidden="true">
                    事
                  </span>
                )}
                {npcCount > 0 && (
                  <span className="p2-map-subbadge p2-map-subbadge--npc" title={`江湖客 ${npcCount} 位`} aria-hidden="true">
                    人
                  </span>
                )}
                {isCurrent && <span className="p2-map-now-tag p2-map-now-tag--sub">此刻</span>}
              </button>
            );
          })}
      </div>
    </div>
  );
}


