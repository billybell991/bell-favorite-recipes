// One-time move of a person's saved recipes from the old Railway site to this one.
// The old site's /transfer/ page posts the data here; we only accept it from that exact origin.
(function () {
  'use strict';

  var OLD_ORIGIN = 'https://bell-favorite-recipes.up.railway.app';
  var DONE_KEY = 'transfer_done';

  var box = document.getElementById('transfer-box');
  if (!box || location.origin === OLD_ORIGIN) return;
  if (!localStorage.getItem(DONE_KEY)) box.style.display = 'flex';

  var statusEl = document.getElementById('transfer-status');
  var btn = document.getElementById('transfer-btn');

  function keyOf(item) {
    return item && typeof item === 'object' && item.permalink ? 'p:' + item.permalink : JSON.stringify(item);
  }

  // Adds what is missing and never overwrites or removes anything already saved here.
  function merge(key, incoming) {
    var current = localStorage.getItem(key);
    if (current === null) {
      localStorage.setItem(key, incoming);
      try {
        var parsed = JSON.parse(incoming);
        return Array.isArray(parsed) ? parsed.length : Object.keys(parsed || {}).length;
      } catch (e) { return 0; }
    }
    try {
      var a = JSON.parse(current);
      var b = JSON.parse(incoming);
      var added = 0;
      if (Array.isArray(a) && Array.isArray(b)) {
        var seen = {};
        a.forEach(function (x) { seen[keyOf(x)] = true; });
        b.forEach(function (x) { if (!seen[keyOf(x)]) { a.push(x); added++; } });
      } else if (a && b && typeof a === 'object' && typeof b === 'object') {
        Object.keys(b).forEach(function (k) { if (!(k in a)) { a[k] = b[k]; added++; } });
      } else {
        return 0;
      }
      localStorage.setItem(key, JSON.stringify(a));
      return added;
    } catch (e) {
      return 0;
    }
  }

  window.addEventListener('message', function (e) {
    if (e.origin !== OLD_ORIGIN || !e.data || e.data.type !== 'bell-recipes-transfer' || !e.data.data) return;

    var total = 0;
    ['recipe_favorites', 'recipe_book_generated', 'grocery_list', 'grocery_checked'].forEach(function (key) {
      if (typeof e.data.data[key] === 'string') total += merge(key, e.data.data[key]);
    });

    localStorage.setItem(DONE_KEY, '1');
    if (e.source) e.source.postMessage({ type: 'bell-recipes-transfer-ok' }, e.origin);
    statusEl.textContent = total
      ? 'Done! Brought over ' + total + ' saved item' + (total === 1 ? '' : 's') + '. Refreshing\u2026'
      : 'Nothing new to bring over. Refreshing\u2026';
    btn.disabled = true;
    setTimeout(function () { location.reload(); }, 1500);
  });

  btn.addEventListener('click', function () {
    var popup = window.open(OLD_ORIGIN + '/transfer/', 'bellTransfer', 'width=480,height=420');
    if (!popup) statusEl.textContent = 'Your browser blocked the pop-up. Allow pop-ups for this site and try again.';
  });
})();
