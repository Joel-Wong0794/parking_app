# 008: Show mall rates from LTA OneMotoring

Date: 2026-12-06 · Status: accepted · Supersedes: 003 for mall rates

**Context.** Since decision 006, malls and developments show live lots but "Not listed" for price. The
only current source of mall rates is LTA OneMotoring's parking-rate pages. Decision 003 dropped them
because LTA's terms require prior written permission to republish, and none was obtained. The
data.gov.sg mall rates dataset dates from 2018 and was rejected as too old.

**Decision.** The owner chose to use the OneMotoring rates anyway, without that permission, with a credit
to LTA OneMotoring on the map and a link to the carpark's OneMotoring page on every mall card.
`npm run data:mall-rates` records the pages (one request a second, as the site's robots.txt asks) into
`data/mall-rates.json`; the app never fetches OneMotoring at run time. Rates are matched to DataMall
carparks by name and priced only when the listed text is unambiguous (`docs/rules.md`).

**Consequences.** Licence risk: LTA may ask for the rates to be removed; if so, delete
`data/mall-rates.json` (the app falls back to "Not listed"). Rates are as current as the last
recording, and the cards say to check the signs. Asking LTA for permission would remove the risk.
