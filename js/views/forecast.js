import { fmt, fmtPct, signClass, esc, isNum, clamp } from "../util.js";
import { horizonForecast, horizonLabel, backtest } from "../forecast.js";
import { bandBar, dualChart } from "../charts.js";
import { icon } from "../icons.js";

const HORIZONS = [21, 63, 126];

export function render(ctx) {
  const last = ctx.latest;
  const forecasts = HORIZONS.map((d) => horizonForecast(ctx, d)).filter(Boolean);
  const bt = backtest(ctx);
  const method = ctx.methodology?.forecast || {};
  const regime = ctx.regime;

  return `
  <div class="card" style="padding:15px 15px 13px">
    <div class="card-title"><span>Regime</span><span class="chip ${regime.tone}">${regime.score.toFixed(0)}/100</span></div>
    <div style="font-size:17px;font-weight:700;margin-bottom:3px">${regime.label}</div>
    <div class="note" style="margin-bottom:11px">
      ${
        regime.tone === "up"
          ? "Trend and participation are aligned. Dips toward the 50-day average have been bought."
          : regime.tone === "down"
          ? "Trend is broken and participation is weak. Cash is a position; wait for the 50-day to be reclaimed."
          : "Mixed signals. The index is range-bound and stock selection matters more than direction."
      }
    </div>
    <div style="display:flex;flex-direction:column;gap:7px">
      ${regime.signals
        .map(
          (s) => `
        <div style="display:flex;align-items:center;gap:8px">
          <span style="color:${s.positive ? "var(--up)" : "var(--down)"};flex:none">${icon(s.positive ? "target" : "warning", 14)}</span>
          <span style="font-size:11.5px;color:var(--text-dim);flex:1">${esc(s.label)}</span>
          <span class="mono" style="font-size:10.5px;color:${s.positive ? "var(--up)" : "var(--down)"}">${esc(s.value)}</span>
        </div>`
        )
        .join("")}
    </div>
  </div>

  <div class="section-head"><h2>Index scenarios</h2><span class="hint">80% confidence band</span></div>
  ${
    forecasts.length
      ? forecasts
          .map((f) => {
            const lo = Math.max(1, last - 1.45 * Math.max(1, last - f.p10));
            const hi = last + 1.45 * Math.max(1, f.p90 - last);
            const medPct = (f.p50 / last - 1) * 100;
            return `
      <div class="card" style="margin-bottom:9px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
          <div>
            <div style="font-size:12.5px;font-weight:700">${horizonLabel(f.days)}</div>
            <div class="faint" style="font-size:9.5px">${f.days} trading days · ${f.samples} samples</div>
          </div>
          <div style="text-align:right">
            <div class="mono" style="font-size:18px;font-weight:650">${fmt(f.p50, 0)}</div>
            <div class="mono ${signClass(medPct)}" style="font-size:10px">${fmtPct(medPct, 1)} median</div>
          </div>
        </div>
        ${bandBar(f.p10, f.p50, f.p90, lo, hi)}
        <div style="display:flex;justify-content:space-between;margin-top:6px;font-size:10px">
          <span class="down mono">p10 ${fmt(f.p10, 0)}</span>
          <span class="mono" style="color:${f.probUp >= 50 ? "var(--up)" : "var(--amber)"}">P(up) ${f.probUp.toFixed(0)}%</span>
          <span class="up mono">p90 ${fmt(f.p90, 0)}</span>
        </div>
      </div>`;
          })
          .join("")
      : `<div class="card"><div class="note">Not enough index history in this snapshot to build a distribution.</div></div>`
  }

  <div class="callout">
    Bands widen with the square root of time. A 6-month band that looks uselessly wide is telling you the truth:
    NEPSE direction beyond a quarter is mostly noise, and position sizing is what protects you.
  </div>

  ${
    bt
      ? `<div class="section-head"><h2>Backtest</h2><span class="hint">walk-forward, ${bt.stats.years.toFixed(1)} years</span></div>
  <div class="card">
    <div class="card-title"><span>Hold above 50-DMA, else cash</span><span class="mono ${bt.stats.cagr >= bt.benchStats.cagr ? "up" : "down"}" style="font-size:10px">${fmtPct(bt.stats.cagr, 1)} CAGR</span></div>
    ${dualChart(bt.series, bt.benchSeries, {
      labels: [bt.labels[0]?.slice(0, 7) || "", bt.labels.at(-1)?.slice(0, 7) || ""],
      colorA: "#21d07a",
      colorB: "#54677a",
      h: 150,
    })}
    <div style="display:flex;gap:14px;margin-top:6px;font-size:9.5px;color:var(--muted)">
      <span style="display:flex;align-items:center;gap:5px"><span style="width:14px;height:2px;background:#21d07a"></span>Rule</span>
      <span style="display:flex;align-items:center;gap:5px"><span style="width:14px;height:2px;background:#54677a"></span>Buy &amp; hold</span>
    </div>
    <div class="kv" style="margin-top:10px">
      <div><div class="k">Rule CAGR</div><div class="v up">${fmtPct(bt.stats.cagr, 1)}</div></div>
      <div><div class="k">Buy &amp; hold</div><div class="v">${fmtPct(bt.benchStats.cagr, 1)}</div></div>
      <div><div class="k">Rule max drawdown</div><div class="v down">${fmtPct(bt.stats.maxDD, 1)}</div></div>
      <div><div class="k">Hold max drawdown</div><div class="v down">${fmtPct(bt.benchStats.maxDD, 1)}</div></div>
      <div><div class="k">Time invested</div><div class="v">${bt.stats.exposure.toFixed(0)}%</div></div>
      <div><div class="k">Switches</div><div class="v">${bt.stats.switches}</div></div>
    </div>
    <p class="note" style="margin-top:9px">
      The rule avoids the worst of the drawdowns but it is not a money printer: it whipsaws in sideways markets and pays
      0.15% per switch. It is shown because it is honest, not because it is the best possible system.
    </p>
  </div>`
      : ""
  }

  <details class="driver">
    <summary class="driver-head">
      <span style="color:var(--accent)">${icon("compass", 17)}</span>
      <span class="driver-name">How the forecast is built</span>
      <span class="chip ghost">method</span>
    </summary>
    <div class="driver-body">
      <ol style="margin:0;padding-left:17px;display:flex;flex-direction:column;gap:6px">
        ${(method.method || []).map((m) => `<li>${esc(m)}</li>`).join("")}
      </ol>
      <div class="why"><strong style="color:var(--text-dim)">Honest limits:</strong></div>
      <ul style="margin:4px 0 0;padding-left:17px;display:flex;flex-direction:column;gap:5px">
        ${(method.honest_limits || []).map((m) => `<li>${esc(m)}</li>`).join("")}
      </ul>
    </div>
  </details>

  <div class="card tight">
    <div class="card-title"><span>What would change the view</span></div>
    <ul style="margin:0;padding-left:16px;font-size:11.5px;line-height:1.65;color:var(--text-dim);display:flex;flex-direction:column;gap:5px">
      <li>Two weekly closes above the 200-day average (${fmt(ctx.sma200, 0)}) with turnover above Rs 8bn.</li>
      <li>Breadth above 60% for a full week, not a single session.</li>
      <li>Bank index turning up: it is the heaviest weight in NEPSE and the current drag.</li>
      <li>A 91-day T-bill below 0.75% would be a fresh liquidity tailwind.</li>
    </ul>
  </div>`;
}
