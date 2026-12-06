# 003: Drop the OneMotoring rates directory

Date: 2026-12-01 · Status: superseded for mall rates by 008

**Context.** v1 scraped LTA OneMotoring parking-rate pages with a Python script. The v1 spec itself
records that LTA's terms require prior written permission for republication and that none was obtained.
It also added a second language and toolchain.

**Decision.** Not built. If non-HDB coverage is needed, add official sources as new provider files
(LTA DataMall carpark availability, URA Data Service rates), after checking their terms.

**Consequences.** HDB-only coverage for now; no licence risk; one language.
