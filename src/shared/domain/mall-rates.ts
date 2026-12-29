import { toSgLocal } from './sg-time.js';

/** A carpark's rates as its publisher words them, e.g. "7.00am-4.59pm: $2.40 for 1st hr; $1.40 for sub. 30min". */
export type RateListing = {
  /** The page that lists these rates. */
  pageUrl: string;
  weekday: string;
  /** "-" when `weekday` covers the evening too. */
  weekdayEvening: string;
  saturday: string;
  sunday: string;
};

/** One carpark's rates as LTA OneMotoring lists them, recorded by scripts/build-mall-rates.ts. */
export type MallRates = RateListing & {
  /** OneMotoring's carpark name, e.g. "Suntec City". */
  name: string;
};

/**
 * LTA DataMall names that differ from OneMotoring's beyond what normalizeName removes. Keys and values
 * are normalized names. Ambiguous names (e.g. "Sentosa", which has several carparks) are left out.
 */
const ALIASES: Record<string, string> = {
  vivocityp2: 'vivocity',
  vivocityp3: 'vivocity',
  hiltonorchard: 'hiltonsingaporeorchard',
  cineleisure: 'cathaycineleisureorchard',
  resortsworld: 'resortsworldsentosa',
  cqclarkequay: 'clarkequay',
};

/** "The Centrepoint", "Paragon Shopping Centre", "Funan Mall" → "centrepoint", "paragon", "funan". */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .trim()
    .replace(/^the /, '')
    .replace(/\b(shopping centre|shopping center|mall|building)\b/g, '')
    .replace(/\bbt\b/g, 'bukit')
    .replace(/[^a-z0-9]/g, '');
}

/** Looks up rates for a DataMall carpark name. Returns null when no OneMotoring row matches. */
export function createRatesLookup(rates: readonly MallRates[]): (name: string) => MallRates | null {
  const byName = new Map<string, MallRates>();
  for (const rate of rates) {
    const key = normalizeName(rate.name);
    if (key && !byName.has(key)) byName.set(key, rate);
  }
  return (name) => {
    const key = normalizeName(name);
    return byName.get(ALIASES[key] ?? key) ?? null;
  };
}

type Window = { start: number; end: number };
type Segment = { window: Window; rule: string };

const WHOLE_DAY: Window = { start: 0, end: 0 };
const TIME = String.raw`(\d{1,2})(?:[.:](\d{2}))?\s*([ap]m)`;
const SEGMENT = new RegExp(
  String.raw`^${TIME}\s*-\s*${TIME}(?:\s+(?:the )?(?:next|following|followng) (?:day|morning))?\s*(?:[:-]\s*)?(.+)$`,
  'i',
);

function toMinutes(hour: string, minute: string | undefined, meridiem: string): number {
  const h = (Number(hour) % 12) + (meridiem.toLowerCase() === 'pm' ? 12 : 0);
  const m = Number(minute ?? 0);
  // "4.59pm" ends a band that the next one starts at 5.00pm.
  return (h * 60 + m + (m === 59 ? 1 : 0)) % 1440;
}

/** Splits a cell into time bands. Null when any part is not in the plain "time-time: rule" form. */
function parseSegments(text: string): Segment[] | null {
  const segments: Segment[] = [];
  const pieces = text
    .replace(/[–—�]/g, '-')
    // "Daily (6.00am-5.59pm): …" keeps its time range; other brackets are remarks.
    .replace(/\((\d{1,2}(?:[.:]\d{2})?\s*[ap]m\s*-\s*\d{1,2}(?:[.:]\d{2})?\s*[ap]m)\)/gi, ' $1')
    .replace(/\(.*?\)/g, '')
    // "Daily:" and "All day:" cover every hour, so they add nothing.
    .replace(/^\s*(?:daily|all day)\s*:?\s*/i, '')
    // "6.00am to 5.59pm" is a range like "6.00am-5.59pm".
    .replace(/([ap]m)\s+to\s+(?=\d)/gi, '$1-')
    // "…per entry. 6.00pm-11.59pm: …", "…per hr. 10pm-6.59am: …", "$1.55 for 1st hr, $0.40 for …", "… and $2.00 for …" and
    // "$1.70 for 1st hr. $0.85 for sub ½ hr" are new parts.
    .split(
      /;|\.\s*(?=\d{1,2}[.:]\d{2}\s*[ap]m)|\.\s+(?=\d{1,2}\s*[ap]m)|\.\s+(?=\$)|,\s*(?=\$)|\s+and\s+(?=\$)/i,
    );
  for (const raw of pieces) {
    const piece = raw.trim().replace(/\.$/, '');
    if (!piece) continue;
    const match = SEGMENT.exec(piece);
    if (match) {
      const [, h1, m1, a1, h2, m2, a2, rule] = match;
      segments.push({
        window: { start: toMinutes(h1!, m1, a1!), end: toMinutes(h2!, m2, a2!) },
        // "7.00am-7pm:. $0.60 per ½ hr" has stray punctuation before the rule.
        rule: rule!.replace(/^[\s:.]+/, '').trim(),
      });
    } else if (!/\d\s*[ap]m\b/i.test(piece)) {
      const last = segments.at(-1);
      if (last) last.rule = last.rule ? `${last.rule}; ${piece}` : piece;
      else segments.push({ window: WHOLE_DAY, rule: piece });
    } else {
      return null;
    }
  }
  return segments.length > 0 ? segments : null;
}

const MONEY = String.raw`\$(\d+(?:\.\d{1,2})?)`;
const money = (value: string | undefined) => Math.round(Number(value) * 100);

/** Hourly prices are published per minute rounded to a tenth of a cent, so 60 minutes can be off by this much. */
const PER_MINUTE_ROUNDING_CENTS = 3;

const RULES: { pattern: RegExp; cents: (match: RegExpExecArray, minutes: number) => number | null }[] = [
  { pattern: /^free$/, cents: () => 0 },
  { pattern: new RegExp(`^${MONEY} per entry$`), cents: (m) => money(m[1]) },
  {
    pattern: new RegExp(`^${MONEY} per (?:hr|hour)$`),
    cents: (m, min) => money(m[1]) * Math.ceil(min / 60),
  },
  {
    pattern: new RegExp(`^${MONEY} per (\\d+) ?mins?$`),
    cents: (m, min) => money(m[1]) * Math.ceil(min / Number(m[2])),
  },
  { pattern: new RegExp(`^${MONEY} ?/ ?min$`), cents: (m, min) => Math.round(money(m[1]) * min) },
  {
    // "$0.036 per min, $2.18 per hr" is one price said twice, charged by the minute. The hourly figure is
    // the exact one. If the two disagree, one is a typo, so there is no estimate.
    pattern: new RegExp(String.raw`^\$(\d+(?:\.\d{1,3})?) ?/ ?min; ${MONEY} per (?:hr|hour)$`),
    cents: (m, min) => {
      const hourly = money(m[2]);
      if (Math.abs(Number(m[1]) * 100 * 60 - hourly) > PER_MINUTE_ROUNDING_CENTS) return null;
      return Math.round((hourly * min) / 60);
    },
  },
  {
    // "$2.60 for 1st 2 hrs; $0.65 for sub. 15min", "$3 for 1st hr; $1.30 per 30 min"
    pattern: new RegExp(
      String.raw`^${MONEY} (?:for|per) (?:the )?(?:1st|first) ?(\d+)?[ -]?(?:hr|hour)s?; ${MONEY} (?:for |per )?(?:the )?(?:next |every |each )?(?:sub(?:sequent|\.)? ?)?(\d+)? ?(min|hr|hour)s?$`,
    ),
    cents: (m, min) => {
      const first = 60 * Number(m[2] ?? 1);
      const step = m[5] === 'min' ? Number(m[4] ?? 30) : 60 * Number(m[4] ?? 1);
      return money(m[1]) + money(m[3]) * Math.ceil(Math.max(0, min - first) / step);
    },
  },
  {
    // "$3.00 for 1st hr; $0.05 per min": a first-hour price, then a per-minute rate.
    pattern: new RegExp(
      String.raw`^${MONEY} (?:for|per) (?:the )?(?:1st|first) ?(\d+)?[ -]?(?:hr|hour)s?; ${MONEY} ?/ ?min$`,
    ),
    cents: (m, min) =>
      money(m[1]) + Math.round(Number(m[3]) * 100 * Math.max(0, min - 60 * Number(m[2] ?? 1))),
  },
  {
    // IMM: "First hour - Free (first entry only…) Second hour of first entry or first hour of subsequent
    // same-day entry - $1.20 sub. 15min - $0.40". Priced as the day's first entry; the card says so.
    pattern: new RegExp(String.raw`^first (?:hr|hour) - free .*? - ${MONEY} sub\.? ?(\d+) ?min - ${MONEY}$`),
    cents: (m, min) =>
      min <= 60 ? 0 : money(m[1]) + money(m[3]) * Math.ceil(Math.max(0, min - 120) / Number(m[2])),
  },
  {
    // "First 1 hour - $1.20 sub. 15min - $0.40"
    pattern: new RegExp(String.raw`^first (\d+ )?(?:hr|hour)s? - ${MONEY} sub\.? ?(\d+) ?min - ${MONEY}$`),
    cents: (m, min) => {
      const first = 60 * Number(m[1] ?? 1);
      return money(m[2]) + money(m[4]) * Math.ceil(Math.max(0, min - first) / Number(m[3]));
    },
  },
];

/** Price in cents for one rule over `minutes`, or null when the rule is not in a recognised form. */
export function priceRule(rule: string, minutes: number): number | null {
  const clean = rule
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/\bor part thereof\b/g, '')
    .replace(/½ ?(?:hr|hour)/g, '30 min')
    .replace(/\bminutes?\b/g, 'min')
    // Currency spellings: "S$2.00", "$$2.40", "60¢".
    .replace(/s\$/g, '$$')
    .replace(/\$\$/g, '$$')
    .replace(/\b(\d+)¢/g, (_, c: string) => `$${(Number(c) / 100).toFixed(2)}`)
    // Filler words that do not change the price.
    .replace(/\b(?:block|period|all day)\b/g, '')
    .replace(/\bfor for\b/g, 'for')
    .replace(/\bnext sub\.?sequent\b/g, 'subsequent')
    .replace(/\bhalf hourly\b/g, 'per 30 min')
    .replace(/\bper every\b/g, 'per')
    .replace(/\bfor every (\d)/g, 'per $1')
    // "$0.02 per min" is a per-minute rate.
    .replace(/\bper min\b/g, '/min')
    // "$1.63 1st hr" and "$4.28 per hr; $2.14 per sub. 30min" state the first hour without "for 1st".
    .replace(/(\$[\d.]+) (1st|first) /g, '$1 for $2 ')
    .replace(
      /^(\$[\d.]+) per (?:hr|hour) ?; (?=\$[\d.]+ (?:for |per )?(?:every |each )?sub)/,
      '$1 for 1st hr; ',
    )
    // "$0.55/15 min" and "$1.80 every 60 min" mean the same as "per".
    .replace(/\$(\d+(?:\.\d+)?) ?(?:\/|every) ?(\d+) ?min/g, '$$$1 per $2 min')
    .replace(/\s+/g, ' ')
    .replace(/\s*;\s*/g, '; ')
    .trim()
    .replace(/\.$/, '');
  for (const { pattern, cents } of RULES) {
    const match = pattern.exec(clean);
    if (match) return cents(match, minutes);
  }
  return null;
}

const SAME_AS = /^same as (weekdays?|saturdays?)\.?$/i;

type DayType = 'weekday' | 'saturday' | 'sunday';

/** Sundays and public holidays share one price list. */
function dayTypeOf(local: { dayOfWeek: number; date: string }, publicHolidays: readonly string[]): DayType {
  if (local.dayOfWeek === 0 || publicHolidays.includes(local.date)) return 'sunday';
  return local.dayOfWeek === 6 ? 'saturday' : 'weekday';
}

/** The cells that apply on a day type, with "Same as weekdays" and "Same as Saturday" followed. */
function cellsFor(rates: RateListing, day: DayType): string[] | null {
  const weekday = () => {
    const evening = rates.weekdayEvening.trim();
    return evening && evening !== '-' && !SAME_AS.test(evening) ? [rates.weekday, evening] : [rates.weekday];
  };
  if (day === 'weekday') return weekday();
  let text = day === 'saturday' ? rates.saturday : rates.sunday;
  for (let hops = 0; hops < 3; hops++) {
    const same = SAME_AS.exec(text.trim());
    if (!same) return [text];
    if (same[1]!.toLowerCase().startsWith('w')) return weekday();
    text = rates.saturday;
  }
  return null;
}

/** True when the listing says "No Entry" at the time the visit starts, e.g. staff-only hours. */
export function isEntryBarred(rates: RateListing, start: Date, publicHolidays: readonly string[]): boolean {
  const local = toSgLocal(start);
  const cells = cellsFor(rates, dayTypeOf(local, publicHolidays)) ?? [];
  return cells
    .flatMap((cell) => parseSegments(cell) ?? [])
    .some(({ window, rule }) => {
      const length = (window.end - window.start + 1440) % 1440 || 1440;
      return /^no entry\b/i.test(rule) && (local.minuteOfDay - window.start + 1440) % 1440 < length;
    });
}

/**
 * Estimates a visit's charge in cents from the listed text. Gives a figure only when the whole visit
 * falls in one listed time band whose rule is in a recognised form; otherwise null, and the card shows
 * the listed text instead.
 */
export function estimateMallCost(
  rates: RateListing,
  start: Date,
  hours: number,
  publicHolidays: readonly string[],
): number | null {
  const local = toSgLocal(start);
  const cells = cellsFor(rates, dayTypeOf(local, publicHolidays));
  if (!cells) return null;

  const minutes = Math.round(hours * 60);
  // Every band that covers the whole visit must agree: the weekday and evening columns can overlap, and
  // the second one may add a cap or maximum ("7.00pm-10.30pm: $2 maximum") that the first leaves out.
  // A later column that cannot be read is skipped, as before; the first must be readable.
  let price: number | null = null;
  for (const [index, cell] of cells.entries()) {
    const segments = parseSegments(cell);
    if (!segments) {
      if (index === 0) return null;
      continue;
    }
    for (const { window, rule } of segments) {
      const length = (window.end - window.start + 1440) % 1440 || 1440;
      const offset = (local.minuteOfDay - window.start + 1440) % 1440;
      if (offset + minutes > length) continue;
      // An evening column with no hours ("$7.00/entry") is about the evening, not the whole day: it only
      // prices visits the weekday column does not.
      if (index > 0 && window === WHOLE_DAY && price !== null) continue;
      const cents = priceRule(rule, minutes);
      if (cents === null || (price !== null && cents !== price)) return null;
      price = cents;
    }
  }
  return price;
}
