/**
 * HDB short-term parking tariff used for estimates. Change rates here, not in pricing logic.
 *
 * Source: docs/v1-build-instructions.md §4 (HDB published rates). NOT yet re-verified against
 * hdb.gov.sg for this build. Re-verify, then update `verifiedOn`, before each release.
 * All money is in cents to avoid floating-point rounding.
 */
export const TARIFFS = {
  verifiedOn: null as string | null,
  blockMinutes: 30,
  standardCentsPerBlock: 60,
  centralCentsPerBlock: 120,
  /** Central-area premium applies Mon–Sat (1–6), 7:00 am to 5:00 pm. */
  centralPremium: { days: [1, 2, 3, 4, 5, 6], start: 7 * 60, end: 17 * 60 },
  /** Night parking 10:30 pm to 7:00 am; one night's charge is capped when the carpark offers night parking. */
  night: { start: 22 * 60 + 30, end: 7 * 60, capCents: 500 },

  /**
   * Central-area carparks (HDB's published list). All 16 exist in the dataset and lie in the city centre.
   * Unlisted carparks get standard rates, so a missing entry under-estimates rather than over-estimates.
   */
  centralAreaCarparks: [
    'ACB',
    'BBB',
    'BRB1',
    'CY',
    'DUXM',
    'HLM',
    'KAB',
    'KAM',
    'KAS',
    'PRM',
    'SLS',
    'SR1',
    'SR2',
    'TPM',
    'UCS',
    'WCB',
  ],

  /**
   * Singapore public holidays, including observed Monday holidays. 2026 follows MOM's announced list;
   * 2027 dates for Hari Raya Puasa, Hari Raya Haji, Vesak Day and Deepavali are provisional.
   * Verify both years at mom.gov.sg before release.
   */
  publicHolidays: [
    // 2026
    '2026-01-01',
    '2026-02-17',
    '2026-02-18',
    '2026-03-21',
    '2026-04-03',
    '2026-05-01',
    '2026-05-27',
    '2026-05-31',
    '2026-06-01',
    '2026-08-09',
    '2026-08-10',
    '2026-11-08',
    '2026-11-09',
    '2026-12-25',
    // 2027 (provisional)
    '2027-01-01',
    '2027-02-06',
    '2027-02-07',
    '2027-02-08',
    '2027-03-10',
    '2027-03-26',
    '2027-05-01',
    '2027-05-17',
    '2027-05-20',
    '2027-08-09',
    '2027-10-28',
    '2027-12-25',
  ],
};

export type Tariffs = typeof TARIFFS;
