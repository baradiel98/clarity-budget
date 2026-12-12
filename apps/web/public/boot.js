/*
 * Startup safety net (plain script, runs before the app).
 * If Clarity has not finished starting after 10 seconds, it shows what went wrong on this
 * device, plus a repair button that clears cached app files. It never touches your data.
 * No information leaves the device; nothing here is sent anywhere.
 */
(function () {
  'use strict';
  // Phase 20b: the same language rule as the app (Settings → Language, else the browser's language), read before it starts
  var ES = false;
  try {
    var pref = localStorage.getItem('clarity.language');
    ES = pref === 'es' || (pref !== 'en' && String(navigator.language || '').toLowerCase().indexOf('es') === 0);
  } catch (x) {
    ES = String(navigator.language || '').toLowerCase().indexOf('es') === 0;
  }
  function L(en, es) { return ES ? es : en; }
  window.__clarityBootSpanish = ES;
  if (ES) {
    document.documentElement.lang = 'es-419';
    document.addEventListener('DOMContentLoaded', function () {
      var set = function (sel, text) { var n = document.querySelector(sel); if (n) n.textContent = text; };
      set('.boot-title', 'Cargando Clarity…');
      set('.boot-hint', 'Todavía iniciando… Si esta pantalla no cambia, un bloqueador de contenido como AdGuard puede estar bloqueando los scripts de Clarity. Permite este sitio en el bloqueador y vuelve a cargar.');
      var b = document.querySelector('.boot-build');
      if (b) b.textContent = b.textContent.replace(/^Version/, 'Versión');
      document.title = 'Clarity';
    });
  }
  var errors = [];
  window.__clarityErrors = errors;
  function add(msg) {
    if (errors.length < 8) errors.push(String(msg).slice(0, 220));
  }
  window.addEventListener(
    'error',
    function (e) {
      var t = e.target;
      if (t && t !== window && (t.src || t.href)) add(L('Could not load ', 'No se pudo cargar ') + (t.src || t.href).replace(location.origin, ''));
      else add((e.message || L('Script error', 'Error de script')) + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : ''));
    },
    true
  );
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    add(L('Unhandled: ', 'Sin manejar: ') + (r && r.name ? r.name + ': ' + r.message : String(r)));
  });

  function probeIndexedDB(done) {
    var finished = false;
    function end(v) { if (!finished) { finished = true; done(v); } }
    try {
      if (!window.indexedDB) return end(L('not available', 'no disponible'));
      var req = indexedDB.open('clarity-probe', 1);
      req.onsuccess = function () { try { req.result.close(); indexedDB.deleteDatabase('clarity-probe'); } catch (x) {} end(L('works', 'funciona')); };
      req.onerror = function () { end(L('failed: ', 'falló: ') + (req.error ? req.error.name + ' ' + req.error.message : L('unknown', 'desconocido'))); };
      req.onblocked = function () { end(L('blocked by another open tab', 'bloqueado por otra pestaña abierta')); };
      setTimeout(function () { end(L('did not respond within 4 seconds', 'no respondió en 4 segundos')); }, 4000);
    } catch (x) {
      end(L('threw ', 'lanzó ') + (x && x.name ? x.name + ': ' + x.message : String(x)));
    }
  }

  function repair() {
    var jobs = [];
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
      jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); }));
    }
    if (window.caches && caches.keys) {
      jobs.push(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }));
    }
    Promise.all(jobs).then(
      function () { location.reload(); },
      function () { location.reload(); }
    );
  }

  function el(tag, text, style) {
    var n = document.createElement(tag);
    if (text) n.textContent = text;
    if (style) for (var k in style) n.style[k] = style[k];
    return n;
  }

  function show() {
    if (window.__clarityReady || document.getElementById('clarity-diagnostics')) return;
    probeIndexedDB(function (idb) {
      if (window.__clarityReady) return;
      var dark = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
      var fg = dark ? '#EEF3FB' : '#12263F';
      var muted = dark ? '#A6B3C8' : '#4A5C75';
      var box = el('div', null, {
        position: 'fixed', inset: '0', zIndex: '9999', overflow: 'auto', padding: '24px 18px',
        background: dark ? '#0A0F19' : '#F2F6FC', color: fg,
        font: '15px/1.45 -apple-system, BlinkMacSystemFont, system-ui, sans-serif'
      });
      box.id = 'clarity-diagnostics';
      box.setAttribute('role', 'alert');
      var inner = el('div', null, { maxWidth: '520px', margin: '0 auto' });
      inner.appendChild(el('h1', L('Clarity is taking too long to start', 'Clarity está tardando demasiado en iniciar'), { fontSize: '22px', margin: '8px 0 8px' }));
      inner.appendChild(el('p', L('Your saved data is not affected. Try “Repair and reload” first. If it still does not start, take a screenshot of this screen and send it to the developer.', 'Tus datos guardados no se ven afectados. Prueba primero “Reparar y volver a cargar”. Si aún no inicia, toma una captura de esta pantalla y envíasela al desarrollador.'), { color: muted, margin: '0 0 16px' }));

      var scripts = document.querySelectorAll('script[type="module"]');
      var build = scripts.length ? (scripts[0].getAttribute('src') || '').split('/').pop() : 'none';
      var sw = navigator.serviceWorker ? (navigator.serviceWorker.controller ? L('active', 'activo') : L('not controlling', 'sin control')) : L('not supported', 'no compatible');
      var rows = [
        [L('Storage (IndexedDB)', 'Almacenamiento (IndexedDB)'), idb],
        [L('App started', 'Inicio de la app'), window.__clarityModuleLoaded ? L('script loaded, did not finish', 'script cargado, no terminó') : L('app script did not run', 'el script de la app no se ejecutó')],
        [L('Secure crypto', 'Cifrado seguro'), window.crypto && crypto.subtle ? L('available', 'disponible') : L('missing', 'no disponible')],
        ['WebAssembly', typeof WebAssembly === 'object' ? L('available', 'disponible') : L('off (Lockdown Mode?)', 'desactivado (¿Modo de aislamiento?)')],
        [L('Offline cache', 'Caché sin conexión'), sw],
        [L('Private window', 'Ventana privada'), L('unknown: check Safari tabs', 'desconocido: revisa las pestañas de Safari')],
        [L('Build', 'Versión'), build],
        [L('Browser', 'Navegador'), navigator.userAgent]
      ];
      var dl = el('div', null, { borderTop: '1px solid rgba(128,128,128,.25)', fontSize: '13px' });
      for (var i = 0; i < rows.length; i++) {
        var r = el('div', null, { display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '8px 0', borderBottom: '1px solid rgba(128,128,128,.25)' });
        r.appendChild(el('span', rows[i][0], { color: muted, flex: 'none' }));
        r.appendChild(el('span', rows[i][1], { textAlign: 'right', wordBreak: 'break-word' }));
        dl.appendChild(r);
      }
      inner.appendChild(dl);
      if (errors.length) {
        inner.appendChild(el('p', L('Errors', 'Errores'), { fontWeight: '600', margin: '16px 0 6px' }));
        for (var j = 0; j < errors.length; j++) inner.appendChild(el('div', errors[j], { fontSize: '13px', color: muted, wordBreak: 'break-word', margin: '0 0 4px' }));
      } else {
        inner.appendChild(el('p', L('No script errors were reported.', 'No se reportaron errores de script.'), { fontSize: '13px', color: muted, margin: '16px 0 0' }));
      }
      var btns = el('div', null, { display: 'flex', gap: '10px', marginTop: '22px', flexWrap: 'wrap' });
      var b1 = el('button', L('Repair and reload', 'Reparar y volver a cargar'), { height: '44px', padding: '0 18px', borderRadius: '999px', border: '0', background: dark ? '#79A6FF' : '#2559DB', color: dark ? '#06173A' : '#fff', font: 'inherit', fontWeight: '600' });
      b1.addEventListener('click', repair);
      var b2 = el('button', L('Reload', 'Volver a cargar'), { height: '44px', padding: '0 18px', borderRadius: '10px', border: '1px solid rgba(128,128,128,.4)', background: 'transparent', color: fg, font: 'inherit', fontWeight: '600' });
      b2.addEventListener('click', function () { location.reload(); });
      btns.appendChild(b1);
      btns.appendChild(b2);
      inner.appendChild(btns);
      inner.appendChild(el('p', L('“Repair and reload” removes the cached copy of the app’s files on this device. It does not delete your accounts, transactions or settings.', '“Reparar y volver a cargar” quita la copia guardada de los archivos de la app en este dispositivo. No borra tus cuentas, movimientos ni ajustes.'), { fontSize: '12px', color: muted, marginTop: '12px' }));
      box.appendChild(inner);
      document.body.appendChild(box);
    });
  }

  window.__clarityShowDiagnostics = show;
  setTimeout(show, 15000);
})();
