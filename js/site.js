/*
  site.js: which page lives on which site. All sites run exactly this code and look like one map; each has its own
  repository, so none comes near GitHub's 1 GB limit. They share a web address (jakekatz1.github.io), so any of them can
  read the others' data files, and a tab that lives elsewhere opens that site at the same spot.
*/

const SITES = {
  price: 'us-home-values',
  income: 'us-neighborhoods',
  race: 'us-neighborhoods',
  commute: 'us-neighborhoods',
  crime: 'us-neighborhoods',
  age: 'us-neighborhoods',
};
const HERE = location.pathname.split('/')[1]; // this site's name

// where data files are kept, by the start of their path; anything else is shared by all pages
const SHARED = 'us-neighborhoods';
const KEPT = [
  [/^(v\/hv\/|hb\/)/, SITES.price],
  [/^p\/i/, SITES.income],
  [/^d\/(0\.|1\/)/, SITES.race],
  [/^p\/c/, SITES.commute],
  [/^(n\/|c\/|v\/crime\/)/, SITES.crime],
  [/^(bl\/|v\/fp\/|p\/h)/, SITES.age],
];
const dataPath = (url) => {
  const at = (KEPT.find(([start]) => start.test(url)) || [null, SHARED])[1];
  return at === HERE ? url : '/' + at + '/' + url;
};

// where the page opens: ?view=race#zoom/latitude/longitude, as the other sites' links give it
const isHere = (view) => SITES[view] === HERE;
const START = {
  view: new URLSearchParams(location.search).get('view'),
  at: (location.hash.match(/^#([\d.]+)\/(-?[\d.]+)\/(-?[\d.]+)$/) || []).slice(1).map(Number),
};
if (!SITES[START.view] || !isHere(START.view)) START.view = Object.keys(SITES).find(isHere) || 'price';

// open the site with this tab, at the same spot
function openOtherSite(view) {
  const c = map.getCenter();
  location.href = `/${SITES[view]}/?view=${view}#${map.getZoom().toFixed(2)}/${c.lat.toFixed(5)}/${c.lng.toFixed(5)}`;
}
