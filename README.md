# US neighborhoods

**[Open the live map](https://jakekatz1.github.io/us-neighborhoods/)** (works on phones)

An interactive map of the United States where each dot is one of something:

| Page | A dot is | Source |
|---|---|---|
| Income | a household, colored by yearly income (130 million) | Census survey 2020–2024, by block group |
| Race | a person (331 million) | 2020 Census, by block |
| Commute | a worker, colored by how they get to work (160 million) | Census survey 2020–2024, by block group |
| Crime | a reported offense (878,000 in 23 places), over FBI rates by police area | city police open data, FBI 2025 |
| Age | a building with its year built (26.6 million), and elsewhere a home | county and city records, Census survey |

**What the dots do and don't show.** Census dots carry each neighborhood's real mix, but sit at random spots in the right
Census block: no dot is a particular person, household or home. Crime dots are real reports, with locations the departments
rounded to the block. Sexual offenses are left out, so no dot can point to a victim's home.

It is the second half of [us-home-values](https://github.com/jakekatz1/us-home-values), split off so each site stays under
GitHub's 1 GB limit. The two look and work as one map: the Prices tab opens the other site at the same spot. That README
explains how the map works, who did what, and how to run it. The code is the same in both; `js/site.js` says which pages and
data live where. The scripts that made the dots are in [`scripts/`](scripts).

Data details are under "About the data" on the map.
