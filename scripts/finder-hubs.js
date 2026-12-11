/* Builds the search + map page (map.html), the finder dataset (data/finder.json),
   and the "Car condos near <metro>" hub pages (car-condos-near/*). Called from generate.js. */
const fs = require('fs');
const path = require('path');

module.exports = function buildFinderAndHubs(ctx) {
  const { ROOT, DATA, DETAILS, STATE_NAMES, page, esc, slug, ld, cityByKey, cleanCity, BEST_BY_STATE, STATE_GUIDES, PI_STATES } = ctx;
  const { parsePrice } = require('./prices');

  // ---------- helpers ----------
  const fmt = v => v == null ? '' : (v >= 1e6 ? '$' + (v / 1e6).toFixed(v >= 1e7 ? 0 : 2).replace(/\.?0+$/, '') + 'M' : '$' + Math.round(v / 1e3) + 'K');
  const med = a => { const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const R = Math.PI / 180;
  const miles = (a, b, c, d) => { const h = Math.sin((c - a) * R / 2) ** 2 + Math.cos(a * R) * Math.cos(c * R) * Math.sin((d - b) * R / 2) ** 2; return 2 * 3958.8 * Math.asin(Math.sqrt(h)); };
  const mi = d => d < 1 ? 'under 1 mile' : Math.round(d) === 1 ? '1 mile' : Math.round(d) + ' miles';
  const miShort = d => (d < 1 ? '<1' : Math.round(d)) + ' mi';
  const list = (arr) => arr.length <= 1 ? arr.join('') : arr.length === 2 ? arr.join(' and ') : arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1];
  const STATUS_LABEL = { 'Selling': 'Selling now', 'Under construction': 'Under construction', 'Planned': 'Planned', 'Resale only': 'Resale only', 'Established': 'Established' };
  const STATUS_COLOR = { 'Selling': '#0054A6', 'Under construction': '#D97706', 'Planned': '#A855F7', 'Resale only': '#0E7A4E', 'Established': '#64748B' };
  const today = new Date();
  const monthName = today.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'America/New_York' });

  // unit sizes (sq ft) from researched details
  function unitSqft(d) {
    if (!d || !d.size) return null;
    const s = String(d.size).replace(/(\d),(\d{3})/g, '$1$2');
    const nums = [];
    let m;
    const reRange = /(\d{3,5})\s*(?:to|–|-)\s*(\d{3,5})\+?\s*(?:sq\.? ?ft|square feet)/gi;
    while ((m = reRange.exec(s))) nums.push(+m[1], +m[2]);
    const reOne = /(\d{3,5})\+?\s*(?:sq\.? ?ft|square feet)/gi;
    while ((m = reOne.exec(s))) nums.push(+m[1]);
    const reDim = /(\d{2,3})\s*(?:x|×)\s*(\d{2,3})\s*(?:ft|feet|')/gi;
    while ((m = reDim.exec(s))) nums.push(+m[1] * +m[2]);
    const wd = s.match(/((?:\d{2,3}(?:,| or| and)?\s*)+)\s*ft wide[^\d]*(\d{2,3})\s*ft deep/i);
    if (wd) { const deep = +wd[2]; (wd[1].match(/\d{2,3}/g) || []).forEach(w => nums.push(+w * deep)); }
    const ok = nums.filter(n => n >= 150 && n <= 20000);
    if (!ok.length) return null;
    return [Math.min(...ok), Math.max(...ok)];
  }
  const RV_RE = /\bRV\b|R\.V\.|\bboat|motorhome|motor coach|\bcoach\b|marine|big boy|\btoy/i;

  // ---------- finder dataset ----------
  let XY = {};
  try { XY = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'map-xy.json'), 'utf8')); } catch (e) {}
  const rows = DATA.communities.filter(c => c.lat != null && c.lng != null).map(c => {
    const d = DETAILS[c.slug];
    const pp = parsePrice(c.priceNote);
    const sf = unitSqft(d);
    const rvText = c.name + ' ' + (d ? [d.size, d.doors, (d.amenities || []).join(' '), d.summary].join(' ') : '');
    const r = { n: c.name, s: c.slug, c: cleanCity(c.city), st: c.state, ss: c.status, la: +c.lat.toFixed(4), lo: +c.lng.toFixed(4) };
    if (c.units) r.u = c.units;
    if (pp && pp.low) r.p = Math.round(pp.low);
    if (c.priceNote && c.priceNote !== 'Inquire') r.pn = c.priceNote;
    r.o = c.offer || 'buy';
    if (c.track) r.t = 1;
    if (RV_RE.test(rvText)) r.rv = 1;
    if (sf) r.sf = sf;
    if (d) r.d = 1;
    if (XY[c.slug]) { r.x = XY[c.slug][0]; r.y = XY[c.slug][1]; }
    return r;
  });
  fs.writeFileSync(path.join(ROOT, 'data', 'finder.json'), JSON.stringify(rows));

  // national + state medians for context
  const pricedAll = rows.filter(r => r.p).map(r => r.p);
  const NAT_MED = med(pricedAll);

  // ---------- metros ----------
  const METRO_SRC = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'metros.json'), 'utf8')).metros;
  const metros = METRO_SRC.map(m => {
    const key = slug(m.city) + '-' + m.st.toLowerCase();
    const near = rows.map(r => Object.assign({}, r, { _d: miles(m.lat, m.lng, r.la, r.lo) })).filter(r => r._d <= 75).sort((a, b) => a._d - b._d);
    return Object.assign({}, m, { key, near, n50: near.filter(r => r._d <= 50).length, n25: near.filter(r => r._d <= 25).length });
  });
  const hubs = metros.filter(m => m.n50 >= 5).sort((a, b) => b.n50 - a.n50);
  const hubByKey = {}; hubs.forEach(h => { hubByKey[h.key] = h; });
  const metroAttr = JSON.stringify(hubs.slice().sort((a, b) => a.city.localeCompare(b.city)).map(h => [h.key, h.city, h.st, h.lat, h.lng].concat(XY['metro:' + h.key] || [])));

  // static card (same markup the finder renders, for crawlers / no-JS)
  const cardHtml = (c, pre) => {
    const offer = c.o === 'both' ? '<span class="chip rent">Buy or rent</span>' : c.o === 'rent' ? '<span class="chip rent">For rent</span>' : '';
    const meta = [c.u ? c.u + ' units' : '', c.sf ? (c.sf[0] === c.sf[1] ? c.sf[0].toLocaleString('en-US') : c.sf[0].toLocaleString('en-US') + ' to ' + c.sf[1].toLocaleString('en-US')) + ' sq ft' : ''].filter(Boolean).join(' · ');
    const badges = [c.t ? '<span class="fx-badge">Track access</span>' : '', c.rv ? '<span class="fx-badge">RV &amp; boat</span>' : '', c.d ? '<span class="fx-badge fx-b-spec">Full specs</span>' : ''].join('');
    return `<a class="fx-card" href="${pre}communities/${c.s}"><div class="fx-c-top"><span class="fx-st"><i class="fx-dot" style="background:${STATUS_COLOR[c.ss]}"></i>${STATUS_LABEL[c.ss]}</span>${offer}${c._d != null ? `<span class="fx-dist">${miShort(c._d)}</span>` : ''}</div><h3>${esc(c.n)}</h3><div class="fx-c-loc">${esc(c.c)}, ${c.st}</div><div class="fx-c-price">${c.p ? 'From ' + fmt(c.p) : esc(c.pn && /\$|\d/.test(c.pn) ? c.pn : 'Price on request')}</div>${meta ? `<div class="fx-c-meta">${meta}</div>` : ''}${badges ? `<div class="fx-c-badges">${badges}</div>` : ''}<span class="fx-c-go">View community</span></a>`;
  };
  const finderShell = (attrs, staticCards) => `<div class="fx" data-finder ${attrs}>
  <aside class="fx-aside" aria-label="Filters"><noscript><p class="fx-hint">Turn on JavaScript to filter and sort.</p></noscript></aside>
  <div class="fx-main"><div class="fx-list">${staticCards}</div></div>
</div>`;

  // ---------- hub pages ----------
  fs.mkdirSync(path.join(ROOT, 'car-condos-near'), { recursive: true });
  const urls = [];
  const hubsByState = {};
  for (const h of hubs) {
    (hubsByState[h.st] = hubsByState[h.st] || []).push(h);
    const name = h.city, full = `${h.city}, ${h.st}`, stName = STATE_NAMES[h.st];
    const in50 = h.near.filter(r => r._d <= 50);
    const in25 = in50.filter(r => r._d <= 25);
    const nearest = in50[0];
    const selling = in50.filter(r => r.ss === 'Selling');
    const pipeline = in50.filter(r => r.ss === 'Under construction' || r.ss === 'Planned');
    const rent = in50.filter(r => r.o === 'both' || r.o === 'rent');
    const resale = in50.filter(r => r.ss === 'Resale only' || r.ss === 'Established');
    const priced = in50.filter(r => r.p).sort((a, b) => a.p - b.p);
    const medP = priced.length >= 3 ? med(priced.map(r => r.p)) : null;
    const track = in50.filter(r => r.t), rv = in50.filter(r => r.rv);
    const states = [...new Set(in50.map(r => r.st))];
    const cityGroups = {};
    in50.forEach(r => { const k = r.c + '|' + r.st; (cityGroups[k] = cityGroups[k] || []).push(r); });
    const cityRows = Object.entries(cityGroups).map(([k, v]) => ({ city: k.split('|')[0], st: k.split('|')[1], n: v.length, d: Math.min(...v.map(x => x._d)), priced: v.filter(x => x.p).map(x => x.p) })).sort((a, b) => b.n - a.n || a.d - b.d);
    const topCities = cityRows.slice(0, 3).map(c => `${c.city} (${c.n})`);
    const stMed = PI_STATES[h.st] && PI_STATES[h.st].median;
    const url = `https://automotivecondos.com/car-condos-near/${h.key}`;

    // copy, all from the data
    const lede = `${in50.length} car condo and garage condo communities sit within 50 miles of downtown ${name}${in25.length ? `, and ${in25.length} of them are within 25 miles` : ''}. Compare every one by distance, price, status and size, then filter down to the few worth a visit.`;
    const pMarket = [
      `The closest community to downtown ${name} is <a href="../communities/${nearest.s}">${esc(nearest.n)}</a> in ${esc(nearest.c)}, about ${mi(nearest._d)} away.`,
      selling.length ? `${selling.length === in50.length ? 'Every one of them is' : `${selling.length} of the ${in50.length} are`} selling units now${pipeline.length ? `, and ${pipeline.length} more ${pipeline.length === 1 ? 'is' : 'are'} under construction or planned, which is where pre-construction pricing usually lives` : ''}.` : (pipeline.length ? `${pipeline.length} ${pipeline.length === 1 ? 'community is' : 'communities are'} under construction or planned.` : ''),
      resale.length ? `The other ${resale.length} ${resale.length === 1 ? 'is a built-out community' : 'are built-out communities'} where units change hands on the resale market.` : '',
      cityRows.length > 1 ? `Most of the inventory is in ${list(topCities)}${states.length > 1 ? `, and the 50-mile radius crosses into ${list(states.filter(s => s !== h.st).map(s => STATE_NAMES[s]))}` : ''}.` : ''
    ].filter(Boolean).join(' ');
    let pPrice;
    if (medP) {
      const vsNat = medP >= NAT_MED ? `${Math.round((medP / NAT_MED - 1) * 100)}% above` : `${Math.round((1 - medP / NAT_MED) * 100)}% below`;
      pPrice = `${priced.length} of the ${in50.length} communities near ${name} publish a starting price. The median entry price is <strong>${fmt(medP)}</strong>, which is ${Math.abs(medP / NAT_MED - 1) < 0.03 ? 'right in line with' : vsNat} the national median of ${fmt(NAT_MED)} on our <a href="../price-index">Car Condo Price Index</a>. The lowest published entry price is ${fmt(priced[0].p)} at <a href="../communities/${priced[0].s}">${esc(priced[0].n)}</a>, and the highest is ${fmt(priced[priced.length - 1].p)} at <a href="../communities/${priced[priced.length - 1].s}">${esc(priced[priced.length - 1].n)}</a>.`;
    } else if (priced.length) {
      pPrice = `Only ${priced.length} of the ${in50.length} communities near ${name} publish a starting price (${priced.map(r => `${esc(r.n)} from ${fmt(r.p)}`).join('; ')}). The rest quote by unit, so ask each one for a current price sheet.${stMed ? ` For context, the median entry price across ${stName} is ${fmt(stMed)}.` : ''}`;
    } else {
      pPrice = `None of the communities near ${name} publish prices online; they quote by unit and by availability. ${stMed ? `Across ${stName}, the median entry price is ${fmt(stMed)}, and n` : 'N'}ationally it is ${fmt(NAT_MED)}. Ask for a price sheet and the current association dues before you tour.`;
    }
    const pRent = rent.length
      ? `If you would rather rent before you buy, ${rent.length === 1 ? `${esc(rent[0].n)} also offers` : `${rent.length} communities near ${name} also offer`} units for rent. Use the For rent filter above to see ${rent.length === 1 ? 'it' : 'them'} on the map.`
      : `None of the communities near ${name} advertise rentals right now, although individual owners sometimes lease their units privately. Ask the community manager, or see <a href="../car-condos-for-rent">car condos for rent</a> nationwide.`;
    const pExtras = [track.length ? `${track.length} ${track.length === 1 ? 'community has' : 'communities have'} racetrack access` : '', rv.length ? `${rv.length} ${rv.length === 1 ? 'has' : 'have'} units sized for RVs and boats` : ''].filter(Boolean);

    const faq = [
      [`How many car condos are near ${name}?`, `There are ${in50.length} car condo and garage condo communities within 50 miles of downtown ${full}, including ${in25.length} within 25 miles. ${selling.length} are selling units now${pipeline.length ? ` and ${pipeline.length} are under construction or planned` : ''}.`],
      [`How much does a car condo cost near ${name}?`, medP ? `Among the ${priced.length} communities near ${name} with published pricing, the median starting price is ${fmt(medP)}, ranging from ${fmt(priced[0].p)} to ${fmt(priced[priced.length - 1].p)}. Association dues, property tax and insurance are extra.` : `Most communities near ${name} quote prices by unit rather than publishing them.${stMed ? ` Across ${stName}, the median entry price is ${fmt(stMed)}.` : ''} The national median is ${fmt(NAT_MED)}.`],
      [`What is the closest car condo community to downtown ${name}?`, `${nearest.n} in ${nearest.c}, ${nearest.st} is the closest, about ${mi(nearest._d)} from downtown ${name}.${in50[1] ? ` Next is ${in50[1].n} in ${in50[1].c}, about ${mi(in50[1]._d)} away.` : ''}`],
      [`Can I rent a car condo near ${name}?`, rent.length ? `Yes. ${rent.length} ${rent.length === 1 ? 'community' : 'communities'} within 50 miles of ${name} ${rent.length === 1 ? 'offers' : 'offer'} units for rent: ${list(rent.slice(0, 4).map(r => r.n))}${rent.length > 4 ? ' and more' : ''}.` : `None of the communities near ${name} advertise rentals right now, but owners sometimes lease units privately. Ask the community manager directly.`],
      [`Are new car condos being built near ${name}?`, pipeline.length ? `Yes. ${pipeline.length} ${pipeline.length === 1 ? 'community is' : 'communities are'} under construction or planned within 50 miles: ${list(pipeline.slice(0, 4).map(r => `${r.n} (${r.c})`))}${pipeline.length > 4 ? ' and more' : ''}. Buying before completion often means lower pricing and more choice of units.` : `We are not tracking any communities under construction or planned within 50 miles of ${name} right now. New projects are added to the directory every week.`]
    ];

    const cityTable = cityRows.map(c => {
      const cp = cityByKey[c.city + '|' + c.st];
      return `<tr><td>${cp ? `<a href="../cities/${cp.slug}">${esc(c.city)}</a>` : esc(c.city)}, ${c.st}</td><td>${c.n}</td><td>${miShort(c.d)}</td><td>${c.priced.length ? fmt(Math.min(...c.priced)) : '<span class="meta">On request</span>'}</td></tr>`;
    }).join('');
    const pipeList = pipeline.map(r => `<li><a href="../communities/${r.s}">${esc(r.n)}</a> <span class="meta">${esc(r.c)}, ${r.st} · ${miShort(r._d)} · ${STATUS_LABEL[r.ss]}${r.p ? ' · from ' + fmt(r.p) : ''}</span></li>`).join('');
    const nearbyHubs = hubs.filter(o => o.key !== h.key).map(o => Object.assign({ dd: miles(h.lat, h.lng, o.lat, o.lng) }, o)).filter(o => o.dd <= 400).sort((a, b) => a.dd - b.dd).slice(0, 6);
    const best = BEST_BY_STATE[h.st];
    const related = [
      `<a class="pill" href="../states/${slug(stName)}">All ${stName} car condos</a>`,
      best ? `<a class="pill" href="../best/${best.slug}">Best car condos in ${stName}</a>` : '',
      STATE_GUIDES[h.st] ? `<a class="pill" href="../blog/${STATE_GUIDES[h.st]}">${stName} market guide</a>` : '',
      cityByKey[name + '|' + h.st] ? `<a class="pill" href="../cities/${cityByKey[name + '|' + h.st].slug}">Car condos in ${esc(name)} (city limits)</a>` : '',
      ...nearbyHubs.map(o => `<a class="pill" href="${o.key}">Near ${esc(o.city)}, ${o.st} <span style="color:var(--muted);font-weight:500">(${o.n50})</span></a>`),
      `<a class="pill" href="./">All metro areas</a>`
    ].filter(Boolean).join('');

    const embed = h.near.map(r => { const o = Object.assign({}, r); delete o._d; return o; });
    const title = `Car Condos Near ${full} (${in50.length} Within 50 Miles)`;
    const desc = `${in50.length} car condo and garage condo communities within 50 miles of ${full}${medP ? `, median entry price ${fmt(medP)}` : ''}. Compare distance, price, status and unit size on a map, with filters.`;
    fs.writeFileSync(path.join(ROOT, 'car-condos-near', h.key + '.html'), page({
      title, desc, canonical: url, depth: 1,
      body: `
${ld({ "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [{ "@type": "ListItem", "position": 1, "name": "Home", "item": "https://automotivecondos.com/" }, { "@type": "ListItem", "position": 2, "name": "Car condos near me", "item": "https://automotivecondos.com/car-condos-near/" }, { "@type": "ListItem", "position": 3, "name": `Near ${full}`, "item": url }] })}
${ld({ "@context": "https://schema.org", "@type": "ItemList", "name": `Car condo communities near ${full}`, "numberOfItems": in50.length, "itemListElement": in50.map((r, i) => ({ "@type": "ListItem", "position": i + 1, "url": `https://automotivecondos.com/communities/${r.s}`, "name": r.n })) })}
${ld({ "@context": "https://schema.org", "@type": "FAQPage", "mainEntity": faq.map(f => ({ "@type": "Question", "name": f[0], "acceptedAnswer": { "@type": "Answer", "text": f[1].replace(/<[^>]+>/g, '') } })) })}
<section class="best-hero hub-hero">
  <div class="wrap">
    <div class="breadcrumbs"><a href="/">Home</a> / <a href="./">Car condos near me</a> / ${esc(full)}</div>
    <div class="bh-kicker">Updated ${monthName}</div>
    <h1>Car Condos Near ${esc(name)}, ${h.st}</h1>
    <p class="bh-lede">${lede}</p>
    <div class="bh-stats">
      <div><strong>${in50.length}</strong><span>Within 50 miles</span></div>
      <div><strong>${in25.length}</strong><span>Within 25 miles</span></div>
      <div><strong>${medP ? fmt(medP) : selling.length}</strong><span>${medP ? 'Median entry price' : 'Selling now'}</span></div>
      <div><strong>${miShort(nearest._d)}</strong><span>Closest to downtown</span></div>
    </div>
  </div>
</section>
<section class="block fx-section">
  <div class="wrap">
    ${finderShell(`data-mode="hub" data-base="../" data-radius="50" data-center='${JSON.stringify([h.lat, h.lng, 'downtown ' + name]).replace(/'/g, '&#39;')}'`, in50.map(r => cardHtml(r, '../')).join('') + `<script type="application/json">${JSON.stringify(embed).replace(/</g, '\\u003c')}</script>`)}
  </div>
</section>
<section class="block hub-body" style="padding-top:8px">
  <div class="wrap hub-wrap">
    <h2>The car condo market around ${esc(name)}</h2>
    <p>${pMarket}</p>
    <h3>What car condos cost near ${esc(name)}</h3>
    <p>${pPrice}</p>
    <h3>Renting${pExtras.length ? ', tracks and RV space' : ''}</h3>
    <p>${pRent}${pExtras.length ? ` On the specialty side, ${list(pExtras)}.` : ''}</p>
    <h3>Car condos near ${esc(name)} by city</h3>
    <div class="table-scroll"><table class="data"><thead><tr><th>City</th><th>Communities</th><th>From downtown</th><th>Lowest published price</th></tr></thead><tbody>${cityTable}</tbody></table></div>
    ${pipeline.length ? `<h3>Under construction and planned</h3><p>These communities are still being built or are in planning, which is usually the best time to pick a unit and lock in pricing.</p><ul class="feat-list">${pipeList}</ul>` : ''}
    <h2 style="margin-top:38px">Frequently asked questions</h2>
    ${faq.map(f => `<h3 class="faq-q">${esc(f[0])}</h3><p>${esc(f[1])}</p>`).join('')}
    <h2 style="margin-top:38px">Keep exploring</h2>
    <div style="margin-top:10px">${related}</div>
    <p class="meta" style="margin-top:14px">Distances are straight-line miles from downtown ${esc(name)}. Data updated ${DATA.updated}; confirm pricing and availability with each community. Missing one? <a href="mailto:contact@automotivecondos.com">Tell us</a>.</p>
  </div>
</section>
<section class="cta-band">
  <div class="wrap">
    <h2>Selling or renting out a car condo near ${esc(name)}?</h2>
    <p>Buyers comparing ${esc(name)} communities land on this page. A featured listing puts your unit in front of them.</p>
    <a class="btn" href="../list-your-condo">List Your Condo</a>
  </div>
</section>
<script src="../assets/finder.js" defer></script>`
    }));
    urls.push(`car-condos-near/${h.key}.html`);
  }

  // ---------- hub index ----------
  const REGIONS = [
    ['Florida', ['FL']], ['Texas', ['TX']], ['Mountain West and Southwest', ['AZ', 'CO', 'NV', 'UT', 'ID', 'NM', 'MT', 'WY']],
    ['Midwest', ['MN', 'WI', 'MI', 'IL', 'IN', 'OH', 'IA', 'KS', 'MO', 'NE', 'ND', 'SD', 'OK']], ['Southeast', ['GA', 'NC', 'SC', 'TN', 'AL', 'KY', 'VA']],
    ['West Coast and Alaska', ['CA', 'WA', 'OR', 'AK']], ['Northeast', ['NY', 'MA', 'PA', 'NJ', 'CT', 'NH', 'ME', 'DC']]
  ];
  const hubCard = o => `<a class="hub-card" href="${o.key}"><span class="hc-n">${o.n50}</span><span class="hc-t"><strong>Car condos near ${esc(o.city)}, ${o.st}</strong><span>${o.n25} within 25 mi · closest ${miShort(o.near[0]._d)} from downtown</span></span><span class="hc-go" aria-hidden="true">→</span></a>`;
  const regionHtml = REGIONS.map(([label, sts]) => { const hs = hubs.filter(o => sts.includes(o.st)); return hs.length ? `<h2 class="hub-reg">${label}</h2><div class="hub-grid">${hs.map(hubCard).join('')}</div>` : ''; }).join('');
  fs.writeFileSync(path.join(ROOT, 'car-condos-near', 'index.html'), page({
    title: 'Car Condos Near Me: Garage Condos Near Every Major City',
    desc: `Find car condos and garage condos near you. ${hubs.length} metro areas with distance-sorted communities, prices and a map, plus a search that uses your location.`,
    canonical: 'https://automotivecondos.com/car-condos-near/', depth: 1,
    body: `
${ld({ "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [{ "@type": "ListItem", "position": 1, "name": "Home", "item": "https://automotivecondos.com/" }, { "@type": "ListItem", "position": 2, "name": "Car condos near me", "item": "https://automotivecondos.com/car-condos-near/" }] })}
${ld({ "@context": "https://schema.org", "@type": "ItemList", "name": "Car condos near major US cities", "numberOfItems": hubs.length, "itemListElement": hubs.map((o, i) => ({ "@type": "ListItem", "position": i + 1, "url": `https://automotivecondos.com/car-condos-near/${o.key}`, "name": `Car condos near ${o.city}, ${o.st}` })) })}
<section class="best-hero hub-hero">
  <div class="wrap">
    <div class="breadcrumbs"><a href="/">Home</a> / Car condos near me</div>
    <h1>Car Condos Near Me</h1>
    <p class="bh-lede">Every car condo and garage condo community we track, organized by the metro area it serves. Pick your city, or let us use your location to find the closest communities.</p>
    <div class="hub-near">
      <button type="button" class="btn hub-geo" id="hub-geo"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="8"/></svg>Find car condos near me</button>
      <span class="hub-or">or</span>
      <select class="field hub-sel" id="hub-pick" aria-label="Choose a metro area"><option value="">Choose a metro area</option>${hubs.slice().sort((a, b) => a.city.localeCompare(b.city)).map(o => `<option value="${o.key}">${esc(o.city)}, ${o.st} (${o.n50})</option>`).join('')}</select>
    </div>
    <p class="hub-geo-msg" id="hub-geo-msg" hidden></p>
    <div class="bh-stats">
      <div><strong>${hubs.length}</strong><span>Metro areas</span></div>
      <div><strong>${rows.length}</strong><span>Communities tracked</span></div>
      <div><strong>${fmt(NAT_MED)}</strong><span>National median entry price</span></div>
    </div>
  </div>
</section>
<section class="block">
  <div class="wrap">
    ${regionHtml}
    <div class="hub-wrap" style="margin-top:40px">
      <h2>How these pages work</h2>
      <p>Each metro page lists every community within 50 miles of downtown, sorted by straight-line distance, with a radar map, live filters for price, status, size and rentals, and a breakdown by city. The data comes from our national directory of ${rows.length} communities and is updated every week. Don't see your city? <a href="../map">Search the full map</a>, which can sort every community in the country by distance from your location, or browse <a href="../states">by state</a>.</p>
      <p>New to car condos? Start with <a href="../blog/what-is-a-car-condo">what a car condo is</a>, then the <a href="../blog/car-condo-cost-guide">cost guide</a> and the <a href="../price-index">Price Index</a>.</p>
    </div>
  </div>
</section>
<script>
(function(){
  var M = ${JSON.stringify(hubs.map(o => [o.key, o.lat, o.lng]))};
  var sel = document.getElementById('hub-pick'), btn = document.getElementById('hub-geo'), msg = document.getElementById('hub-geo-msg');
  sel.addEventListener('change', function(){ if (sel.value) location.href = sel.value; });
  btn.addEventListener('click', function(){
    if (!navigator.geolocation) { msg.textContent = 'Location is not available in this browser. Pick a metro area instead.'; msg.hidden = false; return; }
    msg.textContent = 'Finding your location…'; msg.hidden = false;
    navigator.geolocation.getCurrentPosition(function(p){
      var la = p.coords.latitude, lo = p.coords.longitude, r = Math.PI/180, best = null, bd = 1e9;
      M.forEach(function(m){ var h = Math.pow(Math.sin((m[1]-la)*r/2),2)+Math.cos(la*r)*Math.cos(m[1]*r)*Math.pow(Math.sin((m[2]-lo)*r/2),2), d = 7917.6*Math.asin(Math.sqrt(h)); if (d < bd) { bd = d; best = m; } });
      if (best && bd <= 60) location.href = best[0];
      else location.href = '../map?near=me';
    }, function(){ msg.textContent = 'We could not get your location. Pick a metro area instead.'; }, { timeout: 10000, maximumAge: 600000 });
  });
})();
</script>`
  }));
  urls.unshift('car-condos-near/');

  // ---------- map + search page ----------
  const topHubs = hubs.slice(0, 18).map(o => `<a class="pill" href="car-condos-near/${o.key}">Near ${esc(o.city)}, ${o.st} <span style="color:var(--muted);font-weight:500">(${o.n50})</span></a>`).join('');
  fs.writeFileSync(path.join(ROOT, 'map.html'), page({
    title: `Car Condo Map: Search & Filter ${rows.length} Communities`,
    desc: `Search every car condo and garage condo community in the US on one map. Filter by price, status, size, rentals, track access and RV space, or sort by distance from you.`,
    canonical: 'https://automotivecondos.com/map', depth: 0,
    body: `
<section class="map-hero">
  <div class="wrap">
    <h1>Find a <span class="blue">car condo</span></h1>
    <p>Every community we track, on one map. Filter by price, status, size and more, or sort by distance from you.</p>
  </div>
</section>
<section class="block fx-section" style="padding-top:18px">
  <div class="wrap">
    ${finderShell(`data-mode="map" data-base="" data-metros='${metroAttr.replace(/'/g, '&#39;')}'`, '')}
  </div>
</section>
<section class="block" style="padding-top:10px">
  <div class="wrap">
    <h2 style="font-size:22px">Car condos near major cities</h2>
    <div style="margin-top:12px">${topHubs}<a class="pill" href="car-condos-near/">All ${hubs.length} metro areas →</a></div>
    <p class="meta" style="margin-top:12px">Missing a community? <a href="mailto:contact@automotivecondos.com">Tell us</a> · Selling or renting out a unit? <a href="list-your-condo">Get a featured listing</a></p>
  </div>
</section>
<script src="assets/finder.js" defer></script>`
  }));

  console.log(`Finder: ${rows.length} communities (${rows.filter(r => r.sf).length} with unit sizes, ${rows.filter(r => r.rv).length} RV/boat), ${hubs.length} metro hub pages`);
  return { urls, hubs, hubsByState, hubByKey };
};
