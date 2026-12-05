import { describe, expect, it } from 'vitest';
import { createRatesLookup, estimateMallCost, normalizeName, priceRule, type MallRates } from './mall-rates';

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
  ])('prices "%s" over %i minutes as %i cents', (rule, minutes, cents) => {
    expect(priceRule(rule, minutes)).toBe(cents);
  });

  it('gives no figure for a rule it does not recognise', () => {
    expect(priceRule('$3.00 for 1st hr; $0.05/min up to a maximum charge of $18', 120)).toBeNull();
    expect(priceRule('First hour - Free (first entry only)', 60)).toBeNull();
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

  it('gives no figure when a day has conditions it cannot read', () => {
    const split = rates({
      weekday: 'Monday to Thursday 7.00am-7.00am: $3.05 for 1st hr; $1.31 for sub. 30min',
    });
    expect(estimateMallCost(split, at('2026-12-08T14:00'), 2, [])).toBeNull();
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
