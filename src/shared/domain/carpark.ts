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
  /** Null when the feed publishes no total (LTA DataMall). 0 means HDB has no data. */
  total: number | null;
  /**
   * Singapore time without offset, e.g. "2026-12-01T17:33:41". From data.gov.sg for HDB; for LTA
   * DataMall, which gives no time per carpark, it is when the server fetched the count.
   */
  updatedAt: string;
};

/**
 * A non-HDB carpark from LTA DataMall: a mall or development (agency LTA) or a URA public carpark.
 * Its details come with each live count; there is no static list and no published rate.
 */
export type OtherCarpark = {
  /** Agency plus LTA's CarParkID, e.g. "LTA-12" or "URA-A0045", so it never clashes with HDB numbers. */
  id: string;
  /** LTA's "Development" text, e.g. "Suntec City". */
  name: string;
  /** LTA's "Area", e.g. "Marina"; empty for URA carparks. */
  area: string;
  agency: 'LTA' | 'URA';
  lat: number;
  lng: number;
  lots: Lots;
};
