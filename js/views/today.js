import { fmt, fmtPct, fmtInt, fmtNpr, fmtDate, signClass, esc, heatColor, isNum } from "../util.js";
import { sparkline, rangeGauge } from "../charts.js";
import { icon } from "../icons.js";
import { topMovers } from "../data.js";
import { watchlist } from "../portfolio.js";

export function render(ctx) {
  const { latest, change, changePct, regime } = ctx;
  const spark = ctx.index.close.slice(-60);
  const movers = topMovers(4);
  const sectors = [...ctx.sectors]
    .filter((s) => isNum(s.d1))
    .sort((a, b) => b.d1 - a.d1);
  const ranked = sectors.filter((s) => s.label !== "Mutual Fund");
  const best = ranked[0];
  const worst = ranked.at(-1);
  const watch = watchlist().map((sym) => ctx.bySymbol[sym]).filter((s) => s?.price);

  const read = [];
  if (isNum(ctx.latest) && isNum(ctx.sma50)) {
    const diff = (ctx.latest / ctx.sma50 - 1) * 100;
    read.push(
      `The index is ${diff >= 0 ? "above" : "below"} its 50-day average by ${Math.abs(diff).toFixed(1)}%` +
        (isNum(ctx.sma200) ? ` and ${ctx.latest >= ctx.sma200 ? "above" : "below"} the 200-day by ${Math.abs((ctx.latest / ctx.sma200 - 1) * 100).toFixed(1)}%.` : ".")
    );
  }
  if (ctx.breadth.pctUp !== null) {
    read.push(
      `${ctx.breadth.up} stocks rose against ${ctx.breadth.down} that fell — ${ctx.breadth.pctUp.toFixed(0)}% breadth, ` +
        (ctx.breadth.pctUp > 55 ? "broad participation." : ctx.breadth.pctUp < 45 ? "a narrow, defensive tape." : "a mixed tape.")
    );
  }
  if (best && worst && best !== worst) {
    read.push(
      best.d1 >= 0
        ? `${best.label} led (${fmtPct(best.d1, 2)}) while ${worst.label} lagged (${fmtPct(worst.d1, 2)}).`
        : `No sector rose. ${best.label} held up best (${fmtPct(best.d1, 2)}) while ${worst.label} lagged (${fmtPct(worst.d1, 2)}).`
    );
  }
  if (isNum(ctx.turnoverRatio)) {
    read.push(
      `Turnover of ${fmtNpr(ctx.lastTurnover)} is ${ctx.turnoverRatio.toFixed(2)}x the 20-day average — ` +
        (ctx.turnoverRatio > 1.1 ? "buyers are showing up." : ctx.turnoverRatio < 0.8 ? "conviction is thin." : "business as usual.")
    );
  }

  return `
  <section class="hero">
    <div class="hero-top">
      <div>
        <div class="hero-label">NEPSE INDEX</div>
        <div class="hero-value">${fmt(latest, 2)}</div>
        <div class="hero-change">
          <span class="chip ${signClass(changePct)}">${fmtPct(changePct)} ${fmt(Math.abs(change || 0), 2)}</span>
          <span class="muted" style="font-size:10.5px">${fmtDate(ctx.meta.asOf, "long")} close</span>
        </div>
      </div>
      <span class="chip ${regime.tone}" title="Composite regime score">${regime.label} ${regime.score.toFixed(0)}</span>
    </div>
    <div class="hero-spark">${sparkline(spark, { color: (changePct ?? 0) >= 0 ? "#21d07a" : "#ff5d5d" })}</div>
    ${rangeGauge(ctx.low52, ctx.high52, latest)}
  </section>

  <div class="stat-grid">
    <div class="stat">
      <div class="stat-label">Turnover</div>
      <div class="stat-value">${fmtNpr(ctx.lastTurnover)}</div>
      <div class="stat-sub ${ctx.turnoverRatio > 1 ? "up" : "muted"}">${isNum(ctx.turnoverRatio) ? ctx.turnoverRatio.toFixed(2) + "x 20d avg" : "—"}</div>
    </div>
    <div class="stat">
      <div class="stat-label">Breadth</div>
      <div class="stat-value"><span class="up">${ctx.breadth.up}</span> <span class="faint" style="font-size:12px">/</span> <span class="down">${ctx.breadth.down}</span></div>
      <div class="stat-sub">${ctx.breadth.pctUp !== null ? ctx.breadth.pctUp.toFixed(0) + "% advancing" : "—"}</div>
    </div>
    <div class="stat">
      <div class="stat-label">Market cap</div>
      <div class="stat-value">Rs ${(ctx.marketCap / 1e11).toFixed(2)}Kh</div>
      <div class="stat-sub">${ctx.stocks.length} covered names</div>
    </div>
    <div class="stat">
      <div class="stat-label">Median P/E</div>
      <div class="stat-value">${isNum(ctx.marketPe) ? ctx.marketPe.toFixed(1) + "x" : "—"}</div>
      <div class="stat-sub">${isNum(ctx.vol60) ? ctx.vol60.toFixed(0) + "% vol (60d)" : "—"}</div>
    </div>
  </div>

  <div class="card">
    <div class="card-title"><span>Today's read</span><span class="faint">${ctx.regime.score.toFixed(0)}/100 regime</span></div>
    <ul style="margin:0; padding-left:16px; display:flex; flex-direction:column; gap:7px;">
      ${read.slice(0, 4).map((t) => `<li style="font-size:12px; line-height:1.55; color:var(--text-dim)">${t}</li>`).join("")}
    </ul>
  </div>

  <div class="section-head">
    <h2>Sectors</h2>
    <button data-go="screener">Screener ${icon("chevron", 12)}</button>
  </div>
  <div class="heat-grid">
    ${sectors
      .map(
        (s) => `
      <div class="heat-tile" style="background:${heatColor(s.d1)}" data-sector="${esc(s.label)}" role="button" tabindex="0">
        <div class="h-name">${esc(s.label)}</div>
        <div class="h-val ${signClass(s.d1)}">${fmtPct(s.d1, 2)}</div>
        <div class="h-idx">${fmt(s.level, 0)} · ${s.count} names</div>
      </div>`
      )
      .join("")}
  </div>

  <div class="section-head"><h2>Movers</h2><span class="hint">today, among liquid names</span></div>
  <div class="card flush">
    <div class="rows">
      ${movers.gainers.map((s) => row(s)).join("")}
      <div style="height:1px;background:var(--line)"></div>
      ${movers.losers.map((s) => row(s)).join("")}
    </div>
  </div>

  ${
    watch.length
      ? `<div class="section-head"><h2>Watchlist</h2><span class="hint">${watch.length} names</span></div>
         <div class="card flush"><div class="rows">${watch.slice(0, 6).map((s) => row(s)).join("")}</div></div>`
      : `<div class="card tight" style="display:flex;align-items:center;gap:10px">
           <span style="color:var(--muted)">${icon("star", 18)}</span>
           <div style="flex:1;font-size:11.5px;color:var(--muted);line-height:1.5">Tap any stock to add it to your watchlist. Saved on this device.</div>
           <button class="chip ghost" data-go="screener" style="cursor:pointer;border:0">Browse</button>
         </div>`
  }

  <p class="note" style="text-align:center;margin:6px 0 2px">
    Educational research, not investment advice. Prices ${fmtDate(ctx.meta.asOf, "long")}.
  </p>`;
}

function row(s) {
  return `
  <button class="row" data-stock="${esc(s.symbol)}">
    <div class="row-main">
      <div class="row-sym">${esc(s.symbol)}</div>
      <div class="row-name">${esc(s.name)}</div>
    </div>
    <div class="row-right">
      <div class="row-price">${fmt(s.price, 2)}</div>
      <div class="row-sub ${signClass(s.changePct)}">${fmtPct(s.changePct)}</div>
    </div>
  </button>`;
}
