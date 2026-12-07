import { fmt, fmtPct, fmtNpr, fmtDate, signClass, esc, heatColor, isNum, pctChange, ordinal } from "../util.js";
import { lineChart, barRows } from "../charts.js";
import { icon } from "../icons.js";

const RANGES = [
  { key: 21, label: "1M" },
  { key: 63, label: "3M" },
  { key: 252, label: "1Y" },
  { key: 1260, label: "5Y" },
  { key: 0, label: "All" },
];

const METRICS = [
  { key: "d1", label: "1D" },
  { key: "m1", label: "1M" },
  { key: "m3", label: "3M" },
  { key: "y1", label: "1Y" },
];

export function render(ctx, ui = {}) {
  const range = ui.range ?? 252;
  const metric = ui.metric ?? "m1";
  const n = range ? Math.min(range, ctx.index.close.length) : ctx.index.close.length;
  const values = ctx.index.close.slice(-n);
  const dates = ctx.index.dates.slice(-n);
  const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const labels = dates.map((d) => {
    if (n <= 70) return fmtDate(d, "short");
    const [y, m] = d.split("-");
    return `${MONTH_NAMES[Number(m) - 1]} ${y.slice(2)}`;
  });
  const ret = values.length > 1 ? (values.at(-1) / values[0] - 1) * 100 : null;
  const hi = Math.max(...values);
  const lo = Math.min(...values);

  const sectors = [...ctx.sectors]
    .filter((s) => isNum(s[metric]))
    .sort((a, b) => b[metric] - a[metric]);
  const barItems = sectors.map((s) => ({ label: s.label, value: s[metric] }));

  const season = ctx.seasonality;
  const monthly = ctx.monthly || {};
  const years = Object.keys(monthly).sort().slice(-7);

  const drivers = buildDrivers(ctx);

  return `
  <div class="seg" role="tablist" aria-label="Chart range">
    ${RANGES.map((r) => `<button data-range="${r.key}" class="${range === r.key ? "on" : ""}">${r.label}</button>`).join("")}
  </div>

  <div class="card">
    <div class="card-title">
      <span>NEPSE · ${RANGES.find((r) => r.key === range)?.label ?? "All"}</span>
      <span class="${signClass(ret)} mono" style="font-size:11px">${fmtPct(ret)}</span>
    </div>
    ${lineChart(values, { labels, color: ret >= 0 ? "#21d07a" : "#ff5d5d", h: 190 })}
    <div class="kv" style="margin-top:8px">
      <div><div class="k">Period high</div><div class="v">${fmt(hi, 0)}</div></div>
      <div><div class="k">Period low</div><div class="v">${fmt(lo, 0)}</div></div>
      <div><div class="k">Trading days</div><div class="v">${values.length}</div></div>
    </div>
  </div>

  <div class="card">
    <div class="card-title"><span>Trend structure</span><span class="faint">${fmtDate(ctx.meta.asOf, "short")}</span></div>
    <div class="kv">
      ${trendCell("20-day", ctx.sma20, ctx.latest)}
      ${trendCell("50-day", ctx.sma50, ctx.latest)}
      ${trendCell("200-day", ctx.sma200, ctx.latest)}
      <div><div class="k">Realised vol (60d)</div><div class="v">${isNum(ctx.vol60) ? ctx.vol60.toFixed(1) + "%" : "—"}</div></div>
      <div><div class="k">Vol percentile</div><div class="v">${isNum(ctx.volPercentile) ? ordinal(ctx.volPercentile) : "—"}</div></div>
      <div><div class="k">52-week range</div><div class="v">${fmt(ctx.low52, 0)}–${fmt(ctx.high52, 0)}</div></div>
    </div>
    <div class="callout" style="margin-top:10px">
      ${isNum(ctx.sma200) && ctx.latest > ctx.sma200
        ? "Price is above the 200-day average: the primary trend is still up. Pullbacks toward the 50-day are the lower-risk entries."
        : "Price is below the 200-day average: the primary trend is down. Rallies are counter-trend until the 200-day is reclaimed."}
    </div>
  </div>

  <div class="section-head"><h2>Sector rotation</h2><span class="hint">index level change</span></div>
  <div class="seg" role="tablist" aria-label="Sector period" style="margin-bottom:8px">
    ${METRICS.map((m) => `<button data-metric="${m.key}" class="${metric === m.key ? "on" : ""}">${m.label}</button>`).join("")}
  </div>
  <div class="card tight">${barRows(barItems)}</div>

  <div class="section-head"><h2>Seasonality</h2><span class="hint">monthly return, %</span></div>
  <div class="card tight">
    <div class="season">
      <div class="rowlab"></div>
      ${["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"].map((m) => `<div class="head">${m}</div>`).join("")}
      ${years
        .map(
          (y) => `<div class="rowlab">${y.slice(2)}</div>${(monthly[y] || [])
            .map((v) => `<div class="cell" style="background:${heatColor(v, 5)}" title="${y} ${v ?? "—"}">${isNum(v) ? Math.round(v) : ""}</div>`)
            .join("")}`
        )
        .join("")}
      <div class="rowlab" style="color:var(--amber)">23y</div>
      ${(season?.ad?.avg || []).map((v) => `<div class="cell" style="background:${heatColor(v, 5)};color:#fff">${Math.round(v)}</div>`).join("")}
    </div>
    <div class="note" style="margin-top:9px;line-height:1.5">
      ${esc(season?.notes?.[3] || "")}
    </div>
  </div>

  <div class="section-head"><h2>Drivers</h2><span class="hint">what is moving this market</span></div>
  <div>
    ${drivers
      .map(
        (d, i) => `
      <details class="driver" ${i === 0 ? "open" : ""}>
        <summary class="driver-head">
          <span style="color:${d.tone === "up" ? "var(--up)" : d.tone === "down" ? "var(--down)" : "var(--amber)"}">${icon(d.icon, 17)}</span>
          <span class="driver-name">${esc(d.title)}</span>
          <span class="chip ${d.tone}">${esc(d.tag)}</span>
        </summary>
        <div class="driver-body">
          <div>${d.body}</div>
          <div class="why"><strong style="color:var(--text-dim)">Why it matters:</strong> ${d.why}</div>
          <div class="watch">${icon("clock", 12)} Watch: ${d.watch}</div>
        </div>
      </details>`
      )
      .join("")}
  </div>

  <div class="card">
    <div class="card-title"><span>Macro snapshot</span><span class="faint">${esc(ctx.macroAsOf || "")}</span></div>
    <div class="kv">
      ${ctx.macro
        .slice(0, 8)
        .map(
          (m) => `<div>
            <div class="k">${esc(m.label)}</div>
            <div class="v ${m.impact === "positive" ? "up" : m.impact === "negative" ? "down" : ""}">${esc(m.value)}</div>
          </div>`
        )
        .join("")}
    </div>
    <p class="note" style="margin:10px 0 0">Sources: Nepal Rastra Bank, ADB, World Bank. Full list in Learn → Sources.</p>
  </div>`;
}

function trendCell(label, ma, price) {
  const diff = isNum(ma) && isNum(price) ? (price / ma - 1) * 100 : null;
  return `<div>
    <div class="k">${label} average</div>
    <div class="v">${fmt(ma, 0)} <span style="font-size:10px" class="${signClass(diff)}">${isNum(diff) ? fmtPct(diff, 1) : ""}</span></div>
  </div>`;
}

function buildDrivers(ctx) {
  const top = [...ctx.sectors]
    .filter((s) => isNum(s.m1) && s.label !== "Mutual Fund")
    .sort((a, b) => b.m1 - a.m1);
  const leader = top[0];
  const laggard = top.at(-1);
  const macro = Object.fromEntries(ctx.macro.map((m) => [m.key, m]));

  return [
    {
      title: "Interest rates and liquidity",
      tag: "Supportive",
      tone: "up",
      icon: "pulse",
      body: `The 91-day T-bill yields just ${esc(macro.tbill91?.value || "1.01%")} and interbank money costs about ${esc(macro.interbank?.value || "2.75%")}. Deposits earn almost nothing in real terms with inflation at ${esc(macro.cpi?.value || "3.62%")}.`,
      why: "Low risk-free rates raise the present value of future earnings and push savers up the risk curve into equities. Every NEPSE bull phase since 2014 has started with falling rates.",
      watch: "The next T-bill auction and the mid-term monetary policy review. A sharp rise in interbank rates would be the first warning.",
    },
    {
      title: "Remittance and deposit growth",
      tag: "Strong",
      tone: "up",
      icon: "layers",
      body: `Remittances rose ${esc(macro.remit?.value || "+27.2%")} in Q1 FY 2083/84 to Rs 703.7bn, while FX reserves sit near ${esc(macro.reserves?.value || "Rs 4.06 trn")}.`,
      why: "Remittance is the deposit base of the banking system. It funds credit, supports consumption and, when deposit rates are low, leaks into the stock market.",
      watch: "Monthly NRB remittance prints and the share of deposits moving into fixed accounts.",
    },
    {
      title: "Earnings and valuation",
      tag: "Stretched",
      tone: "down",
      icon: "chart",
      body: `The median listed stock trades at ${isNum(ctx.marketPe) ? ctx.marketPe.toFixed(1) : "—"}x earnings. Banks are cheaper than the market; hydropower and microfinance carry the richest multiples.`,
      why: "NEPSE rerated faster than profits in 2024-25. When earnings growth is 8-12% and the median multiple is near 30x, returns have to come from earnings, not further rerating.",
      watch: "Q2 FY 2083/84 earnings season in late January. Banks' net interest margin and provisioning are the swing factors.",
    },
    {
      title: "Participation and turnover",
      tag: isNum(ctx.turnoverRatio) && ctx.turnoverRatio > 1 ? "Improving" : "Thin",
      tone: isNum(ctx.turnoverRatio) && ctx.turnoverRatio > 1 ? "up" : "down",
      icon: "pulse",
      body: `Daily turnover is ${fmtNpr(ctx.lastTurnover)} — ${isNum(ctx.turnoverRatio) ? ctx.turnoverRatio.toFixed(2) + "x" : "—"} the 20-day average. Breadth is ${ctx.breadth.up} up to ${ctx.breadth.down} down.`,
      why: "Sustained index gains need turnover above Rs 8-10bn a day. Below Rs 5bn, rallies are usually concentrated in a handful of small caps and fade.",
      watch: "Three consecutive sessions above Rs 8bn with breadth above 60% — that combination is the reliable risk-on tell.",
    },
    {
      title: "Sector rotation",
      tag: leader && leader.m1 > 0.4 ? leader.label : "No leadership",
      tone: leader && leader.m1 > 0.4 ? "accent" : "flat",
      icon: "layers",
      body: leader
        ? `${leader.label} leads the last month at ${fmtPct(leader.m1)}, while ${laggard.label} lags at ${fmtPct(laggard.m1)}. Banks are ${ctx.sectors.find((s) => s.label === "Commercial Banks")?.m1 > 0 ? "participating" : "still asleep"}.`
        : "Sector series unavailable in this snapshot.",
      why: "NEPSE rotates violently between rate-sensitive banks, hydro story stocks and microfinance. Index returns hide the fact that most of the move often comes from one or two sectors.",
      watch: "Bank index reclaiming its 200-day average. That is what turns a narrow rally into a broad one.",
    },
    {
      title: "Credit demand and the CD ratio",
      tag: "Slack",
      tone: "flat",
      icon: "chart",
      body: `System credit/deposit sits near ${esc(macro.cd?.value || "70.79%")}, well below the regulatory ceiling. Banks have money but borrowers are scarce.`,
      why: "Cheap liquidity without credit demand compresses bank margins. It is bullish for asset prices but bearish for bank earnings — which is exactly the split you see in NEPSE today.",
      watch: "Private-sector credit growth in the next NRB report. Above 12% y/y would be a genuine reacceleration.",
    },
    {
      title: "Politics and policy",
      tag: "Fragile calm",
      tone: "amber",
      icon: "warning",
      body: "The RSP's March 2026 landslide produced the sharpest one-week rally in years, then a 6% circuit-breaker move that faded. Policy direction is reformist but execution is untested.",
      why: "NEPSE prices political transitions as a risk premium, not a fundamentals story. A single capital-gains or margin-lending circular can move the index 3-5% in a day.",
      watch: "SEBON margin rules, the budget's capital-gains language, and any coalition friction.",
    },
    {
      title: "Seasonality",
      tag: "July tailwind",
      tone: "up",
      icon: "clock",
      body: "Shrawan (mid-July to mid-August) has averaged +3.6% with a 62% hit rate since 2004. Bhadra and Ashwin, the Dashain run-up, are the weakest months.",
      why: "Monetary policy lands in Shrawan and festival stocking begins. The effect is real but small compared with rates and liquidity.",
      watch: "Whether this year's Shrawan follows the pattern with turnover confirmation.",
    },
    {
      title: "External sector",
      tag: "Stable",
      tone: "up",
      icon: "layers",
      body: "Reserves cover more than a year of imports, the currency is stable against the Indian rupee, and tourism is recovering. There is no balance-of-payments crisis to price.",
      why: "The 2022 crash was a BoP crisis: reserves fell, imports were banned, and liquidity evaporated. That constraint is absent today, which caps how deep a selloff should go.",
      watch: "Import cover and the current-account balance in the quarterly NRB report.",
    },
  ];
}
