/* fx.js - loads the FX volatility tables from the data542 lake and draws the surface.
   parseTable() and rowsFor() are plain functions so they can be tested outside a browser. */
(function (root) {
  'use strict';

  var BASE = 'https://d3cvgm8x8vl6fr.cloudfront.net/fx/';
  var FILES = { D: 'fx_vol_daily.csv', M: 'fx_vol_monthly.csv', Y: 'fx_vol_yearly.csv' };
  var WIN_INDEX = { 5: 0, 21: 1, 63: 2, 126: 3, 252: 4 };

  /* ---------- parsing ---------- */

  /* text: CSV with columns date,currency,window,vol,vol_log,vol_norm,...
     currencies: the manifest's currency list. Returns one dense grid per window length. */
  function parseTable(text, currencies) {
    var cidx = {};
    currencies.forEach(function (c, i) { cidx[c] = i; });

    var len = text.length;
    var cap = Math.floor(len / 30) + 16, n = 0;
    var di = new Int32Array(cap), ci = new Uint8Array(cap), wi = new Uint8Array(cap);
    var fv = new Float32Array(cap), fl = new Float32Array(cap), fn = new Float32Array(cap);

    function grow() {
      var nc = cap * 2;
      function g(a, T) { var b = new T(nc); b.set(a); return b; }
      di = g(di, Int32Array); ci = g(ci, Uint8Array); wi = g(wi, Uint8Array);
      fv = g(fv, Float32Array); fl = g(fl, Float32Array); fn = g(fn, Float32Array);
      cap = nc;
    }

    var dmap = new Map(), lastD = '', lastI = -1;
    var pos = text.indexOf('\n') + 1;
    while (pos < len) {
      var e = text.indexOf('\n', pos);
      if (e < 0) e = len;
      if (e > pos) {
        var c1 = text.indexOf(',', pos), c2 = text.indexOf(',', c1 + 1), c3 = text.indexOf(',', c2 + 1),
            c4 = text.indexOf(',', c3 + 1), c5 = text.indexOf(',', c4 + 1), c6 = text.indexOf(',', c5 + 1);
        if (c6 < 0 || c6 > e) c6 = e;
        var d = text.substring(pos, c1);
        var cc = cidx[text.substring(c1 + 1, c2)];
        var w = WIN_INDEX[text.substring(c2 + 1, c3)];
        if (cc !== undefined && w !== undefined) {
          if (d !== lastD) {
            var k = dmap.get(d);
            if (k === undefined) { k = dmap.size; dmap.set(d, k); }
            lastD = d; lastI = k;
          }
          if (n >= cap) grow();
          di[n] = lastI; ci[n] = cc; wi[n] = w;
          fv[n] = parseFloat(text.substring(c3 + 1, c4));
          fl[n] = parseFloat(text.substring(c4 + 1, c5));
          fn[n] = parseFloat(text.substring(c5 + 1, c6));
          n++;
        }
      }
      pos = e + 1;
    }

    /* dates in calendar order, with a remap from first-seen order */
    var seen = Array.from(dmap.keys());
    var dates = seen.slice().sort();
    var rank = new Map();
    dates.forEach(function (d, i) { rank.set(d, i); });
    var remap = new Int32Array(seen.length);
    seen.forEach(function (d, i) { remap[i] = rank.get(d); });

    var nC = currencies.length, nD = dates.length;
    var grids = [];
    for (var g2 = 0; g2 < 5; g2++) {
      grids.push({
        vol: new Float32Array(nC * nD).fill(NaN),
        log: new Float32Array(nC * nD).fill(NaN),
        norm: new Float32Array(nC * nD).fill(NaN)
      });
    }
    for (var r = 0; r < n; r++) {
      var at = ci[r] * nD + remap[di[r]], gg = grids[wi[r]];
      gg.vol[at] = fv[r]; gg.log[at] = fl[r]; gg.norm[at] = fn[r];
    }
    return { dates: dates, currencies: currencies, nC: nC, nD: nD, grids: grids, rows: n };
  }

  /* one currency's series for a window and measure, with NaN turned into null for Plotly */
  function rowFor(table, win, measure, currencyIndex) {
    var grid = table.grids[WIN_INDEX[win]];
    var src = measure === 'raw' ? grid.vol : measure === 'log' ? grid.log : grid.norm;
    var out = new Array(table.nD), base = currencyIndex * table.nD;
    for (var j = 0; j < table.nD; j++) {
      var v = src[base + j];
      out[j] = v !== v ? null : (measure === 'raw' ? v * 100 : v);
    }
    return out;
  }

  /* first and last dates with data for each currency, from the window-5 grid */
  function coverage(table) {
    var g = table.grids[0].vol, out = {};
    table.currencies.forEach(function (c, i) {
      var f = -1, l = -1, base = i * table.nD;
      for (var j = 0; j < table.nD; j++) {
        if (g[base + j] === g[base + j]) { if (f < 0) f = j; l = j; }
      }
      out[c] = f < 0 ? null : { first: table.dates[f], last: table.dates[l] };
    });
    return out;
  }

  var api = { parseTable: parseTable, rowFor: rowFor, coverage: coverage, BASE: BASE, FILES: FILES };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  root.FX = api;
  if (typeof document === 'undefined') return;

  /* ---------- page ---------- */

  var NAMES = {
    ARS: 'Argentine peso', AUD: 'Australian dollar', BGN: 'Bulgarian lev', BRL: 'Brazilian real', CAD: 'Canadian dollar',
    CHF: 'Swiss franc', CNY: 'Chinese yuan', CYP: 'Cypriot pound', CZK: 'Czech koruna', DKK: 'Danish krone',
    DZD: 'Algerian dinar', EEK: 'Estonian kroon', GBP: 'UK pound', GRD: 'Greek drachma', HKD: 'Hong Kong dollar',
    HRK: 'Croatian kuna', HUF: 'Hungarian forint', IDR: 'Indonesian rupiah', ILS: 'Israeli shekel', INR: 'Indian rupee',
    ISK: 'Icelandic krona', JPY: 'Japanese yen', KRW: 'Korean won', LTL: 'Lithuanian litas', LVL: 'Latvian lats',
    MAD: 'Moroccan dirham', MTL: 'Maltese lira', MXN: 'Mexican peso', MYR: 'Malaysian ringgit', NOK: 'Norwegian krone',
    NZD: 'New Zealand dollar', PHP: 'Philippine peso', PLN: 'Polish zloty', RON: 'Romanian leu', RUB: 'Russian rouble',
    SEK: 'Swedish krona', SGD: 'Singapore dollar', SIT: 'Slovenian tolar', SKK: 'Slovak koruna', THB: 'Thai baht',
    TRY: 'Turkish lira', TWD: 'Taiwan dollar', USD: 'US dollar', ZAR: 'South African rand'
  };

  /* Row groupings. Edit these lists to change how the rows are arranged. */
  var ARR = {
    region: [
      'GBP', 'CHF', 'DKK', 'NOK', 'SEK', 'ISK', 'CZK', 'PLN', 'HUF', 'RON', 'BGN', 'HRK', 'RUB', 'TRY',
      'USD', 'CAD', 'MXN', 'BRL', 'ARS',
      'ZAR', 'MAD', 'DZD', 'ILS',
      'INR', 'CNY', 'HKD', 'TWD', 'KRW', 'JPY', 'PHP', 'THB', 'MYR', 'SGD', 'IDR', 'AUD', 'NZD',
      'CYP', 'EEK', 'GRD', 'LTL', 'LVL', 'MTL', 'SIT', 'SKK'],
    bloc: [
      'CHF', 'JPY', 'USD',
      'GBP', 'DKK', 'SEK', 'ISK',
      'AUD', 'CAD', 'NZD', 'NOK',
      'CZK', 'PLN', 'HUF', 'RON', 'BGN', 'HRK',
      'BRL', 'MXN', 'RUB', 'ZAR', 'TRY', 'ARS', 'IDR', 'INR',
      'CNY', 'HKD', 'TWD', 'KRW', 'PHP', 'THB', 'MYR', 'SGD',
      'ILS', 'MAD', 'DZD',
      'CYP', 'EEK', 'GRD', 'LTL', 'LVL', 'MTL', 'SIT', 'SKK']
  };

  var SCALE = [[0, '#1c1840'], [0.25, '#3a2a6e'], [0.5, '#a04d4a'], [0.75, '#FF6B35'], [1, '#FFD166']];
  var el = function (id) { return document.getElementById(id); };
  var manifest = null, cache = {}, ci = {}, cov = null, busy = false;
  var view = { x: null, eye: null, preset: null };          /* set by the "show it" buttons, cleared by Show full history */
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
    'November', 'December'];

  /* each "show it" button names one of these. focus rows get a bright line, marks get a labelled arrow. */
  var PRESETS = {
    crisis2008: { grain: 'M', win: 21, measure: 'norm', arrange: 'region', x: ['2007-06-01', '2010-03-01'],
      focus: ['BRL', 'MXN', 'KRW'],
      marks: [{ c: 'BRL', d: '2008-10-01', t: 'Brazilian real, Oct 2008: 64%', ay: -45 },
              { c: 'MXN', d: '2008-10-01', t: 'Mexican peso: 58%', ay: -80 },
              { c: 'KRW', d: '2008-10-01', t: 'Korean won: 50%', ay: -115 }],
      look: 'A ridge that rises across most rows at the same time in autumn 2008, with the Brazilian real, Mexican peso and Korean won (bright lines) highest. Before it and after it the surface is lower.' },
    chf2015: { grain: 'D', win: 5, measure: 'norm', arrange: 'region', x: ['2014-09-01', '2015-06-30'],
      focus: ['CHF'],
      marks: [{ c: 'CHF', d: '2015-01-15', t: 'Swiss franc, 15 Jan 2015: 110%' }],
      look: 'The CHF row (bright line). It sits near the bottom until 15 January 2015, when the 5-day volatility goes from about 0.1% the day before to 110% in a single day.' },
    brexit: { grain: 'D', win: 5, measure: 'norm', arrange: 'region', x: ['2016-04-01', '2016-09-30'],
      focus: ['GBP'],
      marks: [{ c: 'GBP', d: '2016-06-24', t: 'Pound, 24 Jun 2016: 44%' }],
      look: 'The GBP row (bright line). It rises sharply on 24 June 2016, the day after the referendum. The other rows around it change much less that day.' },
    covid2020: { grain: 'M', win: 21, measure: 'norm', arrange: 'bloc', x: ['2019-10-01', '2021-03-01'],
      focus: ['MXN', 'NOK', 'BRL'],
      marks: [{ c: 'MXN', d: '2020-04-01', t: 'Mexican peso, Apr 2020: 31%', ay: -45 },
              { c: 'NOK', d: '2020-04-01', t: 'Norwegian krone: 28%', ay: -80 },
              { c: 'BRL', d: '2020-04-01', t: 'Brazilian real: 26%', ay: -115 }],
      look: 'A rise across most rows in March and April 2020, then a fall back by early 2021. The Mexican peso, Norwegian krone and Brazilian real (bright lines) are among the highest.' },
    emerging: { grain: 'M', win: 21, measure: 'norm', arrange: 'bloc', cover: 'all',
      focus: ['TRY', 'RUB'],
      marks: [{ c: 'TRY', d: '2018-08-01', t: 'Turkish lira, Aug 2018: 52%' },
              { c: 'TRY', d: '2021-12-01', t: 'Dec 2021: 79%' },
              { c: 'RUB', d: '2015-01-01', t: 'Russian rouble, Jan 2015: 76%' }],
      look: 'The TRY and RUB rows (bright lines). The lira has high months in 2018 and late 2021. The rouble is high in early 2015, and its row ends in March 2022 when the ECB suspended its rate.' },
    pegged: { grain: 'M', win: 21, measure: 'norm', arrange: 'vol', cover: 'all',
      focus: ['DKK', 'BGN'],
      marks: [{ c: 'DKK', d: '2012-01-01', t: 'Danish krone: 0.3%', ay: -45 },
              { c: 'BGN', d: '2005-01-01', t: 'Bulgarian lev: 0.0%', ay: -45 }],
      look: 'Rows lying flat along the bottom of the surface (DKK and BGN are the bright lines). These currencies are held at a fixed rate or inside a narrow band around the euro, so their volatility is close to zero. The rows are sorted so the flattest sit together.' }
  };

  function dateIndex(dates, d) {
    for (var j = 0; j < dates.length; j++) if (dates[j] >= d) return j;
    return -1;
  }

  function isActive(c) {
    var last = manifest.latest_rate_date_by_currency[c], span = cov[c];
    if (!last || !span) return false;
    var years = (new Date(span.last) - new Date(span.first)) / 864e5 / 365.25;
    return (new Date(manifest.latest_date) - new Date(last)) / 864e5 <= 120 && years >= 10;
  }

  function setStatus(msg, bad) {
    var s = el('fx-status');
    s.textContent = msg;
    s.className = 'fx-status' + (bad ? ' fx-status--bad' : '');
  }

  function fetchText(url) {
    return fetch(url, { cache: 'default' }).then(function (r) {
      if (!r.ok) throw new Error(url + ' returned ' + r.status);
      return r;
    });
  }

  function loadTable(grain) {
    if (!cache[grain]) {
      cache[grain] = fetchText(BASE + FILES[grain]).then(function (r) { return r.text(); }).then(function (txt) {
        return parseTable(txt, manifest.currencies);
      });
      cache[grain].catch(function () { delete cache[grain]; });
    }
    return cache[grain];
  }

  function order(table) {
    var a = el('c-arrange').value, cur = manifest.currencies, base;
    var avg = {};
    cur.forEach(function (c, i) {
      var row = table.grids[0].vol, s = 0, n = 0, b = i * table.nD;
      for (var j = 0; j < table.nD; j++) { var v = row[b + j]; if (v === v) { s += v; n++; } }
      avg[c] = n ? s / n : 0;
    });
    if (a === 'alpha') base = cur.slice().sort();
    else if (a === 'vol') base = cur.slice().sort(function (x, y) { return avg[y] - avg[x]; });
    else base = ARR[a].filter(function (c) { return c in ci; });
    cur.forEach(function (c) { if (base.indexOf(c) < 0) base.push(c); });
    if (el('c-cover').value === 'active') base = base.filter(isActive);
    return base;
  }

  function axis(title, extra) {
    return Object.assign({
      title: { text: title, font: { color: '#9b92c0', size: 11 } }, color: '#9b92c0',
      gridcolor: '#2e2660', zerolinecolor: '#2e2660', backgroundcolor: '#0e0c20', showbackground: true
    }, extra || {});
  }

  function draw(table) {
    var win = +el('c-win').value, meas = el('c-measure').value, ord = order(table);
    var z = ord.map(function (c) { return rowFor(table, win, meas, ci[c]); });
    var lo, hi, ztitle, fmt;
    if (meas === 'norm') {
      lo = 0; hi = 1; ztitle = 'Relative to own history, 0 to 1'; fmt = '%{z:.2f}';
    } else if (meas === 'log') {
      var nb = manifest.normalization[String(win)];
      lo = nb.low; hi = nb.high; ztitle = 'ln(annualized volatility)'; fmt = '%{z:.2f}';
    } else {
      var flat = [];
      z.forEach(function (r) { r.forEach(function (v) { if (v !== null) flat.push(v); }); });
      flat.sort(function (a, b) { return a - b; });
      lo = 0; hi = flat.length ? flat[Math.ceil(flat.length * 0.99) - 1] : 1;
      ztitle = 'Annualized volatility, %'; fmt = '%{z:.1f}%';
    }
    var grain = el('c-grain').value, dl = table.dates.map(function (s) {
      var d = new Date(s + 'T00:00:00Z'), y = d.getUTCFullYear(), m = MONTHS[d.getUTCMonth()].slice(0, 3);
      return grain === 'Y' ? String(y) : grain === 'M' ? m + ' ' + y : d.getUTCDate() + ' ' + m + ' ' + y;
    });
    var tip = ord.map(function (c, i) {
      var t = (NAMES[c] || c) + ' (' + c + ')', raw = rowFor(table, win, 'raw', ci[c]);
      return z[i].map(function (v, j) {
        if (v === null) return '';
        return t + '<br>' + dl[j] + '<br>Volatility ' + raw[j].toFixed(1) + '%' +
          (meas === 'norm' ? '<br>Position on scale ' + v.toFixed(2) : '');
      });
    });
    var trace = {
      type: 'surface', x: table.dates, y: ord.map(function (c, i) { return i; }), z: z, text: tip, hoverinfo: 'text',
      colorscale: SCALE, showscale: true, cmin: lo, cmax: hi, connectgaps: false,
      colorbar: { thickness: 12, len: 0.6, tickfont: { color: '#9b92c0' }, outlinewidth: 0 },
      hoverlabel: { bgcolor: '#141230', bordercolor: '#FFB347', font: { color: '#e8e0f0', size: 12 } },
      lighting: { ambient: 0.8, diffuse: 0.6, roughness: 0.9 }
    };
    var traces = [trace], notes3d = [], P = view.preset, lift = (hi - lo) * 0.012;
    if (P) trace.opacity = 0.55;
    if (P) {
      P.focus.forEach(function (c) {
        var i = ord.indexOf(c);
        if (i < 0) return;
        traces.push({ type: 'scatter3d', mode: 'lines', x: table.dates, y: table.dates.map(function () { return i; }),
          z: z[i].map(function (v) { return v === null ? null : Math.min(hi - lift * 0.1, Math.max(lo + lift * 0.1, v + lift)); }),
          line: { color: '#7df9ff', width: 7 }, hoverinfo: 'skip', showlegend: false });
      });
      P.marks.forEach(function (m) {
        var i = ord.indexOf(m.c), j = dateIndex(table.dates, m.d);
        if (i < 0 || j < 0 || z[i][j] === null) return;
        notes3d.push({ x: table.dates[j], y: i, z: Math.min(hi - lift * 0.1, Math.max(lo + lift * 0.1, z[i][j] + lift)), text: m.t, showarrow: true, arrowcolor: '#7df9ff',
          arrowwidth: 1.5, ax: 0, ay: m.ay || -50, font: { color: '#0e0c20', size: 11 }, bgcolor: '#FFD166',
          bordercolor: '#FFB347', borderpad: 3 });
      });
    }
    var layout = {
      paper_bgcolor: '#141230', margin: { l: 0, r: 0, t: 0, b: 0 },
      font: { family: 'Georgia, serif', color: '#e8e0f0' },
      scene: {
        xaxis: axis('', view.x ? { type: 'date', range: view.x } : { type: 'date' }),
        yaxis: axis('', { tickmode: 'array', tickvals: ord.map(function (c, i) { return i; }), ticktext: ord, tickfont: { size: 9 } }),
        zaxis: axis(ztitle, { range: [lo, hi] }),
        aspectratio: { x: 2.2, y: 1.3, z: 0.8 },
        camera: { eye: view.eye || { x: 1.5, y: -1.7, z: 0.9 } },
        annotations: notes3d
      }
    };
    el('fx-reset').hidden = !(view.x || view.preset);
    el('fx-look').hidden = !P;
    if (P) el('fx-look').textContent = 'What to look for: ' + P.look;
    Plotly.react('fx-chart', traces, layout, { responsive: true, displaylogo: false });
  }

  function refresh() {
    if (busy) return;
    var grain = el('c-grain').value;
    busy = true;
    setStatus(grain === 'D' ? 'Loading daily data, about 12 MB. This can take a few seconds.' : 'Loading data.');
    loadTable(grain).then(function (table) {
      cov = cov || coverage(table);
      draw(table);
      setStatus('Data through ' + manifest.latest_date + '. Rebuilt every morning from the ECB reference rates.');
    }).catch(function (err) {
      setStatus('The data did not load (' + err.message + '). Reload the page to try again.', true);
    }).then(function () { busy = false; });
  }

  function notes() {
    var ul = el('fx-notes');
    manifest.notes.forEach(function (t) {
      var li = document.createElement('li');
      li.textContent = t;
      ul.appendChild(li);
    });
  }

  /* the most and least volatile active currencies in the latest (partial) month, from the monthly table */
  function nowLine(table) {
    var last = table.nD - 1, d = new Date(table.dates[last] + 'T00:00:00Z'), rows = [];
    table.currencies.forEach(function (c, i) {
      var v = table.grids[1].vol[i * table.nD + last];
      if (isActive(c) && v === v) rows.push({ c: c, v: v * 100 });
    });
    rows.sort(function (a, b) { return b.v - a.v; });
    var fmt = function (r) { return (NAMES[r.c] || r.c) + ' ' + r.v.toFixed(1) + '%'; };
    el('fx-now').textContent = 'So far in ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear() +
      ', the most volatile are ' + rows.slice(0, 3).map(fmt).join(', ') + '. The calmest are ' +
      rows.slice(-3).reverse().map(fmt).join(', ') + '. Figures are the 21-day volatility, averaged over the month so far.';
  }

  function applyPreset(btn) {
    var p = PRESETS[btn.getAttribute('data-show')];
    el('c-grain').value = p.grain; el('c-win').value = String(p.win); el('c-measure').value = p.measure;
    el('c-arrange').value = p.arrange; el('c-cover').value = p.cover || 'active';
    view.x = p.x || null; view.eye = p.eye || null; view.preset = p;
    refresh();
    el('fx-chart').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function start() {
    fetchText(BASE + 'manifest.json').then(function (r) { return r.json(); }).then(function (m) {
      manifest = m;
      m.currencies.forEach(function (c, i) { ci[c] = i; });
      el('fx-range').textContent = m.source_first_date + ' to ' + m.latest_date;
      var pc = m.normalization['21'].percentiles;
      el('fx-pct').textContent = pc[0] + 'th to ' + pc[1] + 'th';
      notes();
      /* monthly first because it is small; the other grains load when picked */
      return loadTable('M').then(function (t) { cov = coverage(t); nowLine(t); });
    }).then(refresh).catch(function (err) {
      setStatus('The data did not load (' + err.message + '). Reload the page to try again.', true);
    });
    ['c-grain', 'c-win', 'c-measure', 'c-arrange', 'c-cover'].forEach(function (id) {
      el(id).addEventListener('change', function () { view.x = null; view.eye = null; view.preset = null; refresh(); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-show]'), function (b) {
      var sp = document.createElement('span');
      sp.className = 'fx-lookin';
      sp.textContent = 'What to look for: ' + PRESETS[b.getAttribute('data-show')].look;
      b.parentNode.insertBefore(sp, b);
      b.addEventListener('click', function () { applyPreset(b); });
    });
    el('fx-reset').addEventListener('click', function () { view.x = null; view.eye = null; view.preset = null; refresh(); });
  }

  window.__fxStart = start;
  start();
})(typeof window !== 'undefined' ? window : globalThis);
