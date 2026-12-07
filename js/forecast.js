/* Probabilistic forecasting and the index timing backtest.
   Deliberately conservative: drift is shrunk hard, bands come from the
   empirical distribution, and every result is compared with buy-and-hold. */

import { clamp, isNum, mean, median, quantile, stdev, sma } from "./util.js";

function dailyReturns(closes) {
  const out = [];
  for (let i = 1; i < closes.length; i++) {
    if (closes[i - 1] > 0) out.push(closes[i] / closes[i - 1] - 1);
  }
  return out;
}

function rollingReturns(rets, h) {
  const out = [];
  for (let i = 0; i + h <= rets.length; i++) {
    let acc = 1;
    for (let j = 0; j < h; j++) acc *= 1 + rets[i + j];
    out.push(acc - 1);
  }
  return out;
}

export function horizonForecast(ctx, days) {
  const closes = ctx.index.close.filter(isNum);
  if (closes.length < 260) return null;
  const last = closes.at(-1);
  const rets = dailyReturns(closes);
  const hRets = rollingReturns(rets, days).sort((a, b) => a - b);
  if (hRets.length < 60) return null;

  const histVol = stdev(rets) * Math.sqrt(252) * 100;
  const recent = stdev(rets.slice(-21)) * Math.sqrt(252) * 100;
  const vol60 = stdev(rets.slice(-61)) * Math.sqrt(252) * 100;
  const volScale = clamp(((recent * 0.3 + vol60 * 0.7) || histVol) / (histVol || 1), 0.55, 2.1);

  // drift: 20/60/120-day momentum, heavily shrunk
  const m20 = last / closes.at(-21) - 1;
  const m60 = last / closes.at(-61) - 1;
  const m120 = last / closes.at(-121) - 1;
  const rawDrift = (m20 * 0.5 + m60 * 0.3 + m120 * 0.2) / 120; // per day
  const trendStrength = isNum(ctx.sma50) ? clamp(Math.abs(last / ctx.sma50 - 1) * 40, 0, 1) : 0.3;
  const shrink = 0.75 - 0.35 * trendStrength;
  const drift = rawDrift * (1 - shrink);

  const q = (p) => quantile(hRets, p);
  const medHist = q(0.5);
  const adj = (v) => (v - medHist) * volScale + drift * days;

  const p10 = last * (1 + adj(q(0.1)));
  const p50 = last * (1 + adj(q(0.5)));
  const p90 = last * (1 + adj(q(0.9)));

  const histUp = hRets.filter((r) => r > 0).length / hRets.length;
  const tilt = ((ctx.regime?.score ?? 50) - 50) * 0.006;
  const probUp = clamp((histUp * 0.65 + 0.35 * 0.5 + tilt) * 100, 22, 78);

  const meanRet = mean(hRets) * 100;
  return {
    days,
    p10,
    p50,
    p90,
    probUp,
    annualVol: vol60,
    volScale,
    histUp: histUp * 100,
    histMean: meanRet,
    driftAnnual: drift * 252 * 100,
    samples: hRets.length,
  };
}

export function horizonLabel(days) {
  if (days <= 25) return "1 month";
  if (days <= 70) return "3 months";
  return "6 months";
}

/* ------------------------------------------------------------------ */
/* Backtest: long when NEPSE closes above its 50-day average, cash otherwise.
   Costs 0.15% per switch (round-trip friction is roughly 0.9-1.1%, but a
   single switch here is one side of an ETF-like index position). */

export function backtest(ctx, { fast = 50, slow = null, cost = 0.0015 } = {}) {
  const { dates, close } = ctx.index;
  if (close.length < 300) return null;

  const startIdx = Math.min(300, Math.floor(close.length * 0.15));
  let equity = 100;
  let bench = 100;
  let peak = 100;
  let maxDD = 0;
  let benchPeak = 100;
  let benchMaxDD = 0;
  let switches = 0;
  let invested = 0;
  let wins = 0;
  let daysCount = 0;
  const series = [];
  const benchSeries = [];
  const labels = [];

  const fastSma = smaSeries(close, fast);
  const slowSma = slow ? smaSeries(close, slow) : null;

  for (let i = startIdx; i < close.length; i++) {
    const signal =
      isNum(fastSma[i]) && (!slowSma || isNum(slowSma[i]))
        ? close[i] > fastSma[i] && (!slowSma || fastSma[i] > slowSma[i])
        : false;

    if (i > startIdx) {
      const r = close[i] / close[i - 1] - 1;
      if (invested) {
        equity *= 1 + r;
        daysCount++;
        if (r > 0) wins++;
      }
      bench *= 1 + r;
      if (signal !== Boolean(invested)) {
        equity *= 1 - cost;
        switches++;
      }
      invested = signal ? 1 : 0;
    } else {
      invested = signal ? 1 : 0;
    }

    peak = Math.max(peak, equity);
    maxDD = Math.min(maxDD, equity / peak - 1);
    benchPeak = Math.max(benchPeak, bench);
    benchMaxDD = Math.min(benchMaxDD, bench / benchPeak - 1);
    series.push(equity);
    benchSeries.push(bench);
    labels.push(dates[i]);
  }

  const years = (close.length - startIdx) / 252;
  const cagr = (Math.pow(equity / 100, 1 / years) - 1) * 100;
  const benchCagr = (Math.pow(bench / 100, 1 / years) - 1) * 100;
  const exposure = daysCount / Math.max(1, close.length - startIdx) * 100;

  return {
    series,
    benchSeries,
    labels,
    stats: {
      cagr,
      total: equity - 100,
      maxDD: maxDD * 100,
      switches,
      exposure,
      winRate: daysCount ? (wins / daysCount) * 100 : null,
      years,
    },
    benchStats: {
      cagr: benchCagr,
      total: bench - 100,
      maxDD: benchMaxDD * 100,
    },
  };
}

function smaSeries(values, n) {
  const out = Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= n) sum -= values[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

/** Monthly-return based scenario for a single stock (used in detail view). */
export function stockScenarios(s, months = 3) {
  const closes = (s.monthlyCloses || []).filter(isNum);
  if (closes.length < 13 || !isNum(s.price)) return null;
  const rets = [];
  for (let i = 1; i < closes.length; i++) {
    if (closes[i - 1] > 0) rets.push(closes[i] / closes[i - 1] - 1);
  }
  if (rets.length < 12) return null;
  const sd = stdev(rets);
  const drift = median(rets) * 0.25;
  const span = sd * Math.sqrt(months);
  return {
    low: s.price * Math.exp(drift * months - 1.2816 * span),
    mid: s.price * Math.exp(drift * months),
    high: s.price * Math.exp(drift * months + 1.2816 * span),
  };
}
