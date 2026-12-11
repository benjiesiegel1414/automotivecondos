/* AutomotiveCondos.com finder: filters, sort, map dots and results for /map and /car-condos-near/* pages.
   Data: data/finder.json (built by scripts/generate.js). No dependencies. */
(function () {
  'use strict';
  var STATE_NAMES = {AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',DC:'Washington, D.C.',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming'};
  var STATUS = [
    ['Selling', 'Selling now', '#0054A6'],
    ['Under construction', 'Under construction', '#D97706'],
    ['Planned', 'Planned', '#A855F7'],
    ['Resale only', 'Resale only', '#0E7A4E'],
    ['Established', 'Established', '#64748B']
  ];
  var STATUS_COLOR = {}, STATUS_LABEL = {}, STATUS_RANK = {};
  STATUS.forEach(function (s, i) { STATUS_COLOR[s[0]] = s[2]; STATUS_LABEL[s[0]] = s[1]; STATUS_RANK[s[0]] = i; });
  STATUS_RANK['Planned'] = 4; STATUS_RANK['Resale only'] = 2; STATUS_RANK['Established'] = 3;

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''); }
  function money(v) { if (!v) return ''; return v >= 1e6 ? '$' + (v / 1e6).toFixed(v >= 1e7 ? 0 : 2).replace(/\.?0+$/, '') + 'M' : '$' + Math.round(v / 1e3) + 'K'; }
  function miles(a, b, c, d) {
    var r = Math.PI / 180, dl = (c - a) * r, dn = (d - b) * r;
    var h = Math.sin(dl / 2) * Math.sin(dl / 2) + Math.cos(a * r) * Math.cos(c * r) * Math.sin(dn / 2) * Math.sin(dn / 2);
    return 2 * 3958.8 * Math.asin(Math.sqrt(h));
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  /* ---------------- state ---------------- */
  var DEFAULTS = { q: '', st: '', near: '', r: 50, status: [], offer: '', pmin: 0, pmax: 0, unpriced: false, size: '', usz: 0, track: false, rv: false, specs: false, sort: 'rec' };

  function Finder(root) {
    this.root = root;
    this.mode = root.getAttribute('data-mode') || 'map';
    this.base = root.getAttribute('data-base') || '';
    this.metros = JSON.parse(root.getAttribute('data-metros') || '[]');
    this.center = null;
    var c = root.getAttribute('data-center');
    if (c) { c = JSON.parse(c); this.center = { lat: c[0], lng: c[1], name: c[2], fixed: true }; }
    this.f = JSON.parse(JSON.stringify(DEFAULTS));
    if (this.mode === 'hub') { this.f.r = +(root.getAttribute('data-radius') || 50); this.f.sort = 'near'; }
    this.shown = 24;
    this.$ = function (sel) { return root.querySelector(sel); };
  }

  Finder.prototype.load = function () {
    var self = this;
    var inline = this.root.querySelector('script[type="application/json"]');
    var p = inline ? Promise.resolve(JSON.parse(inline.textContent)) : fetch(this.base + 'data/finder.json').then(function (r) { return r.json(); });
    var maps = this.mode === 'map' ? fetch(this.base + 'assets/us-states-paths.svg.frag').then(function (r) { return r.text(); }) : Promise.resolve('');
    Promise.all([p, maps]).then(function (res) {
      self.all = res[0];
      self.frag = res[1];
      self.readUrl();
      self.build();
      self.update(true);
    });
  };

  /* ---------------- URL sync ---------------- */
  Finder.prototype.readUrl = function () {
    var u = new URLSearchParams(location.search), f = this.f;
    if (u.get('q')) f.q = u.get('q');
    if (u.get('st') && STATE_NAMES[u.get('st').toUpperCase()]) f.st = u.get('st').toUpperCase();
    if (u.get('near') && this.mode === 'map') f.near = u.get('near');
    if (u.get('r')) f.r = +u.get('r') || f.r;
    if (u.get('status')) f.status = u.get('status').split(',').filter(function (s) { return STATUS_LABEL[s]; });
    if (u.get('offer') === 'buy' || u.get('offer') === 'rent') f.offer = u.get('offer');
    if (u.get('pmin')) f.pmin = +u.get('pmin') || 0;
    if (u.get('pmax')) f.pmax = +u.get('pmax') || 0;
    if (u.get('unpriced') === '1') f.unpriced = true;
    if (u.get('size')) f.size = u.get('size');
    if (u.get('usz')) f.usz = +u.get('usz') || 0;
    ['track', 'rv', 'specs'].forEach(function (k) { if (u.get(k) === '1') f[k] = true; });
    if (u.get('sort')) f.sort = u.get('sort');
    if (f.near && f.near !== 'me') {
      var m = this.metros.filter(function (x) { return x[0] === f.near; })[0];
      if (m) this.center = { lat: m[3], lng: m[4], name: m[1] + ', ' + m[2], key: m[0], x: m[5], y: m[6] }; else f.near = '';
    }
    if (f.near === 'me') f.near = '';
  };
  Finder.prototype.writeUrl = function () {
    var f = this.f, d = DEFAULTS, u = new URLSearchParams();
    if (f.q) u.set('q', f.q);
    if (f.st) u.set('st', f.st);
    if (f.near && f.near !== 'me') u.set('near', f.near);
    if ((f.near || this.mode === 'hub') && f.r !== (this.mode === 'hub' ? +(this.root.getAttribute('data-radius') || 50) : 50)) u.set('r', f.r);
    if (f.status.length) u.set('status', f.status.join(','));
    if (f.offer) u.set('offer', f.offer);
    if (f.pmin) u.set('pmin', f.pmin);
    if (f.pmax) u.set('pmax', f.pmax);
    if (f.unpriced) u.set('unpriced', '1');
    if (f.size) u.set('size', f.size);
    if (f.usz) u.set('usz', f.usz);
    ['track', 'rv', 'specs'].forEach(function (k) { if (f[k]) u.set(k, '1'); });
    if (f.sort !== (this.mode === 'hub' ? 'near' : d.sort)) u.set('sort', f.sort);
    var s = u.toString();
    history.replaceState(null, '', location.pathname + (s ? '?' + s : '') + location.hash);
  };

  /* ---------------- filtering ---------------- */
  Finder.prototype.match = function (c, skip) {
    var f = this.f;
    if (f.q && skip !== 'q') {
      var hay = (c.n + ' ' + c.c + ' ' + c.st + ' ' + (STATE_NAMES[c.st] || '')).toLowerCase();
      var terms = f.q.toLowerCase().split(/[\s,]+/).filter(Boolean);
      for (var i = 0; i < terms.length; i++) if (hay.indexOf(terms[i]) < 0) return false;
    }
    if (f.st && skip !== 'st' && c.st !== f.st) return false;
    if (this.center && skip !== 'near' && c._d > f.r) return false;
    if (f.status.length && skip !== 'status' && f.status.indexOf(c.ss) < 0) return false;
    if (f.offer && skip !== 'offer') {
      if (f.offer === 'buy' && c.o === 'rent') return false;
      if (f.offer === 'rent' && c.o !== 'both' && c.o !== 'rent') return false;
    }
    if ((f.pmin || f.pmax) && skip !== 'price') {
      if (!c.p) { if (!f.unpriced) return false; }
      else { if (f.pmin && c.p < f.pmin) return false; if (f.pmax && c.p > f.pmax) return false; }
    }
    if (f.size && skip !== 'size') {
      if (!c.u) return false;
      var z = f.size.split('-').map(Number);
      if (c.u < z[0] || c.u > z[1]) return false;
    }
    if (f.usz && skip !== 'usz') { if (!c.sf || c.sf[1] < f.usz) return false; }
    if (f.track && skip !== 'track' && !c.t) return false;
    if (f.rv && skip !== 'rv' && !c.rv) return false;
    if (f.specs && skip !== 'specs' && !c.d) return false;
    return true;
  };
  Finder.prototype.computeDistances = function () {
    var ctr = this.center;
    this.all.forEach(function (c) { c._d = ctr ? miles(ctr.lat, ctr.lng, c.la, c.lo) : null; });
  };
  Finder.prototype.sortList = function (list) {
    var s = this.f.sort, self = this;
    if (s === 'near' && !this.center) s = 'rec';
    var cmp = {
      rec: function (a, b) { return self.score(a) - self.score(b) || (a._d != null ? a._d - b._d : 0) || a.n.localeCompare(b.n); },
      near: function (a, b) { return a._d - b._d; },
      plo: function (a, b) { return (a.p || 1e12) - (b.p || 1e12) || a.n.localeCompare(b.n); },
      phi: function (a, b) { return (b.p || -1) - (a.p || -1) || a.n.localeCompare(b.n); },
      big: function (a, b) { return (b.u || 0) - (a.u || 0) || a.n.localeCompare(b.n); },
      az: function (a, b) { return a.n.localeCompare(b.n); }
    }[s] || function () { return 0; };
    return list.sort(cmp);
  };
  Finder.prototype.score = function (c) {
    return STATUS_RANK[c.ss] * 10 - (c.d ? 4 : 0) - (c.p ? 3 : 0) - (c.f ? 50 : 0);
  };

  /* ---------------- build UI ---------------- */
  Finder.prototype.build = function () {
    var self = this, f = this.f, root = this.root;
    this.computeDistances();
    var pool = this.all;
    var cnt = function (fn) { return pool.filter(fn).length; };

    var priceOpts = [0, 50000, 100000, 150000, 200000, 250000, 300000, 400000, 500000, 750000, 1000000, 2000000];
    var po = function (sel, label) { return priceOpts.map(function (v) { return '<option value="' + v + '"' + (v === sel ? ' selected' : '') + '>' + (v ? money(v) : label) + '</option>'; }).join(''); };
    var metroOpts = '<option value="">Anywhere</option><option value="me">My current location</option>' +
      this.metros.map(function (m) { return '<option value="' + m[0] + '"' + (f.near === m[0] ? ' selected' : '') + '>' + esc(m[1]) + ', ' + m[2] + '</option>'; }).join('');
    var stateOpts = '<option value="">All states</option>' + Object.keys(STATE_NAMES).filter(function (s) { return pool.some(function (c) { return c.st === s; }); })
      .sort(function (a, b) { return STATE_NAMES[a].localeCompare(STATE_NAMES[b]); })
      .map(function (s) { return '<option value="' + s + '"' + (f.st === s ? ' selected' : '') + '>' + STATE_NAMES[s] + '</option>'; }).join('');
    var radii = this.mode === 'hub' ? [10, 25, 50, 75] : [10, 25, 50, 100, 200];
    var rOpts = radii.map(function (r) { return '<option value="' + r + '"' + (f.r === r ? ' selected' : '') + '>Within ' + r + ' miles</option>'; }).join('');
    var sfN = cnt(function (c) { return c.sf; });

    var where = this.mode === 'hub'
      ? '<div class="fx-grp"><label class="fx-lbl" for="fx-r">Distance from ' + esc(this.center.name) + '</label><select id="fx-r" class="fx-sel">' + rOpts + '</select></div>'
      : '<div class="fx-grp"><label class="fx-lbl" for="fx-near">Near</label><select id="fx-near" class="fx-sel">' + metroOpts + '</select>' +
        '<select id="fx-r" class="fx-sel" style="margin-top:8px' + (this.center ? '' : ';display:none') + '">' + rOpts + '</select>' +
        '<p class="fx-hint" id="fx-geo-msg" hidden></p></div>' +
        '<div class="fx-grp"><label class="fx-lbl" for="fx-st">State</label><select id="fx-st" class="fx-sel">' + stateOpts + '</select></div>';

    var aside =
      '<div class="fx-panel-head"><strong>Filters</strong><button type="button" class="fx-x" data-act="close" aria-label="Close filters">&times;</button></div>' +
      '<div class="fx-grp"><label class="fx-lbl" for="fx-q">Search</label><div class="fx-search"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6B7280" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20 L16 16"/></svg><input id="fx-q" type="search" placeholder="Community, city or state" value="' + esc(f.q) + '" autocomplete="off"></div></div>' +
      where +
      '<div class="fx-grp"><span class="fx-lbl">Buy or rent</span><div class="fx-seg" id="fx-offer">' +
        [['', 'Any'], ['buy', 'For sale'], ['rent', 'For rent']].map(function (o) { return '<button type="button" data-v="' + o[0] + '"' + (f.offer === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="fx-grp"><span class="fx-lbl">Starting price</span><div class="fx-row2"><select id="fx-pmin" class="fx-sel" aria-label="Minimum price">' + po(f.pmin, 'No min') + '</select><span class="fx-dash">to</span><select id="fx-pmax" class="fx-sel" aria-label="Maximum price">' + po(f.pmax, 'No max') + '</select></div>' +
        '<label class="fx-chk fx-sub" id="fx-unp-wrap"' + (f.pmin || f.pmax ? '' : ' hidden') + '><input type="checkbox" id="fx-unpriced"' + (f.unpriced ? ' checked' : '') + '> Include "price on request"</label></div>' +
      '<div class="fx-grp"><span class="fx-lbl">Status</span><div id="fx-status">' +
        STATUS.map(function (s) { return '<label class="fx-chk"><input type="checkbox" value="' + s[0] + '"' + (f.status.indexOf(s[0]) >= 0 ? ' checked' : '') + '><i class="fx-dot" style="background:' + s[2] + '"></i>' + s[1] + '<span class="fx-n" data-n="status:' + s[0] + '"></span></label>'; }).join('') + '</div></div>' +
      '<div class="fx-grp"><span class="fx-lbl">Community size</span><div class="fx-seg fx-seg-wrap" id="fx-size">' +
        [['', 'Any'], ['0-39', 'Under 40 units'], ['40-100', '40 to 100'], ['101-100000', '100+']].map(function (o) { return '<button type="button" data-v="' + o[0] + '"' + (f.size === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="fx-grp"><label class="fx-lbl" for="fx-usz">Unit size</label><select id="fx-usz" class="fx-sel">' +
        [[0, 'Any unit size'], [800, '800+ sq ft'], [1000, '1,000+ sq ft'], [1500, '1,500+ sq ft'], [2000, '2,000+ sq ft'], [3000, '3,000+ sq ft']].map(function (o) { return '<option value="' + o[0] + '"' + (f.usz === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
        '</select><p class="fx-hint">Uses published unit sizes (' + sfN + ' communities so far).</p></div>' +
      '<div class="fx-grp"><span class="fx-lbl">Features</span>' +
        '<label class="fx-chk"><input type="checkbox" id="fx-track"' + (f.track ? ' checked' : '') + '> Track access<span class="fx-n" data-n="track"></span></label>' +
        '<label class="fx-chk"><input type="checkbox" id="fx-rv"' + (f.rv ? ' checked' : '') + '> RV &amp; boat units<span class="fx-n" data-n="rv"></span></label>' +
        '<label class="fx-chk"><input type="checkbox" id="fx-specs"' + (f.specs ? ' checked' : '') + '> Full specs researched<span class="fx-n" data-n="specs"></span></label></div>' +
      '<div class="fx-panel-foot"><button type="button" class="fx-reset" data-act="reset">Reset all</button><button type="button" class="fx-apply" data-act="close">Show <span id="fx-apply-n"></span> results</button></div>';

    var sortOpts = [['rec', 'Recommended'], ['near', 'Nearest first'], ['plo', 'Price: low to high'], ['phi', 'Price: high to low'], ['big', 'Largest communities'], ['az', 'Name: A to Z']];
    var main =
      '<div class="fx-top"><div class="fx-count" id="fx-count" aria-live="polite"></div>' +
      '<div class="fx-top-r"><button type="button" class="fx-open" data-act="open"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>Filters<span id="fx-open-n"></span></button>' +
      '<label class="fx-sort"><span>Sort</span><select id="fx-sort">' + sortOpts.map(function (o) { return '<option value="' + o[0] + '"' + (f.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label></div></div>' +
      '<div class="fx-chips" id="fx-chips"></div>' +
      '<div class="fx-map" id="fx-map"></div>' +
      '<div class="fx-legend">' + STATUS.map(function (s) { return '<span><i style="background:' + s[2] + '"></i>' + s[1] + '</span>'; }).join('') + '</div>' +
      '<div class="fx-list" id="fx-list"></div>' +
      '<div class="fx-more-wrap"><button type="button" class="fx-more" id="fx-more" hidden></button></div>';

    var aEl = root.querySelector('.fx-aside'), mEl = root.querySelector('.fx-main');
    var staticList = mEl.querySelector('.fx-list');
    aEl.innerHTML = aside;
    mEl.innerHTML = main;
    if (staticList) staticList.remove();
    this.buildMap();

    /* events */
    var on = function (id, ev, fn) { var el = root.querySelector(id); if (el) el.addEventListener(ev, fn); };
    var qT;
    on('#fx-q', 'input', function (e) { clearTimeout(qT); qT = setTimeout(function () { f.q = e.target.value.trim(); self.update(); }, 120); });
    on('#fx-st', 'change', function (e) { f.st = e.target.value; if (f.st && self.center && !self.center.fixed) { f.near = ''; self.center = null; root.querySelector('#fx-near').value = ''; root.querySelector('#fx-r').style.display = 'none'; self.computeDistances(); } self.update(false, true); });
    on('#fx-near', 'change', function (e) { self.setNear(e.target.value); });
    on('#fx-r', 'change', function (e) { f.r = +e.target.value; self.update(false, true); });
    on('#fx-pmin', 'change', function (e) { f.pmin = +e.target.value; if (f.pmax && f.pmin > f.pmax) { f.pmax = 0; root.querySelector('#fx-pmax').value = '0'; } self.update(); });
    on('#fx-pmax', 'change', function (e) { f.pmax = +e.target.value; if (f.pmin && f.pmax && f.pmax < f.pmin) { f.pmin = 0; root.querySelector('#fx-pmin').value = '0'; } self.update(); });
    on('#fx-unpriced', 'change', function (e) { f.unpriced = e.target.checked; self.update(); });
    on('#fx-usz', 'change', function (e) { f.usz = +e.target.value; self.update(); });
    on('#fx-sort', 'change', function (e) { f.sort = e.target.value; self.update(); });
    ['track', 'rv', 'specs'].forEach(function (k) { on('#fx-' + k, 'change', function (e) { f[k] = e.target.checked; self.update(); }); });
    on('#fx-status', 'change', function () { f.status = [].slice.call(root.querySelectorAll('#fx-status input:checked')).map(function (i) { return i.value; }); self.update(); });
    var seg = function (id, key) { on(id, 'click', function (e) { var b = e.target.closest('button'); if (!b) return; f[key] = b.getAttribute('data-v'); root.querySelectorAll(id + ' button').forEach(function (x) { x.classList.toggle('on', x === b); }); self.update(); }); };
    seg('#fx-offer', 'offer'); seg('#fx-size', 'size');
    root.addEventListener('click', function (e) {
      var a = e.target.closest('[data-act]'); if (!a) return;
      var act = a.getAttribute('data-act');
      if (act === 'open') { root.classList.add('fx-panel-open'); document.body.classList.add('fx-lock'); }
      if (act === 'close') { root.classList.remove('fx-panel-open'); document.body.classList.remove('fx-lock'); }
      if (act === 'reset') self.reset();
      if (act === 'chip') self.clearKey(a.getAttribute('data-k'), a.getAttribute('data-v'));
      if (act === 'more') { self.shown += 24; self.renderList(); }
      if (act === 'zoomout') { self.forceFull = true; self.zoomTo(null); }
    });
    on('#fx-more', 'click', function () { self.shown += 24; self.renderList(); });
  };

  Finder.prototype.setNear = function (v) {
    var self = this, f = this.f, root = this.root, msg = root.querySelector('#fx-geo-msg');
    if (msg) msg.hidden = true;
    if (!v) { f.near = ''; this.center = null; root.querySelector('#fx-r').style.display = 'none'; if (f.sort === 'near') f.sort = 'rec'; this.computeDistances(); this.update(false, true); return; }
    root.querySelector('#fx-r').style.display = '';
    if (v === 'me') {
      if (!navigator.geolocation) { msg.textContent = 'Location is not available in this browser.'; msg.hidden = false; return; }
      msg.textContent = 'Finding your location…'; msg.hidden = false;
      navigator.geolocation.getCurrentPosition(function (pos) {
        msg.hidden = true;
        self.center = { lat: pos.coords.latitude, lng: pos.coords.longitude, name: 'your location' };
        var nn = null, nd = 1e9; self.all.forEach(function (c) { if (c.x == null) return; var d = miles(self.center.lat, self.center.lng, c.la, c.lo); if (d < nd) { nd = d; nn = c; } });
        if (nn && nd < 300) { var k = 0.3284, cl = Math.cos(self.center.lat * Math.PI / 180); self.center.x = nn.x + (self.center.lng - nn.lo) * 69.17 * cl * k; self.center.y = nn.y - (self.center.lat - nn.la) * 69 * k; }
        f.near = 'me'; f.st = ''; root.querySelector('#fx-st').value = ''; f.sort = 'near'; root.querySelector('#fx-sort').value = 'near';
        self.computeDistances(); self.update(false, true);
      }, function () { msg.textContent = 'We could not get your location. Pick a city instead.'; msg.hidden = false; root.querySelector('#fx-near').value = ''; }, { timeout: 10000, maximumAge: 600000 });
      return;
    }
    var m = this.metros.filter(function (x) { return x[0] === v; })[0];
    if (!m) return;
    this.center = { lat: m[3], lng: m[4], name: m[1] + ', ' + m[2], key: m[0], x: m[5], y: m[6] };
    f.near = v; f.st = ''; root.querySelector('#fx-st').value = ''; f.sort = 'near'; root.querySelector('#fx-sort').value = 'near';
    this.computeDistances(); this.update(false, true);
  };

  Finder.prototype.reset = function () {
    var keepCenter = this.mode === 'hub';
    var r = keepCenter ? +(this.root.getAttribute('data-radius') || 50) : 50;
    this.f = JSON.parse(JSON.stringify(DEFAULTS)); this.f.r = r;
    if (keepCenter) this.f.sort = 'near'; else this.center = null;
    this.computeDistances();
    this.build(); this.update(false, true);
  };
  Finder.prototype.clearKey = function (k, v) {
    var f = this.f, root = this.root;
    if (k === 'status') { f.status = f.status.filter(function (s) { return s !== v; }); var cb = root.querySelector('#fx-status input[value="' + v + '"]'); if (cb) cb.checked = false; }
    else if (k === 'price') { f.pmin = 0; f.pmax = 0; f.unpriced = false; root.querySelector('#fx-pmin').value = '0'; root.querySelector('#fx-pmax').value = '0'; root.querySelector('#fx-unpriced').checked = false; }
    else if (k === 'near') { root.querySelector('#fx-near').value = ''; this.setNear(''); return; }
    else if (k === 'offer' || k === 'size') { f[k] = ''; root.querySelectorAll('#fx-' + k + ' button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === ''); }); }
    else if (k === 'q') { f.q = ''; root.querySelector('#fx-q').value = ''; }
    else if (k === 'st') { f.st = ''; root.querySelector('#fx-st').value = ''; }
    else if (k === 'usz') { f.usz = 0; root.querySelector('#fx-usz').value = '0'; }
    else { f[k] = false; var el = root.querySelector('#fx-' + k); if (el) el.checked = false; }
    this.update(false, k === 'st' || k === 'near');
  };

  /* ---------------- map ---------------- */
  Finder.prototype.buildMap = function () {
    var el = this.root.querySelector('#fx-map'), self = this;
    if (this.mode === 'map') {
      el.innerHTML = '<svg class="fx-svg" viewBox="0 0 975 610" role="img" aria-label="Map of car condo communities in the United States"><g class="fx-states">' + this.frag + '</g><g class="fx-ring"></g><g class="fx-dots"></g></svg>' +
        '<button type="button" class="fx-zoomout" data-act="zoomout" hidden>Show all of the US</button><div class="fx-tip" hidden></div>';
      this.svg = el.querySelector('svg');
      this.vb = [0, 0, 975, 610];
      this.svg.querySelectorAll('path[data-state]').forEach(function (p) {
        var st = p.getAttribute('data-state');
        p.addEventListener('mousemove', function (e) {
          if (e.target !== p) return;
          var n = (self.stateCounts || {})[st] || 0;
          self.tip('<strong>' + STATE_NAMES[st] + '</strong><span>' + (n ? plural(n, 'match', 'matches') + ' · click to zoom in' : 'No matches with these filters') + '</span>', e);
        });
        p.addEventListener('mouseleave', function () { self.tip(null); });
        p.addEventListener('click', function () {
          var n = (self.stateCounts || {})[st] || 0; if (!n) return;
          self.f.st = st; var s = self.root.querySelector('#fx-st'); if (s) s.value = st;
          if (self.center && !self.center.fixed) { self.f.near = ''; self.center = null; self.root.querySelector('#fx-near').value = ''; self.root.querySelector('#fx-r').style.display = 'none'; self.computeDistances(); }
          self.update(false, true);
        });
      });
    } else {
      el.innerHTML = '<svg class="fx-svg fx-radar" viewBox="-300 -300 600 600" role="img" aria-label="Car condo communities by distance from ' + esc(this.center.name) + '"><g class="fx-rings"></g><g class="fx-ctr"><circle r="5" fill="#111"/><circle r="10" fill="none" stroke="#111" stroke-width="1.5" opacity=".35"/></g><g class="fx-dots"></g></svg><div class="fx-tip" hidden></div>';
      this.svg = el.querySelector('svg');
    }
    this.svg.querySelector('.fx-dots').addEventListener('mouseleave', function () { self.tip(null); });
  };
  Finder.prototype.tip = function (html, e) {
    var t = this.root.querySelector('.fx-tip');
    if (!html) { t.hidden = true; return; }
    t.innerHTML = html; t.hidden = false;
    var box = this.root.querySelector('#fx-map').getBoundingClientRect();
    var x = e.clientX - box.left, y = e.clientY - box.top;
    var w = t.offsetWidth, h = t.offsetHeight;
    t.style.left = Math.min(Math.max(6, x + 14), box.width - w - 6) + 'px';
    t.style.top = (y - h - 12 < 4 ? y + 18 : y - h - 12) + 'px';
  };
  Finder.prototype.dotTip = function (c, e) {
    var sub = esc(c.c) + ', ' + c.st + (c._d != null ? ' · ' + (c._d < 1 ? '<1' : Math.round(c._d)) + ' mi' : '');
    this.tip('<strong>' + esc(c.n) + '</strong><span>' + sub + '</span><span><i class="fx-dot" style="background:' + STATUS_COLOR[c.ss] + '"></i>' + STATUS_LABEL[c.ss] + (c.p ? ' · from ' + money(c.p) : '') + '</span><em>Click to view</em>', e);
  };
  Finder.prototype.renderMap = function (list, rezoom) {
    var self = this, svg = this.svg, g = svg.querySelector('.fx-dots');
    var NS = 'http://www.w3.org/2000/svg';
    if (this.mode === 'map') {
      var counts = {};
      list.forEach(function (c) { counts[c.st] = (counts[c.st] || 0) + 1; });
      this.stateCounts = counts;
      svg.querySelectorAll('path[data-state]').forEach(function (p) {
        var st = p.getAttribute('data-state'), n = counts[st] || 0;
        p.style.fill = !n ? '#EEF1F5' : n <= 2 ? '#DCE8F5' : n <= 8 ? '#C7DBF0' : n <= 25 ? '#AECBEA' : '#93BAE3';
        p.classList.toggle('fx-on', self.f.st === st);
        p.style.cursor = n ? 'pointer' : 'default';
      });
      if (rezoom) { this.forceFull = false; }
      var target = null;
      if (!this.forceFull && (this.f.st || this.center) && list.length) {
        var xs = list.filter(function (c) { return c.x != null; });
        if (this.f.st && !this.center) {
          var path = svg.querySelector('path[data-state="' + this.f.st + '"]');
          if (path) { var b = path.getBBox(); target = [b.x, b.y, b.width, b.height]; }
        } else if (this.center && this.center.x != null) {
          var rr = this.f.r * 0.3284;
          target = [this.center.x - rr, this.center.y - rr, rr * 2, rr * 2];
        } else if (xs.length) {
          var x0 = Math.min.apply(null, xs.map(function (c) { return c.x; })), x1 = Math.max.apply(null, xs.map(function (c) { return c.x; }));
          var y0 = Math.min.apply(null, xs.map(function (c) { return c.y; })), y1 = Math.max.apply(null, xs.map(function (c) { return c.y; }));
          target = [x0, y0, x1 - x0, y1 - y0];
        }
      }
      var ringG = svg.querySelector('.fx-ring');
      if (this.center && this.center.x != null) {
        var rpx = this.f.r * 0.3284;
        ringG.innerHTML = '<circle cx="' + this.center.x + '" cy="' + this.center.y + '" r="' + rpx + '" fill="rgba(0,84,166,.06)" stroke="#0054A6" stroke-dasharray="2 2" vector-effect="non-scaling-stroke"/><circle cx="' + this.center.x + '" cy="' + this.center.y + '" r="' + (rpx * 0.025 + 0.3) + '" fill="#111"/>';
      } else ringG.innerHTML = '';
      if (rezoom || target === null) this.zoomTo(target);
    } else {
      var R = this.f.r, k = 280 / R, rings = svg.querySelector('.fx-rings');
      var marks = [5, 10, 25, 50, 75].filter(function (m) { return m <= R; });
      if (marks[marks.length - 1] !== R) marks.push(R);
      rings.innerHTML = marks.map(function (m, i) {
        var rr = m * k;
        return '<circle r="' + rr + '" fill="' + (i === marks.length - 1 ? '#F4F7FB' : 'none') + '" stroke="#C9D6E6" stroke-width="1" ' + (i === marks.length - 1 ? '' : 'stroke-dasharray="3 4"') + '/>' +
          '<text x="' + (rr * 0.7071 + 4) + '" y="' + (-rr * 0.7071 - 4) + '" class="fx-ring-t">' + m + ' mi</text>';
      }).join('') + '<line x1="-290" y1="0" x2="290" y2="0" stroke="#E3EAF3"/><line x1="0" y1="-290" x2="0" y2="290" stroke="#E3EAF3"/><text x="0" y="-286" class="fx-ring-t" text-anchor="middle">N</text>';
      var ctr = this.center, cosl = Math.cos(ctr.lat * Math.PI / 180);
      list.forEach(function (c) { c._rx = (c.lo - ctr.lng) * 69.172 * cosl * k; c._ry = -(c.la - ctr.lat) * 69.0 * k; });
    }
    this.drawDots(list);
  };
  Finder.prototype.drawDots = function (list) {
    var self = this, svg = this.svg, g = svg.querySelector('.fx-dots'), NS = 'http://www.w3.org/2000/svg';
    var scale = this.mode === 'map' ? this.zoomScale || 1 : 1;
    var frag = document.createDocumentFragment();
    list.forEach(function (c) { c._px = c._py = null; });
    var ordered = list.slice().sort(function (a, b) { return STATUS_RANK[b.ss] - STATUS_RANK[a.ss]; });
    // fan out dots that sit on (nearly) the same spot so each one stays visible and clickable
    var rad = this.mode === 'map' ? 3.6 / Math.sqrt(Math.max(scale, 1)) : 7;
    var cell = this.mode === 'map' ? 0.9 : 4, groups = {};
    ordered.forEach(function (c) {
      var x = self.mode === 'map' ? c.x : c._rx, y = self.mode === 'map' ? c.y : c._ry;
      if (x == null) return;
      var k = Math.round(x / cell) + ':' + Math.round(y / cell);
      (groups[k] = groups[k] || []).push(c);
      c._px = x; c._py = y;
    });
    Object.keys(groups).forEach(function (k) {
      var g = groups[k]; if (g.length < 2) return;
      g.forEach(function (c, i) {
        var ring = Math.floor(i / 8), inRing = Math.min(8, g.length - ring * 8), a = (i % 8) / inRing * Math.PI * 2 + ring * 0.4;
        var d = (self.mode === 'map' ? 0.9 : 1) * rad * (1.25 + ring * 1.1) * (self.mode === 'map' ? 1 : 1.25);
        c._px += Math.cos(a) * d; c._py += Math.sin(a) * d;
      });
    });
    ordered.forEach(function (c) {
      if (c._px == null) return;
      var x = c._px, y = c._py;
      var a = document.createElementNS(NS, 'a');
      a.setAttribute('href', self.base + 'communities/' + c.s);
      a.setAttribute('aria-label', c.n + ', ' + c.c + ', ' + c.st);
      var dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('cx', x); dot.setAttribute('cy', y);
      dot.setAttribute('r', self.mode === 'map' ? 3.6 / Math.sqrt(scale) : 7);
      dot.setAttribute('fill', STATUS_COLOR[c.ss]);
      dot.setAttribute('stroke', '#fff'); dot.setAttribute('stroke-width', self.mode === 'map' ? 1.1 / Math.sqrt(scale) : 1.6);
      dot.setAttribute('class', 'fx-pt');
      a.appendChild(dot);
      a.addEventListener('mousemove', function (e) { self.dotTip(c, e); });
      a.addEventListener('focus', function () { var b = dot.getBoundingClientRect(); self.dotTip(c, { clientX: b.left + b.width / 2, clientY: b.top }); });
      a.addEventListener('blur', function () { self.tip(null); });
      frag.appendChild(a);
    });
    g.innerHTML = ''; g.appendChild(frag);
  };
  Finder.prototype.zoomTo = function (box) {
    var svg = this.svg, self = this, to;
    if (!box) to = [0, 0, 975, 610];
    else {
      var pad = Math.max(box[2], box[3]) * 0.12 + 6, w = Math.max(box[2], 24) + pad * 2, h = Math.max(box[3], 16) + pad * 2;
      var cx = box[0] + box[2] / 2, cy = box[1] + box[3] / 2, ar = 975 / 610;
      if (w / h > ar) h = w / ar; else w = h * ar;
      w = Math.min(w, 975); h = Math.min(h, 610);
      to = [cx - w / 2, cy - h / 2, w, h];
    }
    var zb = this.root.querySelector('.fx-zoomout'); if (zb) zb.hidden = !box;
    var from = this.vb.slice(), t0 = null, dur = 450;
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var step = function (ts) {
      if (!t0) t0 = ts;
      var k = reduce ? 1 : Math.min(1, (ts - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      var v = from.map(function (a, i) { return a + (to[i] - a) * e; });
      svg.setAttribute('viewBox', v.join(' '));
      self.vb = v;
      var s = 975 / v[2]; self.zoomScale = s;
      svg.querySelectorAll('.fx-pt').forEach(function (d) { d.setAttribute('r', 3.6 / Math.sqrt(s)); d.setAttribute('stroke-width', 1.1 / Math.sqrt(s)); });
      svg.querySelectorAll('path[data-state]').forEach(function (p) { p.style.strokeWidth = (p.classList.contains('fx-on') ? 2 : 0.8) / s; });
      if (k < 1) requestAnimationFrame(step); else if (self.list) self.drawDots(self.list);
    };
    requestAnimationFrame(step);
  };

  /* ---------------- results ---------------- */
  Finder.prototype.card = function (c) {
    var offer = c.o === 'both' ? '<span class="chip rent">Buy or rent</span>' : c.o === 'rent' ? '<span class="chip rent">For rent</span>' : '';
    var meta = [c.u ? c.u + ' units' : '', c.sf ? (c.sf[0] === c.sf[1] ? c.sf[0].toLocaleString('en-US') : c.sf[0].toLocaleString('en-US') + ' to ' + c.sf[1].toLocaleString('en-US')) + ' sq ft' : ''].filter(Boolean).join(' · ');
    var badges = [c.t ? '<span class="fx-badge">Track access</span>' : '', c.rv ? '<span class="fx-badge">RV &amp; boat</span>' : '', c.d ? '<span class="fx-badge fx-b-spec">Full specs</span>' : ''].join('');
    var dist = c._d != null ? '<span class="fx-dist">' + (c._d < 1 ? '<1' : Math.round(c._d)) + ' mi</span>' : '';
    return '<a class="fx-card" href="' + this.base + 'communities/' + c.s + '">' +
      '<div class="fx-c-top"><span class="fx-st"><i class="fx-dot" style="background:' + STATUS_COLOR[c.ss] + '"></i>' + STATUS_LABEL[c.ss] + '</span>' + offer + dist + '</div>' +
      '<h3>' + esc(c.n) + '</h3>' +
      '<div class="fx-c-loc">' + esc(c.c) + ', ' + c.st + '</div>' +
      '<div class="fx-c-price">' + (c.p ? 'From ' + money(c.p) : esc(c.pn && /\$|\d/.test(c.pn) ? c.pn : 'Price on request')) + '</div>' +
      (meta ? '<div class="fx-c-meta">' + meta + '</div>' : '') +
      (badges ? '<div class="fx-c-badges">' + badges + '</div>' : '') +
      '<span class="fx-c-go">View community<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span></a>';
  };
  Finder.prototype.renderList = function () {
    var list = this.list, el = this.root.querySelector('#fx-list'), more = this.root.querySelector('#fx-more');
    if (!list.length) {
      el.innerHTML = '<div class="fx-empty"><strong>No communities match all of these filters.</strong><p>Try widening the distance or price range, or remove a filter.</p><button type="button" class="btn" data-act="reset">Reset filters</button></div>';
      more.hidden = true; return;
    }
    el.innerHTML = list.slice(0, this.shown).map(this.card, this).join('');
    var left = list.length - this.shown;
    more.hidden = left <= 0;
    more.textContent = 'Show ' + Math.min(24, left) + ' more (' + left + ' left)';
  };
  Finder.prototype.renderChips = function () {
    var f = this.f, chips = [];
    var chip = function (k, label, v) { chips.push('<button type="button" class="fx-chip" data-act="chip" data-k="' + k + '"' + (v ? ' data-v="' + esc(v) + '"' : '') + '>' + label + '<span aria-hidden="true">&times;</span><span class="sr">Remove filter</span></button>'); };
    if (f.q) chip('q', '“' + esc(f.q) + '”');
    if (this.mode === 'map' && this.center) chip('near', 'Within ' + f.r + ' mi of ' + esc(this.center.name));
    if (f.st) chip('st', STATE_NAMES[f.st]);
    f.status.forEach(function (s) { chip('status', STATUS_LABEL[s], s); });
    if (f.offer) chip('offer', f.offer === 'buy' ? 'For sale' : 'For rent');
    if (f.pmin || f.pmax) chip('price', (f.pmin ? money(f.pmin) : '$0') + ' to ' + (f.pmax ? money(f.pmax) : 'any'));
    if (f.size) chip('size', { '0-39': 'Under 40 units', '40-100': '40 to 100 units', '101-100000': '100+ units' }[f.size]);
    if (f.usz) chip('usz', f.usz.toLocaleString('en-US') + '+ sq ft units');
    if (f.track) chip('track', 'Track access');
    if (f.rv) chip('rv', 'RV &amp; boat');
    if (f.specs) chip('specs', 'Full specs');
    var n = chips.length;
    if (chips.length > 1) chips.push('<button type="button" class="fx-clear" data-act="reset">Clear all</button>');
    this.root.querySelector('#fx-chips').innerHTML = chips.join('');
    var on = this.root.querySelector('#fx-open-n'); on.textContent = n ? ' (' + n + ')' : '';
  };
  Finder.prototype.renderCounts = function () {
    var self = this, all = this.all;
    var setN = function (key, n) { var el = self.root.querySelector('[data-n="' + key + '"]'); if (el) el.textContent = n; };
    STATUS.forEach(function (s) { setN('status:' + s[0], all.filter(function (c) { return c.ss === s[0] && self.match(c, 'status'); }).length); });
    ['track', 'rv', 'specs'].forEach(function (k) { var key = { track: 't', rv: 'rv', specs: 'd' }[k]; setN(k, all.filter(function (c) { return c[key] && self.match(c, k); }).length); });
    var unp = this.root.querySelector('#fx-unp-wrap'); if (unp) unp.hidden = !(this.f.pmin || this.f.pmax);
  };
  Finder.prototype.update = function (first, rezoom) {
    var self = this;
    var list = this.all.filter(function (c) { return self.match(c); });
    this.list = this.sortList(list);
    if (!first) this.shown = 24;
    var f = this.f, total = this.mode === 'hub' ? this.all.filter(function (c) { return c._d <= f.r; }).length : this.all.length;
    var where = this.center ? ' within ' + f.r + ' miles of ' + esc(this.center.name) : f.st ? ' in ' + STATE_NAMES[f.st] : '';
    this.root.querySelector('#fx-count').innerHTML = '<strong>' + list.length.toLocaleString('en-US') + '</strong> ' + (list.length === 1 ? 'community' : 'communities') + where + (list.length !== total && this.mode === 'map' ? ' <span>of ' + total + '</span>' : '');
    this.root.querySelector('#fx-apply-n').textContent = list.length;
    this.renderChips();
    this.renderCounts();
    this.renderMap(list, rezoom || first);
    this.renderList();
    if (!first) this.writeUrl();
    var sortSel = this.root.querySelector('#fx-sort');
    var nearOpt = sortSel.querySelector('option[value="near"]'); if (nearOpt) nearOpt.disabled = !this.center;
    if (!this.center && f.sort === 'near') { f.sort = 'rec'; sortSel.value = 'rec'; }
  };

  document.querySelectorAll('[data-finder]').forEach(function (el) { new Finder(el).load(); });
})();
