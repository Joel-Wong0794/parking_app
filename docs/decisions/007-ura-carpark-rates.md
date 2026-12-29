# 007: Price URA carparks from the URA Data Service

Date: 2026-12-06 · Status: accepted

**Context.** Decision 006 added URA public carparks from LTA DataMall with live lots but no price, so they
could not compete with HDB carparks on cost. The URA Data Service publishes car rates for every URA
carpark as structured time bands, under its API terms and the Singapore Open Data Licence (commercial use
allowed, attribution required). It needs an access key and a token issued each day.

**Decision.** Record the rates with `npm run data:ura-rates` into `data/ura-rates.json`, bundled with the
API like `carparks.json`, instead of calling URA at run time. URA revises rates rarely, so a recorded
file is accurate in practice, keeps requests fast, and means the deployed app needs neither the key nor
URA to be up. Rates join to DataMall carparks by code and are priced in 30-minute blocks with caps
(`docs/rules.md`). The map credits URA.

**Update, 2026-12-29.** The same URA response gives each carpark's name, location and total lots, which
the script used to drop. That hid the 567 or so carparks DataMall does not count. `npm run data:ura-rates`
now also records them into `data/ura-carparks.json`, and they show with the status "No live count"
(decision 010).

**Consequences.** One more data file to refresh by hand when URA changes rates; `recordedAt` in the file
says when it was last done. `URA_ACCESS_KEY` is only needed on the machine that records. Mall rates
remain out of scope: their only current source is OneMotoring, which needs LTA's written permission
(decision 003).
