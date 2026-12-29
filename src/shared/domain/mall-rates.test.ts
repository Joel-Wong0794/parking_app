import { describe, expect, it } from 'vitest';
import {
  createRatesLookup,
  estimateMallCost,
  isEntryBarred,
  normalizeName,
  priceRule,
  type MallRates,
} from './mall-rates';

const rates = (overrides: Partial<MallRates> = {}): MallRates => ({
  name: 'Tampines Mall',
  pageUrl: 'https://onemotoring.lta.gov.sg/rates.3.html',
  weekday: '12.00am-5.59pm: $1.35 for 1st hr; $0.45 for sub. 15min or part thereof',
  weekdayEvening: '6.00pm-11.59pm: $2.65 per entry',
  saturday:
    '3.00am-5.59pm: $2.65 for 1st 2hrs; $0.45 for sub. 15min or part thereof; 6.00pm-11.59pm: $2.65 per entry',
  sunday: 'Same as Saturday',
  ...overrides,
});

// Singapore times (UTC+8). 8 Dec 2026 is a Tuesday.
const at = (local: string) => new Date(`${local}+08:00`);

describe('priceRule', () => {
  it.each([
    ['$2.65 per entry', 180, 265],
    ['$2.20 per hr', 90, 440],
    ['$1.20 per 30min', 61, 360],
    ['$0.04/min', 120, 480],
    ['$0.55/15 min', 30, 110],
    ['$1.80 every 60 min or part thereof', 61, 360],
    ['$2.60 for 1st hr; $1.30 per 30 min or part thereof', 120, 520],
    ['$2.75 for 1st 2 hrs; $0.45 for sub. 15 min', 150, 365],
    ['$3.90 for 1st hr; $1.95 per sub.½ hr', 90, 585],
    ['$2.80 per 1st hr; $1.40 for sub. 30min', 60, 280],
    // Spellings OneMotoring uses for the same forms.
    ['$0.02 per min', 120, 240],
    ['S$2.00 per hr', 120, 400],
    ['$$2.40 per 30min', 60, 480],
    ['60¢ per 30min', 60, 120],
    ['$1.20 per 10 min block or part thereof', 30, 360],
    ['$3.03 half hourly', 60, 606],
    ['$1.10 per every 30min', 60, 220],
    ['$1.96 for every 30min or part thereof', 60, 392],
    ['$1.63 1st hr; $0.82 sub. 30min', 120, 327],
    ['$4.28 per hr; $2.14 per sub. 30min', 120, 856],
    ['$3.50 for 1st hr; $1.75 for next sub.sequent 30min', 120, 700],
    ['$1.50 for 1st hr; $0.80 for sub 30min period', 120, 310],
    ['$3.00 for 1st hr; $0.05 per min', 120, 600],
    // A per-minute rate restated per hour: the hourly figure is the exact one ($0.036 is $2.18 / 60, rounded).
    ['$0.04 per min; $2.40 per hr', 90, 360],
    ['$0.036 per min; $2.18 per hr', 120, 436],
    ['Free', 240, 0],
  ])('prices "%s" over %i minutes as %i cents', (rule, minutes, cents) => {
    expect(priceRule(rule, minutes)).toBe(cents);
  });

  it('gives no figure for a rule it does not recognise', () => {
    expect(priceRule('$3.00 for 1st hr; $0.05/min up to a maximum charge of $18', 120)).toBeNull();
    expect(priceRule('First hour - Free (first entry only)', 60)).toBeNull();
  });

  it('gives no figure when the per-minute and hourly prices contradict each other', () => {
    expect(priceRule('$0.04 per min; $3.50 per hr', 60)).toBeNull();
  });
});

describe('estimateMallCost', () => {
  it('uses the weekday band the visit falls in', () => {
    expect(estimateMallCost(rates(), at('2026-12-08T14:00'), 2, [])).toBe(135 + 4 * 45);
    expect(estimateMallCost(rates(), at('2026-12-08T19:00'), 2, [])).toBe(265);
  });

  it('follows "Same as Saturday" on Sundays and treats public holidays as Sundays', () => {
    expect(estimateMallCost(rates(), at('2026-12-13T14:00'), 2, [])).toBe(265);
    expect(estimateMallCost(rates(), at('2026-12-25T14:00'), 3, ['2026-12-25'])).toBe(265 + 4 * 45);
  });

  it('follows "Same as weekdays"', () => {
    const sameAsWeekdays = rates({ saturday: 'Same as weekdays', sunday: 'Same as weekdays' });
    expect(estimateMallCost(sameAsWeekdays, at('2026-12-12T14:00'), 1, [])).toBe(135);
  });

  it('gives no figure when the visit crosses from one band into another', () => {
    expect(estimateMallCost(rates(), at('2026-12-08T17:00'), 2, [])).toBeNull();
  });

  it('handles bands that run past midnight', () => {
    const overnight = rates({ weekdayEvening: '6.00pm-7.59am next day: $3.25 per entry' });
    expect(estimateMallCost(overnight, at('2026-12-08T23:00'), 3, [])).toBe(325);
  });

  it('prices IMM-style first-entry rates as the first entry of the day', () => {
    const imm = rates({
      weekday:
        'First hour - Free (first entry only, excluding public holidays) Second hour of first entry or first hour of subsequent same-day entry - $1.20 sub. 15min - $0.40',
      weekdayEvening: '-',
      saturday: 'First 1 hour - $1.20 (first entry only) sub. 15min - $0.40',
    });
    expect(estimateMallCost(imm, at('2026-12-08T14:00'), 1, [])).toBe(0);
    expect(estimateMallCost(imm, at('2026-12-08T14:00'), 2, [])).toBe(120);
    expect(estimateMallCost(imm, at('2026-12-08T14:00'), 3, [])).toBe(120 + 4 * 40);
    expect(estimateMallCost(imm, at('2026-12-12T14:00'), 2, [])).toBe(120 + 4 * 40);
  });

  it('reads "Daily:", "6.00am to 5.59pm" and a time range without a colon', () => {
    expect(estimateMallCost(rates({ weekday: 'Daily: $1.60 per hr' }), at('2026-12-08T14:00'), 2, [])).toBe(
      320,
    );
    const bracketed = rates({ weekday: 'Daily (6.00am-5.59pm): $1.20 per hr (or part thereof)' });
    expect(estimateMallCost(bracketed, at('2026-12-08T14:00'), 2, [])).toBe(240);
    expect(estimateMallCost(bracketed, at('2026-12-08T19:00'), 2, [])).toBe(265);
    const to = rates({ weekday: '6.00am to 5.59pm: $1.90 for 1st hr, $1.00 for sub ½ hr or part thereof' });
    expect(estimateMallCost(to, at('2026-12-08T14:00'), 2, [])).toBe(390);
    const noColon = rates({ weekday: '7.00am-5.00pm $1.20 per 30min (Per min Charging)' });
    expect(estimateMallCost(noColon, at('2026-12-08T14:00'), 2, [])).toBe(480);
  });

  it('gives no figure when two listed bands cover the visit and disagree', () => {
    const capped = rates({
      weekday: '7.00am-10.30pm: $0.02 per min',
      weekdayEvening: '7.00pm-10.30pm: $2 maximum; No overnight parking is allowed',
    });
    expect(estimateMallCost(capped, at('2026-12-08T19:00'), 3, [])).toBeNull();
    expect(estimateMallCost(capped, at('2026-12-08T14:00'), 2, [])).toBe(240);
  });

  it('lets an evening price with no hours fill in only where the weekday column has none', () => {
    const evening = rates({
      weekday: '6.00am-6.00pm: $3.80 for 1st hr; $2.50 for sub. 30min',
      weekdayEvening: '$7.00/entry',
    });
    expect(estimateMallCost(evening, at('2026-12-08T14:00'), 2, [])).toBe(880);
  });

  it('gives no figure when a day has conditions it cannot read', () => {
    const split = rates({
      weekday: 'Monday to Thursday 7.00am-7.00am: $3.05 for 1st hr; $1.31 for sub. 30min',
    });
    expect(estimateMallCost(split, at('2026-12-08T14:00'), 2, [])).toBeNull();
  });
});

describe('hospital listings', () => {
  // SGH Carpark G: staff only on weekday daytimes.
  const carparkG = rates({
    weekday: '7.00am-5.29pm: No Entry (Staff parking only)',
    weekdayEvening: '5.30pm-9.59pm: $0.036 per min, $2.18 per hr. 10pm-6.59am: $2.16 per entry.',
    saturday: '7.00am-9.59pm: $2.21 per hr; 10.00pm-6.59am: $2.18 per entry',
    sunday: 'Same as Saturday',
  });

  it('reads bands separated by a full stop, with or without minutes ("10pm")', () => {
    expect(estimateMallCost(carparkG, at('2026-12-08T18:00'), 2, [])).toBe(436);
    expect(estimateMallCost(carparkG, at('2026-12-08T23:00'), 2, [])).toBe(216);
  });

  it('knows when the public cannot enter', () => {
    expect(isEntryBarred(carparkG, at('2026-12-08T14:00'), [])).toBe(true);
    expect(isEntryBarred(carparkG, at('2026-12-08T17:30'), [])).toBe(false);
    expect(isEntryBarred(carparkG, at('2026-12-12T14:00'), [])).toBe(false);
    expect(isEntryBarred(carparkG, at('2026-12-25T14:00'), ['2026-12-25'])).toBe(false);
    expect(isEntryBarred(rates(), at('2026-12-08T14:00'), [])).toBe(false);
  });
});

describe('createRatesLookup', () => {
  const lookup = createRatesLookup([
    rates({ name: 'The Centrepoint' }),
    rates({ name: 'Paragon Shopping Centre' }),
    rates({ name: 'Vivocity' }),
    rates({ name: 'Cathay Cineleisure Orchard' }),
  ]);

  it('matches names that differ only in "The", "Shopping Centre", "Mall" or punctuation', () => {
    expect(lookup('Centrepoint')?.name).toBe('The Centrepoint');
    expect(lookup('Paragon')?.name).toBe('Paragon Shopping Centre');
    expect(normalizeName('Funan Mall')).toBe(normalizeName('Funan'));
  });

  it('matches known DataMall names through aliases', () => {
    expect(lookup('VivoCity P2')?.name).toBe('Vivocity');
    expect(lookup('Cineleisure')?.name).toBe('Cathay Cineleisure Orchard');
  });

  it('returns null when nothing matches', () => {
    expect(lookup('Wheelock Place')).toBeNull();
  });
});
