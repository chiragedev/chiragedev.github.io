'use strict';

const properties = [
  {id:1, name:'Riad Dar El Bacha', city:'Marrakech', type:'Villa', area:420, valuation:3800000, yield:5.7},
  {id:2, name:'Ocean View Apartment', city:'Casablanca', type:'Apartment', area:145, valuation:1950000, yield:4.2},
  {id:3, name:'Bureau Mohammed V', city:'Rabat', type:'Office', area:280, valuation:5200000, yield:3.8},
  {id:4, name:'Villa Jardin Majorelle', city:'Marrakech', type:'Villa', area:850, valuation:12500000, yield:6.8},
  {id:5, name:'Terrain Constructible', city:'Tangier', type:'Land', area:2000, valuation:4000000, yield:3.5},
  {id:6, name:'Local Commercial Médina', city:'Fes', type:'Retail', area:95, valuation:980000, yield:7.2},
];
const propertyIds = new Set(properties.map(property => property.id));
const totalShares = 10000;
const comparisonLimit = 3;
const defaultAssumptions = {shares:10, vacancy:10, costs:15};
const storageKey = 'darifi-workbench-v1';
const currency = new Intl.NumberFormat('en-MA', {style:'currency', currency:'MAD', maximumFractionDigits:2});
const wholeNumber = new Intl.NumberFormat('en-MA');
const elements = Object.fromEntries(
  ['search','city','sort','saved','reset','shares','vacancy','costs','properties','no-properties','results','invalid','share','export','feedback']
    .map(id => [id, document.getElementById(id)])
);

function normalizeIds(values, max) {
  return Array.isArray(values) ? [...new Set(values.filter(value => propertyIds.has(value)))].slice(0, max) : [];
}

function validAssumption(key, value) {
  const input = elements[key];
  return Number.isInteger(value) && value >= Number(input.min) && value <= Number(input.max);
}

function restoredState() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
}

const stored = restoredState();
const params = new URLSearchParams(location.search);
let selected = Array.isArray(stored.selected) ? normalizeIds(stored.selected, comparisonLimit) : [1,2];
if (params.has('compare')) selected = normalizeIds(params.get('compare').split(',').map(Number), comparisonLimit);
const favorites = new Set(normalizeIds(stored.favorites, properties.length));
const assumptions = {...defaultAssumptions};
for (const key of Object.keys(assumptions)) {
  const fromLink = params.get(key);
  if (fromLink !== null && /^\d+$/.test(fromLink) && validAssumption(key, Number(fromLink))) {
    assumptions[key] = Number(fromLink);
  } else if (validAssumption(key, stored.assumptions?.[key])) {
    assumptions[key] = stored.assumptions[key];
  }
  elements[key].value = assumptions[key];
}

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({selected, favorites:[...favorites], assumptions}));
  } catch {
    elements.feedback.textContent = 'Storage is unavailable. These changes last until this tab closes.';
  }
}

function scenario(property) {
  const sharePrice = property.valuation / totalShares;
  const sampleCost = sharePrice * assumptions.shares;
  const monthlyGross = sampleCost * property.yield / 100 / 12;
  const monthlyNet = monthlyGross * (1 - assumptions.vacancy / 100) * (1 - assumptions.costs / 100);
  return {sharePrice, sampleCost, monthlyGross, monthlyNet};
}

function drawInventory() {
  const query = elements.search.value.trim().toLocaleLowerCase();
  const savedOnly = elements.saved.getAttribute('aria-pressed') === 'true';
  const sorters = {price:(a,b) => a.valuation - b.valuation, yield:(a,b) => b.yield - a.yield, area:(a,b) => b.area - a.area};
  const shown = properties.filter(property =>
    (!savedOnly || favorites.has(property.id)) &&
    (!elements.city.value || property.city === elements.city.value) &&
    `${property.name} ${property.city} ${property.type}`.toLocaleLowerCase().includes(query)
  ).sort(sorters[elements.sort.value]);
  elements.properties.innerHTML = shown.map(property => {
    const {id, name, city, type, valuation} = property;
    const picked = selected.includes(id);
    const saved = favorites.has(id);
    return `<li class="property"><span class="city">${city} · ${type}</span>
      <h3><a href="../properties/${id}/">${name}</a></h3><p>${currency.format(valuation / totalShares)} / sample share</p>
      <div class="actions"><button class="pick" type="button" data-pick="${id}" aria-pressed="${picked}" aria-label="Compare ${name}">${picked ? 'Comparing' : 'Compare'}</button>
      <button type="button" data-favorite="${id}" aria-pressed="${saved}" aria-label="Save ${name}">${saved ? 'Saved' : 'Save'}</button></div></li>`;
  }).join('');
  elements['no-properties'].hidden = shown.length > 0;
}

function validInputs() {
  return Object.keys(assumptions).every(key => validAssumption(key, elements[key].valueAsNumber));
}

function comparedProperties() {
  return selected.map(id => properties.find(property => property.id === id));
}

function drawResults() {
  const valid = validInputs();
  elements.invalid.hidden = valid;
  elements.export.disabled = !valid || !selected.length;
  elements.share.disabled = !valid || !selected.length;
  if (!valid) {
    elements.results.replaceChildren();
    return;
  }
  const rows = comparedProperties().map(property => {
    const result = scenario(property);
    const ownership = (assumptions.shares / totalShares * 100).toFixed(2);
    return `<article class="result"><h3>${property.name}</h3><p class="money">${currency.format(result.monthlyNet)}</p>
      <span>Estimated net monthly amount</span><dl>
      <div><dt>Sample share cost</dt><dd>${currency.format(result.sampleCost)}</dd></div>
      <div><dt>Sample gross monthly</dt><dd>${currency.format(result.monthlyGross)}</dd></div>
      <div><dt>Sample yield used</dt><dd>${property.yield}%</dd></div>
      <div><dt>Share of demo property</dt><dd>${ownership}%</dd></div>
      <div><dt>Area</dt><dd>${wholeNumber.format(property.area)} m²</dd></div></dl></article>`;
  });
  elements.results.innerHTML = rows.join('') || '<p class="empty">Choose a property to see its sample scenario here.</p>';
}

for (const city of [...new Set(properties.map(property => property.city))].sort()) {
  elements.city.add(new Option(city, city));
}
elements.search.addEventListener('input', drawInventory);
elements.city.addEventListener('change', drawInventory);
elements.sort.addEventListener('change', drawInventory);
elements.saved.addEventListener('click', () => {
  const next = elements.saved.getAttribute('aria-pressed') !== 'true';
  elements.saved.setAttribute('aria-pressed', String(next));
  drawInventory();
});
elements.properties.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const id = Number(button.dataset.pick ?? button.dataset.favorite);
  elements.feedback.textContent = '';
  if (button.dataset.pick) {
    if (selected.includes(id)) selected = selected.filter(value => value !== id);
    else if (selected.length < comparisonLimit) selected.push(id);
    else {
      elements.feedback.textContent = 'You can compare three properties. Remove one to choose another.';
      return;
    }
  } else if (favorites.has(id)) favorites.delete(id);
  else favorites.add(id);
  persist();
  drawInventory();
  drawResults();
  const replacement = elements.properties.querySelector(`[data-${button.dataset.pick ? 'pick' : 'favorite'}="${id}"]`);
  (replacement ?? elements.saved).focus({preventScroll:true});
});
for (const key of Object.keys(assumptions)) {
  elements[key].addEventListener('input', () => {
    if (validInputs()) {
      for (const name of Object.keys(assumptions)) assumptions[name] = elements[name].valueAsNumber;
      persist();
    }
    drawResults();
  });
}
elements.reset.addEventListener('click', () => {
  Object.assign(assumptions, defaultAssumptions);
  for (const key of Object.keys(assumptions)) elements[key].value = assumptions[key];
  persist();
  drawResults();
});
elements.share.addEventListener('click', async () => {
  const url = new URL(location.href);
  url.searchParams.set('compare', selected.join(','));
  for (const [key, value] of Object.entries(assumptions)) url.searchParams.set(key, String(value));
  try {
    await navigator.clipboard.writeText(url.href);
    elements.feedback.textContent = 'Scenario link copied.';
  } catch {
    const link = document.createElement('a');
    link.href = url.href;
    link.textContent = 'Open this scenario link to copy it from your address bar.';
    elements.feedback.replaceChildren(link);
  }
});
elements.export.addEventListener('click', () => {
  const columns = ['Sample property','City','Type','Sample shares','Vacancy %','Operating costs %','Sample yield %','Share price MAD','Total sample cost MAD','Monthly gross MAD','Monthly net MAD'];
  const rows = comparedProperties().map(property => {
    const metrics = scenario(property);
    return [property.name, property.city, property.type, assumptions.shares, assumptions.vacancy, assumptions.costs, property.yield,
      metrics.sharePrice.toFixed(2), metrics.sampleCost.toFixed(2), metrics.monthlyGross.toFixed(2), metrics.monthlyNet.toFixed(2)];
  });
  const csv = [columns, ...rows].map(row => row.map(cell => `"${String(cell).replaceAll('"','""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], {type:'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'darifi-sample-scenarios.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

drawInventory();
drawResults();
