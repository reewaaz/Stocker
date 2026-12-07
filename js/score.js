/* Transparent scoring. Every sub-score is a percentile or a stated formula,
   so the UI can show exactly why a stock ranks where it does. */

import { clamp, isNum, mean, fmt } from "./util.js";

const W_SHORT = { momentum: 30, trend: 20, liquidity: 20, setup: 15, risk: 15 };
const W_LONG = { valuation: 30, quality: 25, dividend: 15, growth: 15, balance: 15 };

function blend(parts, weights) {
  let total = 0;
  let used = 0;
  for (const p of parts) {
    if (!isNum(p.score)) continue;
    const w = weights[p.key] ?? 0;
    total += p.score * w;
    used += w;
  }
  return used ? total / used : null;
}

function part(key, label, score, detail, weight) {
  return { key, label, score: score === null ? null : clamp(score), detail, weight };
}

function rank(ctx, field, value) {
  return ctx.ranks[field]?.(value) ?? null;
}

export function shortScore(s, ctx) {
  const r1 = rank(ctx, "m1", s.m1);
  const r3 = rank(ctx, "m3", s.m3);
  let momentum = null;
  if (isNum(r1) && isNum(r3)) momentum = r1 * 0.4 + r3 * 0.6;
  else if (isNum(r3)) momentum = r3;
  else if (isNum(r1)) momentum = r1;

  const rangePos = isNum(s.rangePos) ? s.rangePos : null;
  const trendScore =
    rangePos !== null ? rangePos * 0.72 + (isNum(s.m3) ? (s.m3 > 0 ? 78 : 30) : 50) * 0.28 : null;

  const capRank = rank(ctx, "marketCap", s.marketCap);
  const liquidity =
    capRank !== null ? (isNum(s.volume) && s.volume > 0 ? capRank * 0.85 + 15 : capRank) : null;

  let setup = null;
  if (isNum(s.m1)) {
    // sweet spot: modest positive momentum, not a vertical spike
    setup = 100 - Math.abs(s.m1 - 4) * 5.5;
    if (isNum(s.rangePos) && s.rangePos > 97) setup -= 8; // at the ceiling
    if (isNum(s.rangePos) && s.rangePos < 12) setup -= 6; // falling knife
  }

  let risk = null;
  if (isNum(s.m12)) {
    risk = 100 - clamp(Math.abs(s.m12) * 1.1, 0, 70);
    if (s.flags?.includes("spike")) risk -= 18;
    if (s.flags?.includes("very-expensive")) risk -= 8;
  }

  const parts = [
    part("momentum", "Momentum", momentum, isNum(s.m1) ? `${fmt(s.m1, 1)}% 1M · ${fmt(s.m3, 1)}% 3M` : "no history", 30),
    part("trend", "Trend", trendScore, rangePos !== null ? `${rangePos.toFixed(0)}% of 52w range` : "no range", 20),
    part("liquidity", "Liquidity", liquidity, s.marketCap ? `Rs ${(s.marketCap / 1e9).toFixed(1)} Arba cap` : "no cap", 20),
    part("setup", "Setup", setup, "distance from ideal entry momentum", 15),
    part("risk", "Risk", risk, isNum(s.m12) ? `${fmt(Math.abs(s.m12), 0)}% 12M swing` : "no history", 15),
  ];

  return { score: blend(parts, W_SHORT), parts, weights: W_SHORT };
}

export function longScore(s, ctx) {
  const med = ctx.sectorMedians[s.sector] || {};

  // valuation: discount to sector median P/E and P/B
  let valScore = null;
  const valBits = [];
  if (isNum(s.pe) && s.pe > 0 && isNum(med.pe) && med.pe > 0) {
    const disc = (med.pe - s.pe) / med.pe;
    valBits.push(clamp(50 + disc * 90));
  } else if (isNum(s.pe) && s.pe <= 0) {
    valBits.push(8);
  }
  if (isNum(s.pb) && s.pb > 0 && isNum(med.pb) && med.pb > 0) {
    const disc = (med.pb - s.pb) / med.pb;
    valBits.push(clamp(50 + disc * 70));
  }
  if (valBits.length) valScore = mean(valBits);

  // quality: ROE, NPL (banks), earnings growth
  const qBits = [];
  const roeRank = rank(ctx, "roe", s.roe);
  if (roeRank !== null) qBits.push(roeRank);
  if (isNum(s.npl)) qBits.push(clamp(100 - (s.npl / 6) * 100));
  if (isNum(s.profitGrowth)) qBits.push(clamp(50 + s.profitGrowth * 0.8));
  const quality = qBits.length ? mean(qBits) : null;

  // dividend
  let dividend = null;
  if (isNum(s.divYield)) {
    const r = rank(ctx, "divYield", s.divYield);
    dividend = r !== null ? r : clamp(s.divYield * 18);
    if (s.divYield === 0 && isNum(s.eps) && s.eps > 0) dividend = 18;
  }

  // growth
  const gBits = [];
  if (isNum(s.profitGrowth)) gBits.push(clamp(50 + s.profitGrowth * 0.85));
  if (isNum(s.m12)) gBits.push(clamp(50 + s.m12 * 0.9));
  const growth = gBits.length ? mean(gBits) : null;

  // balance sheet: capital adequacy for financials, neutral otherwise
  let balance = null;
  if (isNum(s.car)) balance = clamp(35 + (s.car - 10) * 9);
  else if (isNum(s.pb) && s.pb > 0) balance = clamp(75 - (s.pb - 1) * 12);

  const parts = [
    part("valuation", "Valuation", valScore,
      isNum(s.pe) && isNum(med.pe) ? `${fmt(s.pe, 1)}x vs ${fmt(med.pe, 1)}x sector` : "no P/E", 30),
    part("quality", "Quality", quality,
      isNum(s.roe) ? `ROE ${fmt(s.roe, 1)}%` : "no ROE", 25),
    part("dividend", "Dividend", dividend,
      isNum(s.divYield) ? `${fmt(s.divYield, 2)}% yield` : "no dividend", 15),
    part("growth", "Growth", growth,
      isNum(s.profitGrowth) ? `${fmt(s.profitGrowth, 0)}% profit growth` : "no growth data", 15),
    part("balance", "Balance sheet", balance,
      isNum(s.car) ? `CAR ${fmt(s.car, 1)}%` : isNum(s.pb) ? `P/B ${fmt(s.pb, 2)}x` : "n/a", 15),
  ];

  return { score: blend(parts, W_LONG), parts, weights: W_LONG };
}

export function withScores(ctx) {
  if (ctx._scored) return ctx;
  for (const s of ctx.stocks) {
    s.short = shortScore(s, ctx);
    s.long = longScore(s, ctx);
  }
  ctx._scored = true;
  return ctx;
}

const isFund = (s) => s.sector === "Mutual Fund" || s.flags?.includes("fund");

function diversify(list, n, maxPerSector = 3) {
  const out = [];
  const counts = {};
  for (const s of list) {
    const sector = s.sector || "Other";
    const used = counts[sector] || 0;
    if (used >= maxPerSector) continue;
    out.push(s);
    counts[sector] = used + 1;
    if (out.length >= n) return out;
  }
  for (const s of list) {
    if (!out.includes(s)) {
      out.push(s);
      if (out.length >= n) break;
    }
  }
  return out;
}

export function shortPicks(ctx, n = 8) {
  withScores(ctx);
  const isPromoter = (s) => (s.name || "").toLowerCase().includes("promoter");
  const filtered = ctx.stocks
    .filter(
      (s) =>
        !isFund(s) &&
        !isPromoter(s) &&
        isNum(s.price) &&
        s.price > 15 &&
        (s.marketCap || 0) > 1.2e9 &&
        isNum(s.short.score) &&
        isNum(s.m1) &&
        isNum(s.eps) &&
        s.eps > 0 &&
        !s.flags?.includes("loss-making") &&
        !s.flags?.includes("very-expensive") &&
        !(isNum(s.roe) && s.roe < -3)
    )
    .sort((a, b) => b.short.score - a.short.score);
  return diversify(filtered, n, 3);
}

export function longPicks(ctx, n = 8) {
  withScores(ctx);
  const isPromoter = (s) => (s.name || "").toLowerCase().includes("promoter");
  const filtered = ctx.stocks
    .filter(
      (s) =>
        !isFund(s) &&
        !isPromoter(s) &&
        isNum(s.price) &&
        s.price > 15 &&
        (s.marketCap || 0) > 2e9 &&
        isNum(s.long.score) &&
        isNum(s.eps) &&
        s.eps > 0 &&
        !s.flags?.includes("loss-making") &&
        !(isNum(s.pe) && s.pe > 70) &&
        !(isNum(s.roe) && s.roe < -3)
    )
    .sort((a, b) => b.long.score - a.long.score);
  return diversify(filtered, n, 3);
}

export function avoidList(ctx, n = 6) {
  withScores(ctx);
  const isPromoter = (s) => (s.name || "").toLowerCase().includes("promoter");
  return ctx.stocks
    .filter((s) => !isFund(s) && !isPromoter(s) && (s.marketCap || 0) > 5e8)
    .map((s) => {
      let risk = 0;
      const reasons = [];
      if (s.flags?.includes("very-expensive")) {
        risk += 40;
        reasons.push(`P/E ${fmt(s.pe, 0)}x`);
      }
      if (s.flags?.includes("loss-making")) {
        risk += 35;
        reasons.push("loss-making");
      }
      if (s.flags?.includes("high-npl")) {
        risk += 20;
        reasons.push(`NPL ${fmt(s.npl, 1)}%`);
      }
      if (s.flags?.includes("spike") && isNum(s.m1) && s.m1 > 25) {
        risk += 25;
        reasons.push(`+${fmt(s.m1, 0)}% in a month`);
      }
      if (isNum(s.m12) && s.m12 < -30) {
        risk += 15;
        reasons.push(`${fmt(s.m12, 0)}% over 12M`);
      }
      if (isNum(s.long.score) && s.long.score < 35) risk += 10;
      return { stock: s, risk, reasons };
    })
    .filter((x) => x.risk >= 45 && x.reasons.length)
    .sort((a, b) => b.risk - a.risk)
    .slice(0, n);
}

/** Plain-language thesis bullets used by cards and the detail sheet. */
export function thesis(s, ctx) {
  const med = ctx.sectorMedians[s.sector] || {};
  const out = [];

  if (isNum(s.pe) && isNum(med.pe) && med.pe > 0) {
    const disc = ((s.pe - med.pe) / med.pe) * 100;
    if (disc < -15) out.push(`Trades at ${fmt(s.pe, 1)}x earnings, ${fmt(Math.abs(disc), 0)}% below the ${fmt(med.pe, 1)}x sector median.`);
    else if (disc > 25) out.push(`Priced at ${fmt(s.pe, 1)}x, a ${fmt(disc, 0)}% premium to the ${fmt(med.pe, 1)}x sector median.`);
    else out.push(`Valued at ${fmt(s.pe, 1)}x, broadly in line with the ${fmt(med.pe, 1)}x sector median.`);
  } else if (isNum(s.pe)) {
    out.push(`Trading at ${fmt(s.pe, 1)}x earnings with no reliable sector benchmark.`);
  }

  if (isNum(s.roe) && isNum(s.npl)) {
    const quality =
      s.npl > 5
        ? "asset quality is the weak link"
        : s.npl > 4
        ? s.roe > 10
          ? "elevated but covered by earnings"
          : "elevated and not well covered"
        : "asset quality looks clean";
    out.push(`ROE ${fmt(s.roe, 1)}% with ${fmt(s.npl, 1)}% NPLs — ${quality}.`);
  } else if (isNum(s.roe)) {
    out.push(`Return on equity runs at ${fmt(s.roe, 1)}%.`);
  }

  if (isNum(s.m1) && isNum(s.m12)) {
    const range = isNum(s.rangePos) ? `, sitting at ${s.rangePos.toFixed(0)}% of its 52-week range` : "";
    out.push(`${fmt(s.m1, 1)}% over 1 month and ${fmt(s.m12, 1)}% over 12 months${range}.`);
  } else if (isNum(s.m1)) {
    out.push(`${fmt(s.m1, 1)}% over the last month.`);
  }

  if (isNum(s.divYield) && s.divYield > 0) {
    out.push(`Dividend yield ${fmt(s.divYield, 2)}%, versus a 1.95% one-year T-bill.`);
  }

  if (isNum(s.profitGrowth)) {
    out.push(`Latest reported profit ${s.profitGrowth >= 0 ? "up" : "down"} ${fmt(Math.abs(s.profitGrowth), 0)}% year on year.`);
  }

  return out.slice(0, 4);
}

export function entryPlan(s, mode = "short") {
  const p = s.price;
  if (!isNum(p)) return null;
  if (mode === "short") {
    const stop = Math.max(p * 0.92, isNum(s.low52) ? s.low52 * 1.015 : 0);
    return {
      entryLow: p * 0.975,
      entryHigh: p * 1.008,
      stop,
      target: p * 1.09,
      rr: (p * 1.09 - p) / Math.max(0.01, p - stop),
      note: "Momentum trade. Size so a stop-out costs under 2% of capital.",
    };
  }
  const stop = Math.max(p * 0.78, isNum(s.low52) ? s.low52 * 0.97 : 0);
  return {
    entryLow: p * 0.9,
    entryHigh: p * 1.0,
    stop,
    target: p * 1.35,
    rr: (p * 1.35 - p) / Math.max(0.01, p - stop),
    note: "Accumulation zone for a 12-24 month hold. Valuation, not the tape, is the exit trigger.",
  };
}
