/* ==========================================================================
   Compendio · shared.js
   Navegación, memoria de última vista, persistencia JSON versionada,
   respaldo unificado, toasts, utilidades horarias y buscador híbrido de
   ciudades (lista offline + Nominatim con caché compartida).
   Expone un único global: window.Compendio
   ========================================================================== */
(function () {
  'use strict';

  const LOCALE = 'es-AR';
  const VIEWS = ['fx.html', 'worldtime.html', 'jetlag.html', 'sizes.html'];
  const KEYS = {
    lastView:  'compendio_last_view',
    fx:        'compendio_fx_v1',
    wt:        'compendio_wt_v1',
    jl:        'compendio_jl_v1',
    sz:        'compendio_sz_v1',
    cityCache: 'compendio_city_cache_v1'
  };
  const BACKUP_SCHEMA = 1;

  /* ------------------------------------------------------------------------
     Persistencia
     ------------------------------------------------------------------------ */
  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw == null) return fallback;
      const parsed = JSON.parse(raw);
      if (fallback && typeof fallback === 'object' && !Array.isArray(fallback) &&
          parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { ...fallback, ...parsed };
      }
      return parsed;
    } catch (_) {
      return fallback;
    }
  }

  function save(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_) {
      return false;
    }
  }

  /* ------------------------------------------------------------------------
     Navegación y memoria de última vista
     ------------------------------------------------------------------------ */
  function currentFile() {
    const last = location.pathname.split('/').pop();
    return VIEWS.includes(last) ? last : 'fx.html';
  }

  function registerView() {
    const file = currentFile();
    try { localStorage.setItem(KEYS.lastView, file); } catch (_) {}
    document.querySelectorAll('.compendium-nav a').forEach((a) => {
      const target = (a.getAttribute('href') || '').split('/').pop();
      const isActive = target === file;
      a.classList.toggle('active', isActive);
      if (isActive) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  /* ------------------------------------------------------------------------
     Toast (reemplaza alert / confirm / prompt)
     ------------------------------------------------------------------------ */
  let toastEl = null;
  let toastTimer = null;

  function ensureToast() {
    if (toastEl) return toastEl;
    toastEl = document.createElement('div');
    toastEl.className = 'toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);
    return toastEl;
  }

  function toast(message, type = '', ms = 3200) {
    const el = ensureToast();
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = message;
    requestAnimationFrame(() => el.classList.add('visible'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('visible'), ms);
  }

  function confirmToast(message, { okText = 'Confirmar', cancelText = 'Cancelar' } = {}) {
    return new Promise((resolve) => {
      const el = ensureToast();
      clearTimeout(toastTimer);
      el.className = 'toast warn';
      el.textContent = '';
      const msg = document.createElement('div');
      msg.textContent = message;
      const actions = document.createElement('div');
      actions.className = 'toast-actions';
      const ok = document.createElement('button');
      ok.type = 'button';
      ok.className = 'primary';
      ok.textContent = okText;
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.textContent = cancelText;
      actions.append(ok, cancel);
      el.append(msg, actions);
      requestAnimationFrame(() => el.classList.add('visible'));
      const done = (value) => {
        el.classList.remove('visible');
        clearTimeout(toastTimer);
        resolve(value);
      };
      ok.onclick = () => done(true);
      cancel.onclick = () => done(false);
      toastTimer = setTimeout(() => done(false), 12000);
      ok.focus();
    });
  }

  /* ------------------------------------------------------------------------
     Respaldo unificado (las 4 vistas + caché de ciudades)
     ------------------------------------------------------------------------ */
  function collectBackup() {
    const data = {};
    Object.values(KEYS).forEach((key) => {
      try {
        const raw = localStorage.getItem(key);
        if (raw == null) return;
        data[key] = key === KEYS.lastView ? raw : JSON.parse(raw);
      } catch (_) {}
    });
    return { app: 'compendio', schema: BACKUP_SCHEMA, exportedAt: new Date().toISOString(), data };
  }

  function exportBackup() {
    const payload = collectBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'compendio-respaldo-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Respaldo descargado', 'ok');
  }

  // Acepta el formato unificado y el respaldo legado del conversor FX.
  function applyBackup(payload) {
    if (!payload || typeof payload !== 'object') throw new Error('Formato inválido');

    if (payload.app === 'compendio' && payload.data && typeof payload.data === 'object') {
      let restored = 0;
      Object.values(KEYS).forEach((key) => {
        if (!(key in payload.data)) return;
        const value = payload.data[key];
        if (key === KEYS.lastView) {
          if (VIEWS.includes(value)) localStorage.setItem(key, value);
          return;
        }
        localStorage.setItem(key, JSON.stringify(value));
        restored++;
      });
      if (!restored) throw new Error('Respaldo vacío');
      return restored;
    }

    if (payload.config && payload.config.currencies) {
      const { app, exportedAt, lastCacheUpdate, ...rest } = payload;
      localStorage.setItem(KEYS.fx, JSON.stringify({ ...rest, lastUpdate: payload.lastUpdate || lastCacheUpdate || null }));
      return 1;
    }

    throw new Error('Formato inválido');
  }

  function importBackupFile(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('Sin archivo'));
      const reader = new FileReader();
      reader.onload = () => {
        try { resolve(applyBackup(JSON.parse(reader.result))); }
        catch (err) { reject(err); }
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsText(file);
    });
  }

  /* ------------------------------------------------------------------------
     Formato numérico y horario (es-AR, 24 h)
     ------------------------------------------------------------------------ */
  function fmtNum(n, decimals = 2, minDecimals = decimals) {
    if (!isFinite(n)) return '—';
    return new Intl.NumberFormat(LOCALE, { minimumFractionDigits: minDecimals, maximumFractionDigits: decimals }).format(n);
  }

  // Interpreta "1.250,50", "1250.5" o "1250,5" como número.
  function parseNum(raw) {
    if (raw == null) return NaN;
    let s = String(raw).trim().replace(/\s/g, '');
    if (!s) return NaN;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
    return parseFloat(s);
  }

  const partsCache = new Map();
  function zonedFormatter(tz) {
    if (!partsCache.has(tz)) {
      partsCache.set(tz, new Intl.DateTimeFormat('en-US', {
        timeZone: tz, hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
      }));
    }
    return partsCache.get(tz);
  }

  // Componentes de fecha/hora de un instante en la zona IANA indicada.
  function zonedParts(tz, date = new Date()) {
    const out = {};
    zonedFormatter(tz).formatToParts(date).forEach((p) => {
      if (p.type !== 'literal') out[p.type] = parseInt(p.value, 10);
    });
    if (out.hour === 24) out.hour = 0;
    return out;
  }

  // Desfase UTC en minutos de la zona para ese instante (+180 = UTC+3).
  function tzOffsetMin(tz, date = new Date()) {
    const p = zonedParts(tz, date);
    const asUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const base = Math.floor(date.getTime() / 1000) * 1000;
    return Math.round((asUTC - base) / 60000);
  }

  // Instante UTC que corresponde a una fecha/hora de pared en la zona dada.
  function zonedToDate(tz, year, month, day, hour, minute) {
    const guess = Date.UTC(year, month - 1, day, hour, minute);
    let off = tzOffsetMin(tz, new Date(guess));
    let t = guess - off * 60000;
    const off2 = tzOffsetMin(tz, new Date(t));
    if (off2 !== off) t = guess - off2 * 60000;
    return new Date(t);
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function fmtOffset(min) {
    const sign = min < 0 ? '−' : '+';
    const a = Math.abs(min);
    const h = Math.floor(a / 60);
    const m = a % 60;
    return 'UTC' + sign + h + (m ? ':' + pad2(m) : '');
  }

  function fmtDiffHours(min) {
    if (min === 0) return 'Misma hora';
    const sign = min < 0 ? '−' : '+';
    const a = Math.abs(min);
    const h = Math.floor(a / 60);
    const m = a % 60;
    return sign + (h ? h + 'h' : '') + (m ? (h ? ' ' : '') + m + 'm' : '');
  }

  // Normaliza "9", "930", "2130", "21:3" a HH:mm (24 h). null si no es válida.
  function normalizeTime(raw) {
    const s = String(raw || '').trim();
    let h, m;
    let match;
    if ((match = s.match(/^(\d{1,2})[:.h ]?(\d{0,2})$/))) {
      if (!s.includes(':') && !/[.h ]/.test(s) && s.length >= 3) {
        h = parseInt(s.slice(0, s.length - 2), 10);
        m = parseInt(s.slice(-2), 10);
      } else {
        h = parseInt(match[1], 10);
        m = match[2] ? parseInt(match[2].padEnd(2, '0'), 10) : 0;
      }
    } else {
      return null;
    }
    if (h > 23 || m > 59) return null;
    return pad2(h) + ':' + pad2(m);
  }

  // Campo de hora en texto con formato 24 h garantizado (el input nativo sigue el locale del SO).
  // Normaliza en "change" antes que los listeners de la vista, que se registran después.
  function bindTimeInput(input) {
    let lastValid = normalizeTime(input.value) || '00:00';
    input.value = lastValid;
    input.addEventListener('focus', () => input.select());
    input.addEventListener('input', () => {
      let v = input.value.replace(/[^\d:]/g, '');
      if (/^\d{4}$/.test(v)) v = v.slice(0, 2) + ':' + v.slice(2);
      input.value = v.slice(0, 5);
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
    input.addEventListener('change', () => {
      const t = normalizeTime(input.value);
      if (t) {
        lastValid = t;
        input.value = t;
      } else {
        input.value = lastValid;
        toast('Hora inválida · usá formato 24 h (HH:mm)', 'warn');
      }
    });
    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    Object.defineProperty(input, 'value', {
      get() { return desc.get.call(this); },
      set(v) { desc.set.call(this, v); const t = normalizeTime(v); if (t) lastValid = t; }
    });
  }

  function localTz() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; }
    catch (_) { return 'UTC'; }
  }

  function isValidTz(tz) {
    try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; }
    catch (_) { return false; }
  }

  /* ------------------------------------------------------------------------
     Ciudades: lista curada offline (con coordenadas para inferir zonas)
     ------------------------------------------------------------------------ */
  const CITIES = [
    // América
    { name: 'Buenos Aires', tz: 'America/Argentina/Buenos_Aires', country: 'AR', lat: -34.6, lon: -58.4 },
    { name: 'Córdoba', tz: 'America/Argentina/Cordoba', country: 'AR', lat: -31.4, lon: -64.2 },
    { name: 'Mendoza', tz: 'America/Argentina/Mendoza', country: 'AR', lat: -32.9, lon: -68.8 },
    { name: 'Ushuaia', tz: 'America/Argentina/Ushuaia', country: 'AR', lat: -54.8, lon: -68.3 },
    { name: 'Montevideo', tz: 'America/Montevideo', country: 'UY', lat: -34.9, lon: -56.2 },
    { name: 'Santiago', tz: 'America/Santiago', country: 'CL', lat: -33.4, lon: -70.7 },
    { name: 'Asunción', tz: 'America/Asuncion', country: 'PY', lat: -25.3, lon: -57.6 },
    { name: 'La Paz', tz: 'America/La_Paz', country: 'BO', lat: -16.5, lon: -68.1 },
    { name: 'Lima', tz: 'America/Lima', country: 'PE', lat: -12.0, lon: -77.0 },
    { name: 'Bogotá', tz: 'America/Bogota', country: 'CO', lat: 4.7, lon: -74.1 },
    { name: 'Quito', tz: 'America/Guayaquil', country: 'EC', lat: -0.2, lon: -78.5 },
    { name: 'Caracas', tz: 'America/Caracas', country: 'VE', lat: 10.5, lon: -66.9 },
    { name: 'São Paulo', tz: 'America/Sao_Paulo', country: 'BR', lat: -23.5, lon: -46.6 },
    { name: 'Río de Janeiro', tz: 'America/Sao_Paulo', country: 'BR', lat: -22.9, lon: -43.2 },
    { name: 'Florianópolis', tz: 'America/Sao_Paulo', country: 'BR', lat: -27.6, lon: -48.5 },
    { name: 'Manaos', tz: 'America/Manaus', country: 'BR', lat: -3.1, lon: -60.0 },
    { name: 'Panamá', tz: 'America/Panama', country: 'PA', lat: 9.0, lon: -79.5 },
    { name: 'San José', tz: 'America/Costa_Rica', country: 'CR', lat: 9.9, lon: -84.1 },
    { name: 'Cancún', tz: 'America/Cancun', country: 'MX', lat: 21.2, lon: -86.8 },
    { name: 'Ciudad de México', tz: 'America/Mexico_City', country: 'MX', lat: 19.4, lon: -99.1 },
    { name: 'La Habana', tz: 'America/Havana', country: 'CU', lat: 23.1, lon: -82.4 },
    { name: 'Punta Cana', tz: 'America/Santo_Domingo', country: 'DO', lat: 18.6, lon: -68.4 },
    { name: 'Miami', tz: 'America/New_York', country: 'US', lat: 25.8, lon: -80.2 },
    { name: 'Nueva York', tz: 'America/New_York', country: 'US', lat: 40.7, lon: -74.0 },
    { name: 'Toronto', tz: 'America/Toronto', country: 'CA', lat: 43.7, lon: -79.4 },
    { name: 'Chicago', tz: 'America/Chicago', country: 'US', lat: 41.9, lon: -87.6 },
    { name: 'Denver', tz: 'America/Denver', country: 'US', lat: 39.7, lon: -105.0 },
    { name: 'Phoenix', tz: 'America/Phoenix', country: 'US', lat: 33.4, lon: -112.1 },
    { name: 'Los Ángeles', tz: 'America/Los_Angeles', country: 'US', lat: 34.1, lon: -118.2 },
    { name: 'San Francisco', tz: 'America/Los_Angeles', country: 'US', lat: 37.8, lon: -122.4 },
    { name: 'Vancouver', tz: 'America/Vancouver', country: 'CA', lat: 49.3, lon: -123.1 },
    { name: 'Anchorage', tz: 'America/Anchorage', country: 'US', lat: 61.2, lon: -149.9 },
    { name: 'Honolulu', tz: 'Pacific/Honolulu', country: 'US', lat: 21.3, lon: -157.9 },
    // Europa
    { name: 'Londres', tz: 'Europe/London', country: 'GB', lat: 51.5, lon: -0.1 },
    { name: 'Dublín', tz: 'Europe/Dublin', country: 'IE', lat: 53.3, lon: -6.3 },
    { name: 'Lisboa', tz: 'Europe/Lisbon', country: 'PT', lat: 38.7, lon: -9.1 },
    { name: 'Madrid', tz: 'Europe/Madrid', country: 'ES', lat: 40.4, lon: -3.7 },
    { name: 'Barcelona', tz: 'Europe/Madrid', country: 'ES', lat: 41.4, lon: 2.2 },
    { name: 'Islas Canarias', tz: 'Atlantic/Canary', country: 'ES', lat: 28.1, lon: -15.4 },
    { name: 'París', tz: 'Europe/Paris', country: 'FR', lat: 48.9, lon: 2.4 },
    { name: 'Ámsterdam', tz: 'Europe/Amsterdam', country: 'NL', lat: 52.4, lon: 4.9 },
    { name: 'Bruselas', tz: 'Europe/Brussels', country: 'BE', lat: 50.8, lon: 4.4 },
    { name: 'Berlín', tz: 'Europe/Berlin', country: 'DE', lat: 52.5, lon: 13.4 },
    { name: 'Múnich', tz: 'Europe/Berlin', country: 'DE', lat: 48.1, lon: 11.6 },
    { name: 'Zúrich', tz: 'Europe/Zurich', country: 'CH', lat: 47.4, lon: 8.5 },
    { name: 'Roma', tz: 'Europe/Rome', country: 'IT', lat: 41.9, lon: 12.5 },
    { name: 'Milán', tz: 'Europe/Rome', country: 'IT', lat: 45.5, lon: 9.2 },
    { name: 'Viena', tz: 'Europe/Vienna', country: 'AT', lat: 48.2, lon: 16.4 },
    { name: 'Praga', tz: 'Europe/Prague', country: 'CZ', lat: 50.1, lon: 14.4 },
    { name: 'Varsovia', tz: 'Europe/Warsaw', country: 'PL', lat: 52.2, lon: 21.0 },
    { name: 'Copenhague', tz: 'Europe/Copenhagen', country: 'DK', lat: 55.7, lon: 12.6 },
    { name: 'Estocolmo', tz: 'Europe/Stockholm', country: 'SE', lat: 59.3, lon: 18.1 },
    { name: 'Oslo', tz: 'Europe/Oslo', country: 'NO', lat: 59.9, lon: 10.8 },
    { name: 'Helsinki', tz: 'Europe/Helsinki', country: 'FI', lat: 60.2, lon: 24.9 },
    { name: 'Atenas', tz: 'Europe/Athens', country: 'GR', lat: 38.0, lon: 23.7 },
    { name: 'Estambul', tz: 'Europe/Istanbul', country: 'TR', lat: 41.0, lon: 29.0 },
    { name: 'Moscú', tz: 'Europe/Moscow', country: 'RU', lat: 55.8, lon: 37.6 },
    // África y Medio Oriente
    { name: 'Marrakech', tz: 'Africa/Casablanca', country: 'MA', lat: 31.6, lon: -8.0 },
    { name: 'El Cairo', tz: 'Africa/Cairo', country: 'EG', lat: 30.0, lon: 31.2 },
    { name: 'Nairobi', tz: 'Africa/Nairobi', country: 'KE', lat: -1.3, lon: 36.8 },
    { name: 'Lagos', tz: 'Africa/Lagos', country: 'NG', lat: 6.5, lon: 3.4 },
    { name: 'Ciudad del Cabo', tz: 'Africa/Johannesburg', country: 'ZA', lat: -33.9, lon: 18.4 },
    { name: 'Tel Aviv', tz: 'Asia/Jerusalem', country: 'IL', lat: 32.1, lon: 34.8 },
    { name: 'Dubái', tz: 'Asia/Dubai', country: 'AE', lat: 25.2, lon: 55.3 },
    { name: 'Doha', tz: 'Asia/Qatar', country: 'QA', lat: 25.3, lon: 51.5 },
    // Asia y Oceanía
    { name: 'Delhi', tz: 'Asia/Kolkata', country: 'IN', lat: 28.6, lon: 77.2 },
    { name: 'Mumbai', tz: 'Asia/Kolkata', country: 'IN', lat: 19.1, lon: 72.9 },
    { name: 'Katmandú', tz: 'Asia/Kathmandu', country: 'NP', lat: 27.7, lon: 85.3 },
    { name: 'Timbu', tz: 'Asia/Thimphu', country: 'BT', lat: 27.5, lon: 89.6 },
    { name: 'Bangkok', tz: 'Asia/Bangkok', country: 'TH', lat: 13.8, lon: 100.5 },
    { name: 'Ho Chi Minh', tz: 'Asia/Ho_Chi_Minh', country: 'VN', lat: 10.8, lon: 106.7 },
    { name: 'Singapur', tz: 'Asia/Singapore', country: 'SG', lat: 1.3, lon: 103.8 },
    { name: 'Bali', tz: 'Asia/Makassar', country: 'ID', lat: -8.7, lon: 115.2 },
    { name: 'Hong Kong', tz: 'Asia/Hong_Kong', country: 'HK', lat: 22.3, lon: 114.2 },
    { name: 'Shanghái', tz: 'Asia/Shanghai', country: 'CN', lat: 31.2, lon: 121.5 },
    { name: 'Pekín', tz: 'Asia/Shanghai', country: 'CN', lat: 39.9, lon: 116.4 },
    { name: 'Seúl', tz: 'Asia/Seoul', country: 'KR', lat: 37.6, lon: 127.0 },
    { name: 'Tokio', tz: 'Asia/Tokyo', country: 'JP', lat: 35.7, lon: 139.7 },
    { name: 'Perth', tz: 'Australia/Perth', country: 'AU', lat: -31.95, lon: 115.9 },
    { name: 'Sídney', tz: 'Australia/Sydney', country: 'AU', lat: -33.9, lon: 151.2 },
    { name: 'Melbourne', tz: 'Australia/Melbourne', country: 'AU', lat: -37.8, lon: 145.0 },
    { name: 'Auckland', tz: 'Pacific/Auckland', country: 'NZ', lat: -36.8, lon: 174.8 },
    // Referencia
    { name: 'UTC', tz: 'UTC', country: '—', lat: null, lon: null }
  ].filter((c) => isValidTz(c.tz));

  function normalize(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  }

  let regionNames = null;
  try { regionNames = new Intl.DisplayNames(['es'], { type: 'region' }); } catch (_) {}
  function countryName(code) {
    if (!regionNames || !/^[A-Z]{2}$/.test(code || '')) return '';
    try { return regionNames.of(code) || ''; } catch (_) { return ''; }
  }

  function cityCache() {
    const arr = load(KEYS.cityCache, []);
    return Array.isArray(arr) ? arr.filter((c) => c && c.name && c.tz && isValidTz(c.tz)) : [];
  }

  function addToCityCache(city) {
    const arr = cityCache();
    const id = normalize(city.name) + '|' + city.tz;
    if (arr.some((c) => normalize(c.name) + '|' + c.tz === id)) return;
    arr.unshift({ name: city.name, tz: city.tz, country: city.country || '' });
    save(KEYS.cityCache, arr.slice(0, 80));
  }

  function searchOffline(query, limit = 8) {
    const q = normalize(query);
    if (!q) return CITIES.slice(0, limit);
    const pool = [...CITIES, ...cityCache()];
    const seen = new Set();
    const scored = [];
    pool.forEach((c) => {
      const id = normalize(c.name) + '|' + c.tz;
      if (seen.has(id)) return;
      const name = normalize(c.name);
      const extra = normalize(c.country + ' ' + countryName(c.country) + ' ' + c.tz.replace(/[_/]/g, ' '));
      let score = -1;
      if (name.startsWith(q)) score = 0;
      else if (name.includes(q)) score = 1;
      else if (extra.includes(q)) score = 2;
      if (score < 0) return;
      seen.add(id);
      scored.push({ c, score });
    });
    scored.sort((a, b) => a.score - b.score || a.c.name.localeCompare(b.c.name, 'es'));
    return scored.slice(0, limit).map((s) => s.c);
  }

  // Sin API de husos: toma la ciudad curada más cercana o, si está lejos,
  // aproxima por longitud con una zona Etc/GMT (signo invertido por norma IANA).
  function guessTzFromCoords(lat, lon) {
    const rad = Math.PI / 180;
    let best = null;
    let bestKm = Infinity;
    CITIES.forEach((c) => {
      if (c.lat == null) return;
      const dLat = (c.lat - lat) * rad;
      const dLon = (c.lon - lon) * rad;
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat * rad) * Math.cos(c.lat * rad) * Math.sin(dLon / 2) ** 2;
      const km = 12742 * Math.asin(Math.sqrt(h));
      if (km < bestKm) { bestKm = km; best = c; }
    });
    if (best && bestKm < 700) return { tz: best.tz, approx: bestKm > 250 };
    const hours = Math.max(-12, Math.min(14, Math.round(lon / 15)));
    const tz = hours === 0 ? 'Etc/UTC' : 'Etc/GMT' + (hours > 0 ? '-' : '+') + Math.abs(hours);
    return { tz, approx: true };
  }

  let lastOnlineCall = 0;
  async function searchOnline(query, signal) {
    const wait = Math.max(0, 1100 - (Date.now() - lastOnlineCall));
    if (wait) await new Promise((r) => setTimeout(r, wait));
    if (signal && signal.aborted) return [];
    lastOnlineCall = Date.now();
    const url = 'https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=6&accept-language=es&q=' + encodeURIComponent(query);
    const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const out = [];
    const seen = new Set();
    data.forEach((item) => {
      const lat = parseFloat(item.lat);
      const lon = parseFloat(item.lon);
      if (!isFinite(lat) || !isFinite(lon)) return;
      const addr = item.address || {};
      const name = addr.city || addr.town || addr.village || addr.municipality || addr.state ||
        (item.display_name || '').split(',')[0].trim();
      const country = (addr.country_code || '').toUpperCase() || addr.country || '';
      const { tz, approx } = guessTzFromCoords(lat, lon);
      const id = normalize(name) + '|' + tz;
      if (!name || seen.has(id)) return;
      seen.add(id);
      out.push({ name, tz, country, approx, online: true });
    });
    return out;
  }

  /* ------------------------------------------------------------------------
     Componente: buscador híbrido de ciudades
     attachCitySearch(input, { onSelect(city) })
     ------------------------------------------------------------------------ */
  function attachCitySearch(input, { onSelect, clearOnSelect = false } = {}) {
    const wrap = input.closest('.city-search') || input.parentElement;
    const dd = document.createElement('div');
    dd.className = 'city-dropdown';
    dd.setAttribute('role', 'listbox');
    wrap.appendChild(dd);
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-expanded', 'false');

    let items = [];
    let focusIdx = -1;
    let debounce = null;
    let controller = null;

    function close() {
      dd.classList.remove('open');
      input.setAttribute('aria-expanded', 'false');
      focusIdx = -1;
    }

    function render(list, status) {
      items = list;
      dd.textContent = '';
      list.forEach((c, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'city-option' + (i === focusIdx ? ' focused' : '');
        btn.setAttribute('role', 'option');
        const left = document.createElement('span');
        left.textContent = c.name;
        const meta = document.createElement('span');
        meta.className = 'city-meta mono';
        const off = fmtOffset(tzOffsetMin(c.tz));
        meta.textContent = [c.country, off, c.approx ? 'aprox.' : '', c.online ? 'web' : ''].filter(Boolean).join(' · ');
        btn.append(left, meta);
        btn.addEventListener('mousedown', (e) => e.preventDefault());
        btn.addEventListener('click', () => choose(i));
        dd.appendChild(btn);
      });
      if (status) {
        const s = document.createElement('div');
        s.className = 'city-status';
        s.textContent = status;
        dd.appendChild(s);
      }
      const open = list.length > 0 || !!status;
      dd.classList.toggle('open', open);
      input.setAttribute('aria-expanded', String(open));
    }

    function choose(i) {
      const c = items[i];
      if (!c) return;
      if (c.online) addToCityCache(c);
      close();
      input.value = clearOnSelect ? '' : c.name;
      if (onSelect) onSelect({ name: c.name, tz: c.tz, country: c.country || '' });
    }

    function run() {
      const q = input.value;
      const local = searchOffline(q);
      focusIdx = local.length ? 0 : -1;
      if (controller) controller.abort();
      const wantsOnline = normalize(q).length >= 3 && local.length < 3;
      if (!wantsOnline) return render(local);
      if (!navigator.onLine) return render(local, local.length ? '' : 'Sin conexión · solo lista offline');
      render(local, 'Buscando en OpenStreetMap…');
      controller = new AbortController();
      const ctrl = controller;
      searchOnline(q, ctrl.signal)
        .then((remote) => {
          if (ctrl.signal.aborted || input.value !== q) return;
          const ids = new Set(local.map((c) => normalize(c.name) + '|' + c.tz));
          const merged = [...local, ...remote.filter((c) => !ids.has(normalize(c.name) + '|' + c.tz))];
          render(merged, merged.length ? '' : 'Sin resultados');
        })
        .catch((err) => {
          if (err && err.name === 'AbortError') return;
          render(local, local.length ? '' : 'No se pudo consultar el buscador online');
        });
    }

    input.addEventListener('focus', () => { input.select(); run(); });
    input.addEventListener('input', () => {
      clearTimeout(debounce);
      const quick = searchOffline(input.value);
      focusIdx = quick.length ? 0 : -1;
      render(quick);
      debounce = setTimeout(run, 380);
    });
    input.addEventListener('blur', () => setTimeout(close, 120));
    input.addEventListener('keydown', (e) => {
      if (!dd.classList.contains('open')) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = items.length;
        if (!n) return;
        focusIdx = (focusIdx + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
        [...dd.querySelectorAll('.city-option')].forEach((el, i) => el.classList.toggle('focused', i === focusIdx));
        const f = dd.querySelectorAll('.city-option')[focusIdx];
        if (f) f.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        choose(focusIdx >= 0 ? focusIdx : 0);
      } else if (e.key === 'Escape') {
        close();
      }
    });

    return { close };
  }

  function cityFromTz(tz) {
    return CITIES.find((c) => c.tz === tz) || null;
  }

  function tzLabel(tz) {
    const last = tz.split('/').pop().replace(/_/g, ' ');
    return last || tz;
  }

  /* ------------------------------------------------------------------------
     Arranque común
     ------------------------------------------------------------------------ */
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', registerView);
  } else {
    registerView();
  }
  window.addEventListener('load', registerServiceWorker);

  window.Compendio = {
    LOCALE, VIEWS, KEYS, CITIES,
    load, save,
    toast, confirm: confirmToast,
    exportBackup, importBackupFile, collectBackup,
    fmtNum, parseNum, pad2,
    zonedParts, tzOffsetMin, zonedToDate, fmtOffset, fmtDiffHours, localTz, isValidTz,
    normalizeTime, bindTimeInput,
    searchOffline, attachCitySearch, cityFromTz, tzLabel
  };
})();
