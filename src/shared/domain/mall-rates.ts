import { toSgLocal } from './sg-time.js';

/**
 * One carpark's rates as LTA OneMotoring lists them, recorded by scripts/build-mall-rates.ts. Each field
 * is OneMotoring's own text, e.g. "7.00am-4.59pm: $2.40 for 1st hr; $1.40 for sub. 30min".
 */
export type MallRates = {
  /** OneMotoring's carpark name, e.g. "Suntec City". */
  name: string;
  /** The OneMotoring page that lists this carpark. */
  pageUrl: string;
  weekday: string;
  weekdayEvening: string;
  saturday: string;
  sunday: string;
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
  String.raw`^${TIME}\s*-\s*${TIME}(?:\s+(?:the )?(?:next|following) (?:day|morning))?\s*[:-]\s*(.+)$`,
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
    .replace(/\(.*?\)/g, '')
    // "…per entry. 6.00pm-11.59pm: …", "$1.55 for 1st hr, $0.40 for …" and "… and $2.00 for …" are new parts.
    .split(/;|\.\s*(?=\d{1,2}[.:]\d{2}\s*[ap]m)|,\s*(?=\$)|\s+and\s+(?=\$)/i);
  for (const raw of pieces) {
    const piece = raw.trim().replace(/\.$/, '');
    if (!piece) continue;
    const match = SEGMENT.exec(piece);
    if (match) {
      const [, h1, m1, a1, h2, m2, a2, rule] = match;
      segments.push({
        window: { start: toMinutes(h1!, m1, a1!), end: toMinutes(h2!, m2, a2!) },
        rule: rule!.trim(),
      });
    } else if (piece.startsWith('$')) {
      const last = segments.at(-1);
      if (last) last.rule += `; ${piece}`;
      else segments.push({ window: WHOLE_DAY, rule: piece });
    } else {
      return null;
    }
  }
  return segments.length > 0 ? segments : null;
}

const MONEY = String.raw`\$(\d+(?:\.\d{1,2})?)`;
const money = (value: string | undefined) => Math.round(Number(value) * 100);

const RULES: { pattern: RegExp; cents: (match: RegExpExecArray, minutes: number) => number }[] = [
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
];

/** Price in cents for one rule over `minutes`, or null when the rule is not in a recognised form. */
export function priceRule(rule: string, minutes: number): number | null {
  const clean = rule
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/\bor part thereof\b/g, '')
    .replace(/½ ?(?:hr|hour)/g, '30 min')
    .replace(/\bminutes?\b/g, 'min')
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

/** The cells that apply on a day type, with "Same as weekdays" and "Same as Saturday" followed. */
function cellsFor(rates: MallRates, day: 'weekday' | 'saturday' | 'sunday'): string[] | null {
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

/**
 * Estimates a visit's charge in cents from OneMotoring's text. Gives a figure only when the whole visit
 * falls in one listed time band whose rule is in a recognised form; otherwise null, and the card shows
 * the listed text instead.
 */
export function estimateMallCost(
  rates: MallRates,
  start: Date,
  hours: number,
  publicHolidays: readonly string[],
): number | null {
  const local = toSgLocal(start);
  const day =
    local.dayOfWeek === 0 || publicHolidays.includes(local.date)
      ? 'sunday'
      : local.dayOfWeek === 6
        ? 'saturday'
        : 'weekday';
  const cells = cellsFor(rates, day);
  if (!cells) return null;

  const minutes = Math.round(hours * 60);
  for (const cell of cells) {
    const segments = parseSegments(cell);
    if (!segments) return null;
    for (const { window, rule } of segments) {
      const length = (window.end - window.start + 1440) % 1440 || 1440;
      const offset = (local.minuteOfDay - window.start + 1440) % 1440;
      if (offset + minutes <= length) return priceRule(rule, minutes);
    }
  }
  return null;
}
