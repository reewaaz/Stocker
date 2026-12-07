import { fmt, fmtPct, fmtNpr, signClass, esc, isNum } from "../util.js";
import { shortPicks, longPicks, avoidList, thesis, entryPlan } from "../score.js";
import { icon } from "../icons.js";

const MODES = [
  { key: "short", label: "Short term" },
  { key: "long", label: "Long term" },
  { key: "avoid", label: "Avoid" },
];

const BLURB = {
  short: "Momentum, liquidity and setup, ranked over the next 2-8 weeks. These are trades, not marriages: every idea has a stop.",
  long: "Valuation, quality, dividend and balance sheet, ranked for a 12-24 month hold. Cheap alone is never enough — the business has to earn it.",
  avoid: "Names where the data itself is the warning: extreme multiples, losses, bad loans or a vertical one-month spike.",
};

export function render(ctx, ui = {}) {
  const mode = ui.mode || "short";

  return `
  <div class="seg" role="tablist" aria-label="Pick type">
    ${MODES.map((m) => `<button data-picks="${m.key}" class="${mode === m.key ? "on" : ""}">${m.label}</button>`).join("")}
  </div>
  <p class="note" style="margin:-2px 2px 2px">${BLURB[mode]}${
    mode === "avoid" ? "" : " Capped at three names per sector so one theme cannot fill the page."
  }</p>

  ${mode === "short" ? shortList(ctx) : mode === "long" ? longList(ctx) : avoid(ctx)}

  <div class="card tight" style="display:flex;gap:11px;align-items:flex-start">
    <span style="color:var(--amber);flex:none;margin-top:1px">${icon("warning", 17)}</span>
    <div style="font-size:11px;color:var(--muted);line-height:1.55">
      Rankings are relative, not absolute. A score of 85 means “better than most of this universe on these factors”, not “will go up”.
      Position sizing and your own time horizon matter more than any list.
    </div>
  </div>`;
}

function shortList(ctx) {
  const picks = shortPicks(ctx, 8);
  if (!picks.length) return empty();
  return `${concentration(picks, "momentum")}
  <div style="display:flex;flex-direction:column;gap:9px">
    ${picks.map((s, i) => card(ctx, s, i + 1, "short")).join("")}
  </div>`;
}

function longList(ctx) {
  const picks = longPicks(ctx, 8);
  if (!picks.length) return empty();
  return `${concentration(picks, "quality")}
  <div style="display:flex;flex-direction:column;gap:9px">
    ${picks.map((s, i) => card(ctx, s, i + 1, "long")).join("")}
  </div>`;
}

function concentration(picks, kind) {
  const counts = {};
  for (const s of picks) counts[s.sector] = (counts[s.sector] || 0) + 1;
  const [sector, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0] || [];
  if (!sector || n < 4) return "";
  return `<div class="callout warn" style="margin-top:9px">
    ${n} of these ${picks.length} names sit in ${esc(sector)}. That is a sector bet dressed up as a ${kind} list — size it accordingly.
  </div>`;
}

function avoid(ctx) {
  const rows = avoidList(ctx, 8);
  if (!rows.length) return empty();
  return `<div style="display:flex;flex-direction:column;gap:9px">
    ${rows
      .map(
        ({ stock: s, risk, reasons }) => `
      <div class="pick" data-stock="${esc(s.symbol)}" style="border-color:rgba(255,93,93,0.22)">
        <div class="pick-top">
          <div>
            <div class="pick-sym">${esc(s.symbol)} <span style="font-size:9px;color:var(--down);letter-spacing:.08em">RISK ${risk.toFixed(0)}</span></div>
            <div class="pick-name">${esc(s.name)}</div>
          </div>
          <div class="pick-price">
            <div class="p">${fmt(s.price, 2)}</div>
            <div class="c ${signClass(s.changePct)}">${fmtPct(s.changePct)}</div>
          </div>
        </div>
        <div class="pick-meta">
          ${reasons.map((r) => `<span class="tag bad">${esc(r)}</span>`).join("")}
          ${isNum(s.m12) ? `<span class="tag">12M ${fmtPct(s.m12, 0)}</span>` : ""}
          ${isNum(s.marketCap) ? `<span class="tag">${fmtNpr(s.marketCap)} cap</span>` : ""}
        </div>
        <div class="pick-thesis">${esc(s.sector)} · ${isNum(s.eps) ? "EPS " + fmt(s.eps, 2) : "no EPS"} ${
          isNum(s.divYield) ? " · yield " + fmt(s.divYield, 2) + "%" : ""
        }</div>
      </div>`
      )
      .join("")}
  </div>`;
}

function card(ctx, s, rank, mode) {
  const plan = entryPlan(s, mode);
  const lines = thesis(s, ctx).slice(0, 2);
  const score = mode === "short" ? s.short.score : s.long.score;
  const tags = [];
  if (isNum(s.pe)) tags.push(`P/E ${fmt(s.pe, 1)}x`);
  if (isNum(s.m1)) tags.push(`1M ${fmtPct(s.m1, 1)}`);
  if (isNum(s.divYield) && s.divYield > 0) tags.push(`${fmt(s.divYield, 2)}% yield`);
  if (isNum(s.profitGrowth)) tags.push(`Profit ${fmtPct(s.profitGrowth, 0)}`);
  for (const f of (s.flags || []).slice(0, 2)) {
    if (f === "spike") tags.push("spike");
  }

  return `
  <div class="pick" data-stock="${esc(s.symbol)}">
    <div class="pick-top">
      <div style="display:flex;gap:10px;align-items:flex-start;min-width:0">
        <span style="font-family:var(--mono);font-size:10px;color:var(--faint);padding-top:3px;width:14px;flex:none">${rank}</span>
        <div style="min-width:0">
          <div class="pick-sym">${esc(s.symbol)}</div>
          <div class="pick-name">${esc(s.name)}</div>
        </div>
      </div>
      <div class="pick-price">
        <div class="p">${fmt(s.price, 2)}</div>
        <div class="c ${signClass(s.changePct)}">${fmtPct(s.changePct)}</div>
      </div>
    </div>

    <div class="score-row">
      <span class="score-label">${mode === "short" ? "Setup" : "Quality"}</span>
      <span class="score-track"><span class="score-fill ${mode === "long" ? "long" : ""}" style="width:${score.toFixed(0)}%"></span></span>
      <span class="score-num">${score.toFixed(0)}</span>
    </div>
    <div class="score-row" style="margin-top:5px">
      <span class="score-label">${mode === "short" ? "Long" : "Short"}</span>
      <span class="score-track"><span class="score-fill ${mode === "short" ? "long" : ""}" style="width:${(mode === "short" ? s.long.score : s.short.score)?.toFixed(0) || 0}%"></span></span>
      <span class="score-num">${(mode === "short" ? s.long.score : s.short.score)?.toFixed(0) || "—"}</span>
    </div>

    ${lines.map((l) => `<div class="pick-thesis" style="margin-top:8px">${esc(l)}</div>`).join("")}

    ${
      plan
        ? `<div class="pick-meta" style="margin-top:9px">
            <span class="tag">${mode === "short" ? "Entry" : "Accumulate"} ${fmt(plan.entryLow, 0)}–${fmt(plan.entryHigh, 0)}</span>
            <span class="tag bad">Stop ${fmt(plan.stop, 0)}</span>
            <span class="tag good">R:R ${plan.rr.toFixed(1)}x</span>
            ${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}
          </div>`
        : `<div class="pick-meta" style="margin-top:9px">${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>`
    }
  </div>`;
}

function empty() {
  return `<div class="card" style="text-align:center;padding:28px 16px">
    <div class="muted" style="font-size:12px">No names pass the filters in this snapshot.</div>
  </div>`;
}
