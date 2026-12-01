/** Static details of one HDB carpark, produced by scripts/build-carparks.ts from data.gov.sg. */
export type CarparkInfo = {
  /** HDB carpark number, e.g. "ACB". Joins to live availability. */
  id: string;
  /** Raw uppercase address from HDB, e.g. "BLK 270/271 ALBERT CENTRE BASEMENT CAR PARK". */
  address: string;
  lat: number;
  lng: number;
  /** e.g. "MULTI-STOREY CAR PARK" */
  type: string;
  /** "ELECTRONIC PARKING" or "COUPON PARKING" */
  system: string;
  /** Raw short-term parking hours, e.g. "WHOLE DAY", "7AM-10.30PM", "NO" (season parking only). */
  shortTerm: string;
  /** Raw free-parking rule, e.g. "NO", "SUN & PH FR 7AM-10.30PM". */
  freeParking: string;
  nightParking: boolean;
  decks: number;
  /** Metres; null when HDB records 0 (unknown). */
  gantryHeight: number | null;
  basement: boolean;
};

/** Live car-lot availability for one carpark. */
export type Lots = {
  available: number;
  total: number;
  /** Timestamp from data.gov.sg in Singapore time without offset, e.g. "2026-12-01T17:33:41". */
  updatedAt: string;
};
