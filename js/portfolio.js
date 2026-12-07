/* Local watchlist and portfolio. Everything stays on the device. */

const WATCH_KEY = "stocker.watch.v1";
const HOLD_KEY = "stocker.holdings.v1";

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota or private mode */
  }
}

export function watchlist() {
  const v = read(WATCH_KEY, []);
  return Array.isArray(v) ? v : [];
}

export function isWatched(symbol) {
  return watchlist().includes(symbol);
}

export function toggleWatch(symbol) {
  const list = watchlist();
  const i = list.indexOf(symbol);
  if (i >= 0) list.splice(i, 1);
  else list.unshift(symbol);
  write(WATCH_KEY, list.slice(0, 60));
  return i < 0;
}

export function holdings() {
  const v = read(HOLD_KEY, {});
  return v && typeof v === "object" ? v : {};
}

export function setHolding(symbol, qty, avg) {
  const h = holdings();
  const q = Number(qty);
  const a = Number(avg);
  if (!symbol || !Number.isFinite(q) || q <= 0) {
    delete h[symbol];
  } else {
    h[symbol] = { qty: q, avg: Number.isFinite(a) && a > 0 ? a : null };
  }
  write(HOLD_KEY, h);
}

export function removeHolding(symbol) {
  const h = holdings();
  delete h[symbol];
  write(HOLD_KEY, h);
}

export function portfolioStats(ctx) {
  const h = holdings();
  let value = 0;
  let cost = 0;
  const rows = [];
  for (const [symbol, pos] of Object.entries(h)) {
    const s = ctx.bySymbol[symbol];
    if (!s?.price) continue;
    const mv = s.price * pos.qty;
    const cb = pos.avg ? pos.avg * pos.qty : null;
    value += mv;
    if (cb) cost += cb;
    rows.push({
      symbol,
      stock: s,
      qty: pos.qty,
      avg: pos.avg,
      value: mv,
      cost: cb,
      pnl: cb ? mv - cb : null,
      pnlPct: cb ? (mv / cb - 1) * 100 : null,
    });
  }
  rows.sort((a, b) => b.value - a.value);
  return { rows, value, cost, pnl: cost ? value - cost : null, pnlPct: cost ? (value / cost - 1) * 100 : null };
}
