import { describe, expect, it } from 'vitest';
import { parseUraRates } from './ura.js';

const row = (overrides: Record<string, unknown> = {}) => ({
  ppCode: 'A0004',
  ppName: 'ALIWAL ST ',
  vehCat: 'Car',
  startTime: '08.30 AM',
  endTime: '05.00 PM',
  weekdayRate: '$0.60',
  weekdayMin: '30 mins',
  satdayRate: '$0.60',
  satdayMin: '30 mins',
  sunPHRate: '$0.00',
  sunPHMin: '0 mins',
  parkCapacity: 69,
  ...overrides,
});

describe('parseUraRates', () => {
  it('groups car rate rows by carpark code as time bands in minutes', () => {
    const rates = parseUraRates([
      row(),
      row({ startTime: '10.30 PM', endTime: '07.00 AM', weekdayRate: '$5.00', weekdayMin: '510 mins' }),
    ]);
    expect(rates).toEqual({
      A0004: [
        {
          start: 510,
          end: 1020,
          weekday: { cents: 60, perMinutes: 30 },
          saturday: { cents: 60, perMinutes: 30 },
          sunday: { cents: 0, perMinutes: 0 },
        },
        expect.objectContaining({ start: 1350, end: 420, weekday: { cents: 500, perMinutes: 510 } }),
      ],
    });
  });

  it('skips motorcycle and heavy-vehicle rows and rows with unreadable times', () => {
    expect(
      parseUraRates([
        row({ vehCat: 'Motorcycle' }),
        row({ vehCat: 'Heavy Vehicle' }),
        row({ startTime: '7am' }),
      ]),
    ).toEqual({});
  });

  it('keeps a day missing from a row as no rate, and drops rows with no rates at all', () => {
    const rates = parseUraRates([
      row({ satdayRate: undefined, satdayMin: undefined }),
      row({
        ppCode: 'B0001',
        weekdayRate: undefined,
        weekdayMin: undefined,
        satdayRate: undefined,
        satdayMin: undefined,
        sunPHRate: undefined,
        sunPHMin: undefined,
      }),
    ]);
    expect(rates.A0004![0]!.saturday).toBeNull();
    expect(rates.B0001).toBeUndefined();
  });
});
