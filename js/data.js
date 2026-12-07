/* Data layer: loads the snapshot, builds the derived market context,
   and exposes an optional live-quote refresh. */

import { mean, median, sma, stdev, pctChange, isNum, groupBy, ordinal } from "./util.js";

const SNAPSHOT_URL = "data/snapshot.json";
const LIVE_URL = "https://raw.githubusercontent.com/Shubhamnpk/yonepse/main/data/nepse_data.json";
const LIVE_KEY = "stocker.live.v1";

export const state = {
  data: null,
  ctx: null,
  live: null,
};

export async function loadData({ silent = false } = {}) {
  const res = await fetch(SNAPSHOT_URL, { cache: "no-store" });
  if (!res.ok) throw new Error(`snapshot ${res.status}`);
  const data = await res.json();
  state.data = data;
  state.ctx = buildContext(data);
  if (!silent) applyCachedLive();
  return state.ctx;
}

export async function refreshLive() {
  const res = await fetch(LIVE_URL, { cache: "no-store" });
  if (!res.ok) throw new Error(`live ${res.status}`);
  const rows = await res.json();
  if (!Array.isArray(rows) || !rows.length) throw new Error("live payload empty");
  const quotes = {};
  for (const r of rows) {
    if (!r.symbol || !isNum(Number(r.ltp))) continue;
    quotes[r.symbol] = {
      price: Number(r.ltp),
      changePct: Number(r.percent_change ?? 0),
      volume: r.volume,
      turnover: r.turnover,
    };
  }
  const payload = { at: new Date().toISOString(), quotes };
  localStorage.setItem(LIVE_KEY, JSON.stringify(payload));
  state.live = payload;
  mergeLive(payload);
  return payload;
}

function applyCachedLive() {
  try {
    const raw = localStorage.getItem(LIVE_KEY);
    if (!raw) return;
    const payload = JSON.parse(raw);
    if (!payload?.quotes) return;
    state.live = payload;
    mergeLive(payload);
  } catch {
    /* ignore corrupt cache */
  }
}

function mergeLive(payload) {
  if (!state.ctx) return;
  const map = state.ctx.bySymbol;
  let n = 0;
  for (const [symbol, q] of Object.entries(payload.quotes)) {
    const s = map[symbol];
    if (!s) continue;
    s.price = q.price;
    if (isNum(q.changePct)) s.changePct = q.changePct;
    if (isNum(q.volume)) s.volume = q.volume;
    if (isNum(q.turnover)) s.turnover = q.turnover;
    s.isLive = true;
    n++;
  }
  state.ctx.liveAt = payload.at;
  state.ctx.liveCount = n;
  state.ctx.breadth = computeBreadth(state.ctx.stocks);
}

/* ------------------------------------------------------------------ */

function buildContext(data) {
  const stocks = (data.stocks || []).map((s) => ({ ...s }));
  const bySymbol = Object.fromEntries(stocks.map((s) => [s.symbol, s]));
  const idx = data.index || { dates: [], close: [], turnover: [], sectors: {} };
  const closes = idx.close.filter(isNum);
  const latest = closes.at(-1) ?? null;
  const prev = closes.at(-2) ?? null;
  const turnover = idx.turnover.filter(isNum);

  const sma20 = sma(closes, 20);
  const sma50 = sma(closes, 50);
  const sma100 = sma(closes, 100);
  const sma200 = sma(closes, 200);

  const rets = (n) => {
    const out = [];
    for (let i = Math.max(1, closes.length - n); i < closes.length; i++) {
      if (closes[i - 1]) out.push(closes[i] / closes[i - 1] - 1);
    }
    return out;
  };
  const vol20 = stdev(rets(21)) * Math.sqrt(252) * 100;
  const vol60 = stdev(rets(61)) * Math.sqrt(252) * 100;
  const vol250 = stdev(rets(251)) * Math.sqrt(252) * 100;

  // rolling 20d vol history for percentile
  const volHist = [];
  const dailyRets = rets(closes.length);
  for (let i = 20; i < dailyRets.length; i++) {
    volHist.push(stdev(dailyRets.slice(i - 20, i)) * Math.sqrt(252) * 100);
  }

  const sectorStats = data.sectorStats || {};
  const sectors = Object.keys(idx.sectors || {}).map((label) => {
    const series = idx.sectors[label] || [];
    const vals = series.map((r) => r[1]);
    const last = vals.at(-1);
    const d1 = vals.length > 1 ? (last / vals.at(-2) - 1) * 100 : null;
    const m1 = pctChange(vals, 21);
    const m3 = pctChange(vals, 63);
    const y1 = pctChange(vals, 250);
    const list = stocks.filter((s) => s.sector === label);
    const pcts = list.map((s) => s.changePct).filter(isNum);
    return {
      label,
      level: last,
      d1,
      m1,
      m3,
      y1,
      count: list.length,
      stats: sectorStats[label] || {},
      todayPct: pcts.length ? mean(pcts) : d1,
      cap: list.reduce((a, s) => a + (s.marketCap || 0), 0),
      avgPe: median(list.map((s) => s.pe).filter((v) => isNum(v) && v > 0 && v < 120)),
      avgYield: median(list.map((s) => s.divYield).filter((v) => isNum(v) && v > 0)),
    };
  });

  const breadth = computeBreadth(stocks);

  const marketCap = stocks.reduce((a, s) => a + (s.marketCap || 0), 0);
  const peList = stocks.map((s) => s.pe).filter((v) => isNum(v) && v > 0 && v < 120);
  const marketPe = peList.length ? median(peList) : null;

  const turnover20 = turnover.length ? mean(turnover.slice(-20)) : null;
  const lastTurnover = turnover.at(-1) ?? null;

  const ranks = buildRanks(stocks);
  const sectorMedians = buildSectorMedians(stocks);

  const ctx = {
    data,
    meta: data.meta || {},
    stocks,
    bySymbol,
    index: idx,
    seasonality: data.seasonality || null,
    methodology: data.methodology || {},
    macro: data.macro?.items || [],
    macroAsOf: data.macro?.asOf || null,
    latest,
    prev,
    change: latest && prev ? latest - prev : null,
    changePct: latest && prev ? (latest / prev - 1) * 100 : null,
    high52: Math.max(...closes.slice(-250)),
    low52: Math.min(...closes.slice(-250)),
    sma20,
    sma50,
    sma100,
    sma200,
    vol20,
    vol60,
    vol250,
    volPercentile: volHist.length ? (volHist.filter((v) => v < vol20).length / volHist.length) * 100 : null,
    turnover,
    turnover20,
    lastTurnover,
    turnoverRatio: lastTurnover && turnover20 ? lastTurnover / turnover20 : null,
    breadth,
    marketCap,
    marketPe,
    sectors,
    ranks,
    sectorMedians,
    liveAt: null,
    liveCount: 0,
  };

  ctx.regime = computeRegime(ctx);
  ctx.monthly = monthlyReturns(ctx);
  return ctx;
}

function computeBreadth(stocks) {
  let up = 0;
  let down = 0;
  let flat = 0;
  for (const s of stocks) {
    if (!isNum(s.changePct) || s.changePct === 0) flat++;
    else if (s.changePct > 0) up++;
    else down++;
  }
  const total = up + down + flat;
  return { up, down, flat, total, pctUp: total ? (up / total) * 100 : null, adRatio: down ? up / down : null };
}

function buildRanks(stocks) {
  const fields = ["pe", "pb", "m1", "m3", "m6", "m12", "divYield", "roe", "marketCap", "changePct", "earningsYield"];
  const ranks = {};
  for (const f of fields) {
    const vals = stocks
      .map((s) => s[f])
      .filter((v) => isNum(v))
      .sort((a, b) => a - b);
    ranks[f] = (value) => {
      if (!isNum(value) || vals.length < 5) return null;
      let lo = 0;
      let hi = vals.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (vals[mid] < value) lo = mid + 1;
        else hi = mid;
      }
      return (lo / (vals.length - 1)) * 100;
    };
  }
  return ranks;
}

function buildSectorMedians(stocks) {
  const groups = groupBy(stocks, "sector");
  const out = {};
  for (const [sector, list] of Object.entries(groups)) {
    const pick = (f, filter = (v) => isNum(v) && v !== 0) =>
      median(list.map((s) => s[f]).filter(filter));
    out[sector] = {
      pe: pick("pe", (v) => isNum(v) && v > 0 && v < 150),
      pb: pick("pb", (v) => isNum(v) && v > 0),
      roe: pick("roe"),
      divYield: pick("divYield", (v) => isNum(v) && v > 0),
      npl: pick("npl"),
    };
  }
  return out;
}

function computeRegime(ctx) {
  const { latest, sma20, sma50, sma200, breadth, turnoverRatio, volPercentile } = ctx;
  let score = 50;
  const signals = [];

  if (latest && sma50) {
    const above = latest > sma50;
    score += above ? 12 : -12;
    signals.push({
      key: "trend",
      label: "Trend",
      value: above ? "Above 50-DMA" : "Below 50-DMA",
      positive: above,
      weight: 25,
    });
  }
  if (latest && sma200) {
    const above = latest > sma200;
    score += above ? 8 : -8;
    signals.push({
      key: "longtrend",
      label: "Long trend",
      value: above ? "Above 200-DMA" : "Below 200-DMA",
      positive: above,
      weight: 15,
    });
  }
  if (isNum(breadth.pctUp)) {
    const p = breadth.pctUp;
    score += (p - 50) * 0.3;
    signals.push({
      key: "breadth",
      label: "Breadth",
      value: `${breadth.up} up / ${breadth.down} down`,
      positive: p > 50,
      weight: 25,
      detail: `${p.toFixed(0)}% of stocks advanced`,
    });
  }
  if (isNum(turnoverRatio)) {
    const strong = turnoverRatio > 1.1;
    score += strong ? 6 : turnoverRatio < 0.75 ? -8 : 0;
    signals.push({
      key: "turnover",
      label: "Participation",
      value: `${turnoverRatio.toFixed(2)}x 20-day avg`,
      positive: strong,
      weight: 15,
    });
  }
  if (isNum(volPercentile)) {
    const calm = volPercentile < 55;
    score += calm ? 4 : -6;
    signals.push({
      key: "vol",
      label: "Volatility",
      value: `${ordinal(volPercentile)} percentile`,
      positive: calm,
      weight: 10,
    });
  }

  score = Math.max(0, Math.min(100, score));
  let label = "Neutral";
  let tone = "flat";
  if (score >= 63) {
    label = "Risk-on";
    tone = "up";
  } else if (score <= 37) {
    label = "Risk-off";
    tone = "down";
  }
  return { score, label, tone, signals };
}

/** Monthly returns from the daily index series, grouped by AD year. */
function monthlyReturns(ctx) {
  const { dates, close } = ctx.index;
  const byMonth = {};
  for (let i = 0; i < dates.length; i++) {
    const key = dates[i].slice(0, 7);
    byMonth[key] = close[i];
  }
  const keys = Object.keys(byMonth).sort();
  const years = {};
  let prev = null;
  for (const key of keys) {
    const [y, m] = key.split("-").map(Number);
    const val = byMonth[key];
    if (prev && prev.val) {
      const ret = (val / prev.val - 1) * 100;
      if (!years[y]) years[y] = Array(12).fill(null);
      years[y][m - 1] = Math.round(ret * 100) / 100;
    }
    prev = { val, y, m };
  }
  return years;
}

/* ------------------------- selectors ------------------------- */

export function stocksBySector(sector) {
  return state.ctx.stocks.filter((s) => s.sector === sector);
}

export function latestDate() {
  return state.data?.index?.dates?.at(-1) || null;
}

export function indexSeries(days) {
  const { dates, close } = state.ctx.index;
  const n = days ? Math.min(days, close.length) : close.length;
  return { dates: dates.slice(-n), close: close.slice(-n) };
}

export function topMovers(n = 5) {
  const list = state.ctx.stocks.filter((s) => isNum(s.changePct) && s.price > 10);
  const sorted = [...list].sort((a, b) => b.changePct - a.changePct);
  return { gainers: sorted.slice(0, n), losers: sorted.slice(-n).reverse() };
}
