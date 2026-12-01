import { describe, expect, it } from 'vitest';
import { parseAvailability } from './datagov.js';

const record = (carpark_number: string, update_datetime: string, info: [string, string, string][]) => ({
  carpark_number,
  update_datetime,
  carpark_info: info.map(([lot_type, lots_available, total_lots]) => ({
    lot_type,
    lots_available,
    total_lots,
  })),
});

describe('parseAvailability', () => {
  it('converts string counts to integers and keeps car lots only', () => {
    const lots = parseAvailability({
      items: [
        {
          timestamp: '2026-12-01T11:41:00+08:00',
          carpark_data: [
            record('HE12', '2026-12-01T11:40:12', [
              ['C', '32', '105'],
              ['Y', '3', '10'],
            ]),
            record('MOTO', '2026-12-01T11:40:12', [['Y', '5', '20']]),
          ],
        },
      ],
    });
    expect(lots).toEqual({ HE12: { available: 32, total: 105, updatedAt: '2026-12-01T11:40:12' } });
  });

  it('keeps the most recent record when a carpark number repeats', () => {
    const lots = parseAvailability({
      items: [
        {
          timestamp: '2026-12-01T11:41:00+08:00',
          carpark_data: [
            record('A1', '2026-12-01T11:30:00', [['C', '1', '50']]),
            record('A1', '2026-12-01T11:40:00', [['C', '9', '50']]),
            record('A1', '2026-12-01T11:20:00', [['C', '4', '50']]),
          ],
        },
      ],
    });
    expect(lots.A1?.available).toBe(9);
  });

  it('skips counts that are not numbers', () => {
    const lots = parseAvailability({
      items: [{ timestamp: 'x', carpark_data: [record('B2', '2026-12-01T11:40:00', [['C', 'n/a', '50']])] }],
    });
    expect(lots).toEqual({});
  });
});
