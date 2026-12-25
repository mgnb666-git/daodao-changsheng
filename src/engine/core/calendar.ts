export const START_YEAR = 1024;
export const START_MONTH = 3;
export const START_DAY = 1;
export const DAYS_PER_YEAR = 360;
export const DAYS_PER_MONTH = 30;
export const MONTHS_PER_YEAR = 12;
export const SEASONS = ['春', '夏', '秋', '冬'] as const;

const MONTH_NAMES = [
  '正月',
  '二月',
  '三月',
  '四月',
  '五月',
  '六月',
  '七月',
  '八月',
  '九月',
  '十月',
  '冬月',
  '腊月',
];

const DAY_LABELS = [
  '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
];

export interface CalendarDate {
  year: number;
  month: number;
  monthName: string;
  day: number;
  dayLabel: string;
  season: string;
  label: string;
}

/** Epoch: absoluteDay 0 = 太虚历 1024 年三月初一. Birthdays may be negative. */
export function getCalendarDate(absoluteDay: number): CalendarDate {
  const fromYearStart = (START_MONTH - 1) * DAYS_PER_MONTH + absoluteDay;
  const year = START_YEAR + Math.floor(fromYearStart / DAYS_PER_YEAR);
  const dayOfYear = ((fromYearStart % DAYS_PER_YEAR) + DAYS_PER_YEAR) % DAYS_PER_YEAR;
  const month = Math.floor(dayOfYear / DAYS_PER_MONTH) + 1;
  const day = (dayOfYear % DAYS_PER_MONTH) + 1;
  const monthName = MONTH_NAMES[month - 1];
  const dayLabel = DAY_LABELS[day - 1];
  const season = month <= 3 ? '春' : month <= 6 ? '夏' : month <= 9 ? '秋' : '冬';
  return {
    year,
    month,
    monthName,
    day,
    dayLabel,
    season,
    label: `太虚历 ${year}年 ${monthName}${dayLabel}`,
  };
}

export function formatWorldDate(absoluteDay: number): string {
  return getCalendarDate(absoluteDay).label;
}

export function formatSeasonDate(absoluteDay: number): string {
  const date = getCalendarDate(absoluteDay);
  return `${date.season} · ${date.monthName}${date.dayLabel}`;
}

export function computeAge(birthDay: number, absoluteDay: number): number {
  return Math.max(0, Math.floor((absoluteDay - birthDay) / DAYS_PER_YEAR));
}

export function ageLabel(age: number): string {
  return `${age} 岁`;
}

export function remainingLifespanDays(birthDay: number, absoluteDay: number, maxLifespanYears: number): number {
  const endDay = birthDay + maxLifespanYears * DAYS_PER_YEAR;
  return Math.max(0, endDay - absoluteDay);
}

export function formatDurationChinese(days: number): string {
  if (days <= 0) return '不足一日';
  if (days < 30) return `${days} 日`;
  if (days < 360) {
    const months = Math.floor(days / 30);
    const rest = days % 30;
    return rest ? `${months} 个月零 ${rest} 日` : `${months} 个月`;
  }
  const years = Math.floor(days / 360);
  const restDays = days % 360;
  if (!restDays) return `${years} 年`;
  const months = Math.floor(restDays / 30);
  const d = restDays % 30;
  return `${years} 年${months ? ` ${months} 个月` : ''}${d ? ` ${d} 日` : ''}`;
}

/** Resolve a human day label like 三月初一 for fixtures/tests. */
export function labelFromParts(year: number, month: number, day: number): string {
  const monthName = MONTH_NAMES[month - 1];
  const dayLabel = DAY_LABELS[day - 1];
  return `太虚历 ${year}年 ${monthName}${dayLabel}`;
}
