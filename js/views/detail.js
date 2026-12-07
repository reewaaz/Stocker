import { fmt, fmtPct, fmtNpr, fmtDate, signClass, esc, isNum } from "../util.js";
import { lineChart, rangeGauge } from "../charts.js";
import { thesis, entryPlan } from "../score.js";
import { stockScenarios } from "../forecast.js";
import { isWatched } from "../portfolio.js";
import { icon } from "../icons.js";

export function sheetBody(s, ctx) {
  const scored = s.short && s.long;
  const watched = isWatched(s.symbol);
  const planShort = entryPlan(s, "short");
  const planLong = entryPlan(s, "long");
  const scen = stockScenarios(s, 3);
  const lines = thesis(s, ctx);

  const prices = (s.monthlyCloses || []).filter(isNum);
  const priceLabelsRaw = (ctx.data.months || []).slice(-prices.length);
  const chartLabels = priceLabelsRaw.map((l) => {
    const [y, m] = l.split("-");
    const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${names[Number(m) - 1] || m} ${y.slice(2)}`;
  });
  const priceReturn = prices.length > 1 ? (prices.at(-1) / prices[0] - 1) * 100 : null;

  return `
  <div style="display:flex;align-items:flex-start;gap:12px">
    <div style="flex:1;min-width:0">
      <div class="mono" style="font-size:22px;font-weight:750;letter-spacing:.01em">${esc(s.symbol)}</div>
      <div style="font-size:11.5px;color:var(--muted);margin-top:2px">${esc(s.name)}</div>
      <div class="chips-scroll" style="margin-top:8px">
        <span class="chip ghost">${esc(s.sector || "—")}</span>
        ${isNum(s.marketCap) ? `<span class="chip ghost">${fmtNpr(s.marketCap)} cap</span>` : ""}
      </div>
    </div>
    <div style="text-align:right;flex:none">
      <div class="mono" style="font-size:22px;font-weight:650">${fmt(s.price, 2)}</div>
      <div class="mono ${signClass(s.changePct)}" style="font-size:12px;margin-top:2px">${fmtPct(s.changePct)} today</div>
    </div>
  </div>

  ${rangeGauge(s.low52, s.high52, s.price)}

  ${
    prices.length > 6
      ? `<div class="card tight" style="margin-top:12px;padding:10px 8px 4px">
          <div class="card-title" style="padding:0 4px"><span>5-year price</span><span class="mono ${priceReturn >= 0 ? "up" : "down"}">${fmtPct(priceReturn, 0)}</span></div>
          ${lineChart(prices, { labels: chartLabels, h: 120, color: priceReturn >= 0 ? "#21d07a" : "#ff5d5d", yTicks: 3, format: (v) => v.toFixed(0) })}
          <div class="faint" style="font-size:9px;padding:0 4px 7px">Month-end close. Dividend-unadjusted, so total return is higher.</div>
        </div>`
      : ""
  }

  ${
    scored
      ? `<div class="card" style="margin-top:10px">
          <div class="card-title"><span>Factor scores</span><span class="faint">percentile</span></div>
          ${scoreRow("Short", s.short.score, "short")}
          ${scoreRow("Long", s.long.score, "long")}
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:11px">
            <div>
              <div class="faint" style="font-size:9px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:5px">Short-term</div>
              ${s.short.parts.map((p) => mini(p)).join("")}
            </div>
            <div>
              <div class="faint" style="font-size:9px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:5px">Long-term</div>
              ${s.long.parts.map((p) => mini(p)).join("")}
            </div>
          </div>
        </div>`
      : ""
  }

  <div class="card" style="margin-top:10px">
    <div class="card-title"><span>Key numbers</span><span class="faint">${esc(s.period || "")}</span></div>
    <div class="kv">
      ${kv("P/E", isNum(s.pe) ? fmt(s.pe, 2) + "x" : "—")}
      ${kv("P/B", isNum(s.pb) ? fmt(s.pb, 2) + "x" : "—")}
      ${kv("EPS", isNum(s.eps) ? fmt(s.eps, 2) : "—")}
      ${kv("Dividend yield", isNum(s.divYield) ? fmt(s.divYield, 2) + "%" : "—")}
      ${kv("ROE", isNum(s.roe) ? fmt(s.roe, 2) + "%" : "—")}
      ${kv("NPL", isNum(s.npl) ? fmt(s.npl, 2) + "%" : "—")}
      ${kv("CAR", isNum(s.car) ? fmt(s.car, 2) + "%" : "—")}
      ${kv("Profit growth", isNum(s.profitGrowth) ? fmtPct(s.profitGrowth, 0) : "—")}
      ${kv("Book value", isNum(s.bookValue) ? fmt(s.bookValue, 1) : "—")}
      ${kv("1M / 12M", `${isNum(s.m1) ? fmtPct(s.m1, 1) : "—"} / ${isNum(s.m12) ? fmtPct(s.m12, 0) : "—"}`)}
      ${kv("Market cap", isNum(s.marketCap) ? fmtNpr(s.marketCap) : "—")}
      ${kv("Earnings yield", isNum(s.earningsYield) ? fmt(s.earningsYield, 2) + "%" : "—")}
    </div>
    ${s.epsBasis === "quarterly" ? `<p class="note" style="margin:8px 0 0">EPS is from a quarterly report and has not been annualised. Treat the P/E as indicative.</p>` : ""}
  </div>

  ${
    lines.length
      ? `<div class="card" style="margin-top:10px">
          <div class="card-title"><span>What the numbers say</span></div>
          <ul style="margin:0;padding-left:16px;display:flex;flex-direction:column;gap:6px;font-size:11.5px;line-height:1.6;color:var(--text-dim)">
            ${lines.map((l) => `<li>${esc(l)}</li>`).join("")}
          </ul>
        </div>`
      : ""
  }

  ${
    planShort && planLong
      ? `<div class="card" style="margin-top:10px">
          <div class="card-title"><span>Risk plan</span><span class="faint">mechanical, not predictive</span></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div>
              <div class="faint" style="font-size:9px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:5px">Trade (weeks)</div>
              <div class="mono" style="font-size:11px;line-height:1.8">
                Entry ${fmt(planShort.entryLow, 0)}–${fmt(planShort.entryHigh, 0)}<br />
                Stop <span class="down">${fmt(planShort.stop, 0)}</span><br />
                Target ${fmt(planShort.target, 0)}<br />
                R:R ${planShort.rr.toFixed(1)}x
              </div>
            </div>
            <div>
              <div class="faint" style="font-size:9px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:5px">Invest (months)</div>
              <div class="mono" style="font-size:11px;line-height:1.8">
                Accumulate ${fmt(planLong.entryLow, 0)}–${fmt(planLong.entryHigh, 0)}<br />
                Invalidate <span class="down">${fmt(planLong.stop, 0)}</span><br />
                Target ${fmt(planLong.target, 0)}<br />
                R:R ${planLong.rr.toFixed(1)}x
              </div>
            </div>
          </div>
          <p class="note" style="margin:9px 0 0">${esc(planShort.note)}</p>
        </div>`
      : ""
  }

  ${
    scen
      ? `<div class="card tight" style="margin-top:10px">
          <div class="card-title"><span>3-month scenario</span><span class="faint">80% band</span></div>
          <div style="display:flex;justify-content:space-between;font-family:var(--mono);font-size:11.5px">
            <span class="down">${fmt(scen.low, 0)}</span>
            <span>${fmt(scen.mid, 0)}</span>
            <span class="up">${fmt(scen.high, 0)}</span>
          </div>
          <div style="height:5px;border-radius:99px;background:linear-gradient(90deg,rgba(255,93,93,.5),rgba(76,194,255,.6),rgba(33,208,122,.5));margin-top:7px"></div>
          <div class="faint" style="font-size:9px;margin-top:6px">From the stock's own monthly volatility. Individual stocks can gap through any band.</div>
        </div>`
      : ""
  }

  ${
    s.flags?.length
      ? `<div class="pick-meta" style="margin-top:11px">${s.flags.map((f) => `<span class="tag ${f === "spike" ? "warn" : f === "very-expensive" || f === "loss-making" ? "bad" : "ghost"}">${esc(labelFlag(f))}</span>`).join("")}</div>`
      : ""
  }

  <div style="display:flex;gap:8px;margin-top:14px">
    <button class="chip ${watched ? "accent" : "ghost"}" data-watch="${esc(s.symbol)}" style="flex:1;justify-content:center;padding:11px;border-radius:11px;cursor:pointer;font-size:12px">
      ${icon("star", 15)} ${watched ? "In watchlist" : "Add to watchlist"}
    </button>
  </div>

  <p class="note" style="margin:12px 0 0;text-align:center;font-size:10px">
    Fundamentals from nepsetracker (${esc(s.period || "latest report")}). Prices ${fmtDate(ctx.meta.asOf, "long")}.
    Educational only — not a recommendation.
  </p>`;
}

function scoreRow(label, score, cls) {
  const v = isNum(score) ? score : 0;
  return `<div class="score-row">
    <span class="score-label">${label}</span>
    <span class="score-track"><span class="score-fill ${cls === "long" ? "long" : ""}" style="width:${v.toFixed(0)}%"></span></span>
    <span class="score-num">${isNum(score) ? score.toFixed(0) : "—"}</span>
  </div>`;
}

function mini(p) {
  if (!isNum(p.score)) {
    return `<div style="display:flex;justify-content:space-between;font-size:9.5px;color:var(--faint);margin-bottom:4px"><span>${esc(p.label)}</span><span>n/a</span></div>`;
  }
  return `<div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
    <span style="font-size:9.5px;color:var(--muted);width:52px;flex:none">${esc(p.label)}</span>
    <span style="flex:1;height:3px;background:var(--surface-3);border-radius:99px;overflow:hidden"><span style="display:block;height:100%;width:${p.score.toFixed(0)}%;background:var(--accent);opacity:.85"></span></span>
    <span class="mono" style="font-size:8.5px;color:var(--faint);width:14px;text-align:right">${p.score.toFixed(0)}</span>
  </div>`;
}

function kv(k, v) {
  return `<div><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`;
}

function labelFlag(f) {
  return {
    "very-expensive": "very expensive",
    "loss-making": "loss-making",
    "high-npl": "high NPL",
    spike: "1-month spike",
    "small-cap": "small cap",
    fund: "mutual fund",
    "no-price": "no price",
  }[f] || f;
}
