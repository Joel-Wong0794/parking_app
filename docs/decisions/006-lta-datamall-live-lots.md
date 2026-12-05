# 006: Add LTA DataMall live lots for malls and URA carparks

Date: 2026-12-05 · Status: accepted

**Context.** The app listed HDB carparks only. Decision 003 ruled out scraping OneMotoring and pointed
to official feeds. LTA DataMall `CarParkAvailabilityv2` gives live free lots for HDB, URA and LTA's list
of major malls and developments (Orchard, Marina, HarbourFront, Jurong Lake District), with a free
account key. It publishes no total lots, rates, hours or time per count.

**Decision.** Keep data.gov.sg for HDB (it has totals). Add LTA and URA carparks from DataMall as a
second kind of result (`source: 'lta'` in the API contract), built from the live feed with no static
list. Status for a count without a total uses the count alone; price is "Not listed". If DataMall fails
on its own, HDB stays live and LTA carparks keep their last counts.

**Consequences.** One more secret (`LTA_ACCOUNT_KEY`) and up to about six extra requests a minute.
Mall and URA carparks rank after priced ones and can't match "Free parking only" or "Night parking".
URA rates (URA Data Service) are the natural next step; mall rates have no current licensed source.
