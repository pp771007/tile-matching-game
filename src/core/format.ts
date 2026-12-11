// Numbers as players read them: 萬 and 億 instead of long digit strings.

import { wholeCoins } from './economy';

const WAN = 10_000;
const YI = 100_000_000;

const MINUTE_MS = 60_000;
const MINUTES_PER_HOUR = 60;

/** 3 小時 12 分 · 45 分 · under a minute counts as 1 分. */
export function formatDuration(ms: number): string {
    const minutes = Math.max(1, Math.floor(ms / MINUTE_MS));
    const hours = Math.floor(minutes / MINUTES_PER_HOUR);
    const rest = minutes % MINUTES_PER_HOUR;
    if (hours === 0) return `${rest} 分`;
    return rest === 0 ? `${hours} 小時` : `${hours} 小時 ${rest} 分`;
}

/** 1,234 · 13.7萬 · 2.5億. Coins are shown whole; the fraction keeps counting behind the scenes. */
export function formatCoins(value: number): string {
    const n = wholeCoins(value);
    if (n < WAN) return n.toLocaleString('en-US');
    const [unit, name] = n < YI ? [WAN, '萬'] : [YI, '億'];
    const scaled = Math.floor((n / unit) * 10) / 10;
    return `${scaled % 1 === 0 ? scaled.toFixed(0) : scaled.toFixed(1)}${name}`;
}
