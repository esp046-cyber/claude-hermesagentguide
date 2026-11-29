/* Hermes + Claude Guide — app logic
 * Tabs, OS/language tab groups, search, copy buttons, checklist, troubleshooter,
 * theme toggle, service worker + update banner, install prompt, offline detector.
 */
(function () {
  'use strict';

  var KEY = 'hcg:';
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var store = {
    get: function (k, d) {
      try {
        var v = localStorage.getItem(KEY + k);
        return v === null ? d : JSON.parse(v);
      } catch (e) { return d; }
    },
    set: function (k, v) {
      try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) { /* storage blocked */ }
    }
  };

  /* ---------- Toast ---------- */
  var toastEl = $('#toast');
  var toastTimer;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2200);
  }

  /* ---------- Theme ---------- */
  var themeBtn = $('#themeBtn');
  function currentTheme() { return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'; }
  function applyTheme(t, persist) {
    document.documentElement.setAttribute('data-theme', t);
    var meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'light' ? '#f5f6fd' : '#0b0d17');
    if (themeBtn) themeBtn.setAttribute('aria-label', t === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
    if (persist) store.set('theme', t);
  }
  if (themeBtn) {
    applyTheme(currentTheme(), false);
    themeBtn.addEventListener('click', function () {
      applyTheme(currentTheme() === 'light' ? 'dark' : 'light', true);
    });
  }
  if (window.matchMedia) {
    var mq = matchMedia('(prefers-color-scheme: light)');
    var onScheme = function (e) {
      var saved = store.get('theme', null);
      if (saved !== 'light' && saved !== 'dark') applyTheme(e.matches ? 'light' : 'dark', false);
    };
    if (mq.addEventListener) mq.addEventListener('change', onScheme);
    else if (mq.addListener) mq.addListener(onScheme);
  }

  /* ---------- Main tabs ---------- */
  var TAB_IDS = ['start', 'hermes', 'claude', 'connect', 'fix', 'checklist'];
  var tabButtons = $$('.tab');
  var panels = $$('.panel');

  function showTab(id, opts) {
    opts = opts || {};
    if (TAB_IDS.indexOf(id) === -1) id = 'start';
    tabButtons.forEach(function (b) {
      var on = b.dataset.tab === id;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      if (on && opts.scrollTab !== false) {
        try { b.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) { /* old browser */ }
      }
    });
    panels.forEach(function (p) { p.classList.toggle('is-active', p.id === 'panel-' + id); });
    if (opts.updateHash !== false) {
      try { history.replaceState(null, '', '#' + id); } catch (e) { /* ignore */ }
    }
    if (opts.scrollToContent) {
      var main = $('#main');
      if (main) main.scrollIntoView({ block: 'start' });
    }
    if (opts.focusTab) { var t = $('#tab-' + id); if (t) t.focus(); }
  }

  tabButtons.forEach(function (b) {
    b.addEventListener('click', function () {
      clearSearch();
      showTab(b.dataset.tab, { scrollToContent: window.scrollY > 200 });
    });
    b.addEventListener('keydown', function (e) {
      var i = TAB_IDS.indexOf(b.dataset.tab);
      var next = null;
      if (e.key === 'ArrowRight') next = (i + 1) % TAB_IDS.length;
      else if (e.key === 'ArrowLeft') next = (i - 1 + TAB_IDS.length) % TAB_IDS.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = TAB_IDS.length - 1;
      if (next !== null) {
        e.preventDefault();
        showTab(TAB_IDS[next], { focusTab: true });
      }
    });
  });

  $$('[data-goto]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      e.preventDefault();
      clearSearch();
      showTab(a.dataset.goto, { scrollToContent: true });
    });
  });

  window.addEventListener('hashchange', function () {
    var id = location.hash.replace('#', '');
    if (TAB_IDS.indexOf(id) !== -1) showTab(id, { updateHash: false, scrollToContent: true });
  });

  /* ---------- OS / language tab groups ---------- */
  function detectOS() {
    var ua = navigator.userAgent || '';
    if (/android/i.test(ua)) return 'termux';
    if (/windows/i.test(ua)) return 'windows';
    if (/iphone|ipad|ipod|macintosh|mac os/i.test(ua)) return 'macos';
    return 'linux';
  }
  var groupState = { os: store.get('os', detectOS()), lang: store.get('lang', 'curl') };
  var groups = $$('.tabgroup');

  function applyGroup(g) {
    var name = g.dataset.group;
    var btns = $$(':scope > .seg [role="tab"]', g);
    var panes = $$(':scope > .os-pane', g);
    var vals = btns.map(function (b) { return b.dataset.value; });
    var v = groupState[name];
    if (vals.indexOf(v) === -1) v = vals.indexOf('linux') !== -1 && name === 'os' ? 'linux' : vals[0];
    btns.forEach(function (b) {
      var on = b.dataset.value === v;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    panes.forEach(function (p) { p.classList.toggle('is-active', p.dataset.value === v); });
  }

  groups.forEach(function (g) {
    applyGroup(g);
    $$(':scope > .seg [role="tab"]', g).forEach(function (b) {
      b.addEventListener('click', function () {
        var name = g.dataset.group;
        groupState[name] = b.dataset.value;
        store.set(name, b.dataset.value);
        groups.forEach(function (other) { if (other.dataset.group === name) applyGroup(other); });
      });
      b.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        var all = $$(':scope > .seg [role="tab"]', g);
        var i = all.indexOf(b);
        var n = all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
        e.preventDefault();
        n.focus();
        n.click();
      });
    });
  });

  /* ---------- Copy buttons ---------- */
  var COPY_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy') ? resolve() : reject(new Error('copy failed')); }
      catch (err) { reject(err); }
      document.body.removeChild(ta);
    });
  }

  $$('.code').forEach(function (block) {
    var pre = $('pre', block);
    if (!pre) return;
    var head = document.createElement('div');
    head.className = 'code-head';
    var lang = document.createElement('span');
    lang.className = 'code-lang';
    lang.textContent = block.dataset.lang || 'text';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'copy';
    btn.setAttribute('aria-label', 'Copy ' + (block.dataset.lang || 'code') + ' to clipboard');
    btn.innerHTML = COPY_ICON + '<span>Copy</span>';
    head.appendChild(lang);
    head.appendChild(btn);
    block.insertBefore(head, pre);
    pre.setAttribute('tabindex', '0');

    var timer;
    btn.addEventListener('click', function () {
      var text = pre.textContent.replace(/\s+$/, '');
      copyText(text).then(function () {
        btn.classList.add('done');
        btn.lastChild.textContent = 'Copied';
        toast('Copied to clipboard');
        clearTimeout(timer);
        timer = setTimeout(function () {
          btn.classList.remove('done');
          btn.lastChild.textContent = 'Copy';
        }, 1600);
      }).catch(function () {
        toast('Copy failed. Select the text and copy it manually.');
      });
    });
  });

  /* ---------- Model + effort picker ---------- */
  var modelSel = $('#modelSelect');
  var effortSel = $('#effortSelect');
  var modelSummary = $('#modelSummary');

  function applyModel() {
    if (!modelSel || !effortSel) return;
    var m = modelSel.value;
    var e = effortSel.value;
    $$('.slot-model').forEach(function (n) { n.textContent = m; });
    $$('.slot-effort').forEach(function (n) { n.textContent = e; });
    var opt = modelSel.options[modelSel.selectedIndex];
    if (modelSummary) {
      modelSummary.textContent = '';
      var b = document.createElement('b');
      b.textContent = opt.textContent;
      modelSummary.appendChild(b);
      modelSummary.appendChild(document.createTextNode(
        ': ' + opt.dataset.price + '. ' + opt.dataset.note + '. Model default effort: ' + opt.dataset.effort + '.'
      ));
    }
  }
  if (modelSel && effortSel) {
    var savedModel = store.get('model', null);
    var savedEffort = store.get('effort', null);
    if (savedModel && $$('option', modelSel).some(function (o) { return o.value === savedModel; })) modelSel.value = savedModel;
    if (savedEffort && $$('option', effortSel).some(function (o) { return o.value === savedEffort; })) effortSel.value = savedEffort;
    modelSel.addEventListener('change', function () { store.set('model', modelSel.value); applyModel(); });
    effortSel.addEventListener('change', function () { store.set('effort', effortSel.value); applyModel(); });
    applyModel();
  }

  /* ---------- Checklist ---------- */
  var checks = $$('input[data-check]');
  var done = store.get('checklist', []);
  if (!Array.isArray(done)) done = [];

  function renderProgress() {
    var total = checks.length;
    var n = checks.filter(function (c) { return c.checked; }).length;
    var pct = total ? Math.round((n / total) * 100) : 0;
    [['#progressBar', '#progressText'], ['#overviewBar', '#overviewText']].forEach(function (pair) {
      var bar = $(pair[0]);
      var txt = $(pair[1]);
      if (bar) {
        bar.setAttribute('aria-valuenow', String(pct));
        var fill = bar.firstElementChild;
        if (fill) fill.style.width = pct + '%';
      }
      if (txt) txt.textContent = pct + '%';
    });
  }
  checks.forEach(function (c) {
    c.checked = done.indexOf(c.dataset.check) !== -1;
    c.addEventListener('change', function () {
      done = checks.filter(function (x) { return x.checked; }).map(function (x) { return x.dataset.check; });
      store.set('checklist', done);
      renderProgress();
    });
  });
  renderProgress();

  var resetBtn = $('#resetChecklist');
  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      if (!window.confirm('Clear every tick on the checklist?')) return;
      checks.forEach(function (c) { c.checked = false; });
      done = [];
      store.set('checklist', done);
      renderProgress();
      toast('Checklist reset');
    });
  }

  /* ---------- Troubleshooter ---------- */
  var symptoms = $$('.symptom');
  var fixes = $$('.fix');
  function selectFix(id, scroll) {
    symptoms.forEach(function (s) { s.setAttribute('aria-pressed', s.dataset.fix === id ? 'true' : 'false'); });
    fixes.forEach(function (f) { f.classList.toggle('is-active', f.id === id); });
    if (scroll) {
      var f = document.getElementById(id);
      if (f && f.getBoundingClientRect().top > window.innerHeight * 0.7) f.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
  symptoms.forEach(function (s) {
    s.addEventListener('click', function () { selectFix(s.dataset.fix, true); });
  });
  if (symptoms.length) selectFix(symptoms[0].dataset.fix, false);

  /* ---------- Search ---------- */
  var searchInput = $('#search');
  var searchCount = $('#searchCount');
  var noResults = $('#noResults');
  var cards = $$('.panel .card');
  var cardText = cards.map(function (c) { return c.textContent.toLowerCase().replace(/\s+/g, ' '); });
  var searchTimer;

  function clearSearch() {
    if (!searchInput || !searchInput.value) return;
    searchInput.value = '';
    runSearch();
  }

  function runSearch() {
    var q = (searchInput.value || '').toLowerCase().trim();
    if (!q) {
      document.body.classList.remove('searching');
      cards.forEach(function (c) { c.classList.remove('is-hidden'); });
      panels.forEach(function (p) { p.classList.remove('no-match'); });
      if (searchCount) searchCount.textContent = '';
      if (noResults) noResults.hidden = true;
      return;
    }
    var tokens = q.split(/\s+/);
    var total = 0;
    document.body.classList.add('searching');
    var perPanel = new Map();
    cards.forEach(function (c, i) {
      var hit = tokens.every(function (t) { return cardText[i].indexOf(t) !== -1; });
      c.classList.toggle('is-hidden', !hit);
      if (hit) {
        total++;
        var p = c.closest('.panel');
        perPanel.set(p, (perPanel.get(p) || 0) + 1);
      }
    });
    panels.forEach(function (p) { p.classList.toggle('no-match', !perPanel.get(p)); });
    if (searchCount) searchCount.textContent = total + (total === 1 ? ' match' : ' matches');
    if (noResults) noResults.hidden = total > 0;
  }

  if (searchInput) {
    searchInput.addEventListener('input', function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(runSearch, 80);
    });
    searchInput.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { searchInput.value = ''; runSearch(); searchInput.blur(); }
    });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    var tag = (document.activeElement && document.activeElement.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    e.preventDefault();
    if (searchInput) searchInput.focus();
  });

  /* ---------- Offline detector ---------- */
  var offlineBanner = $('#offlineBanner');
  function syncOnline(initial) {
    var off = navigator.onLine === false;
    if (offlineBanner) offlineBanner.hidden = !off;
    if (!initial) toast(off ? 'You are offline. The guide still works.' : 'Back online');
  }
  window.addEventListener('online', function () { syncOnline(false); });
  window.addEventListener('offline', function () { syncOnline(false); });
  syncOnline(true);

  /* ---------- Install prompt ---------- */
  var installBtn = $('#installBtn');
  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    if (installBtn) installBtn.hidden = false;
  });
  if (installBtn) {
    installBtn.addEventListener('click', function () {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then(function (choice) {
        if (choice && choice.outcome === 'accepted') toast('Installing…');
        deferredPrompt = null;
        installBtn.hidden = true;
      });
    });
  }
  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    if (installBtn) installBtn.hidden = true;
    toast('App installed');
  });

  var iosHint = $('#iosHint');
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  if (iosHint && isIOS && !standalone && !store.get('iosHintDismissed', false)) {
    iosHint.hidden = false;
    var closeBtn = $('#iosHintClose');
    if (closeBtn) closeBtn.addEventListener('click', function () {
      iosHint.hidden = true;
      store.set('iosHintDismissed', true);
    });
  }

  /* ---------- Service worker + update banner ---------- */
  var updateBanner = $('#updateBanner');
  var updateBtn = $('#updateBtn');
  var updateDismiss = $('#updateDismiss');
  var waitingWorker = null;
  var userAskedUpdate = false;

  function offerUpdate(worker) {
    waitingWorker = worker;
    if (updateBanner) updateBanner.hidden = false;
  }
  if (updateBtn) {
    updateBtn.addEventListener('click', function () {
      if (!waitingWorker) { location.reload(); return; }
      userAskedUpdate = true;
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    });
  }
  if (updateDismiss) {
    updateDismiss.addEventListener('click', function () { if (updateBanner) updateBanner.hidden = true; });
  }

  var secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && secure) {
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (userAskedUpdate) location.reload();
    });
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).then(function (reg) {
        if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', function () {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(nw);
          });
        });
        setInterval(function () { reg.update().catch(function () {}); }, 30 * 60 * 1000);
        document.addEventListener('visibilitychange', function () {
          if (!document.hidden) reg.update().catch(function () {});
        });
      }).catch(function (err) {
        console.warn('Service worker registration failed:', err);
      });
    });
  }

  /* ---------- Initial route ---------- */
  var initial = location.hash.replace('#', '');
  showTab(TAB_IDS.indexOf(initial) !== -1 ? initial : 'start', { updateHash: false, scrollTab: false });
})();
