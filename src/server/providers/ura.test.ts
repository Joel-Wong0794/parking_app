import { describe, expect, it } from 'vitest';
import { parseUraCarparks, parseUraRates } from './ura.js';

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
  geometries: [{ coordinates: '31063.017,31665.0933' }],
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

describe('parseUraCarparks', () => {
  // Stands in for the SVY21 conversion, which is tested in scripts/svy21.test.ts.
  const toLatLng = (x: number, y: number) => ({ lat: y / 24_000, lng: x / 299 });
  const parse = (...rows: unknown[]) => parseUraCarparks(rows, toLatLng);

  it('lists each carpark once, with a tidy name, its first map point and its car lots', () => {
    const geometries = [{ coordinates: '31063.017,31665.0933' }, { coordinates: '31100,31700' }];
    expect(parse(row({ ppName: 'ADAM RD -  DUNEARN ', geometries }), row({ startTime: '05.00 PM' }))).toEqual(
      [
        {
          id: 'URA-A0004',
          name: 'ADAM RD - DUNEARN',
          lat: expect.closeTo(1.319379, 5) as number,
          lng: expect.closeTo(103.88969, 5) as number,
          carLots: 69,
        },
      ],
    );
  });

  it('removes the stray space URA puts after the 22nd character of a long name', () => {
    const nameOf = (ppName: string) => parse(row({ ppName }))[0]!.name;
    expect(nameOf('ADAM RD - DUNEARN CLOS E OFF ST')).toBe('ADAM RD - DUNEARN CLOSE OFF ST');
    // A real space next to the stray one stays.
    expect(nameOf('ARAB ST - QUEEN ST OFF  ST')).toBe('ARAB ST - QUEEN ST OFF ST');
    expect(nameOf('ALIWAL ST ')).toBe('ALIWAL ST');
  });

  it('skips rows for other vehicles and carparks without a point in Singapore', () => {
    expect(
      parse(
        row({ vehCat: 'Motorcycle' }),
        row({ ppCode: 'B1', geometries: [] }),
        row({ ppCode: 'B2', geometries: [{ coordinates: '0,0' }] }),
        row({ ppCode: 'B3', geometries: undefined }),
      ),
    ).toEqual([]);
  });

  it('keeps a carpark whose lot total is missing or zero, without a total', () => {
    expect(parse(row({ parkCapacity: 0 }))[0]!.carLots).toBeNull();
    expect(parse(row({ parkCapacity: undefined }))[0]!.carLots).toBeNull();
  });
});
