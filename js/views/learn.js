import { fmt, esc } from "../util.js";
import { icon } from "../icons.js";

const GLOSSARY = [
  ["P/E", "Price divided by earnings per share. 15x means you pay Rs 15 for every Rs 1 of annual profit. Only comparable inside the same sector."],
  ["P/B", "Price divided by book value per share. Below 1x means the market values the company at less than its accounting net worth — common for Nepali banks, and sometimes deserved."],
  ["EPS", "Earnings per share. Nepali quarterly EPS is usually annualised by the exchange, so a Q1 number can look inflated until the full year lands."],
  ["ROE", "Return on equity: profit divided by shareholders' funds. Above 15% is strong for a Nepali bank; below 8% is weak."],
  ["NPL", "Non-performing loans as a share of total loans. Above 4% is a warning; above 5% is a problem."],
  ["CAR", "Capital adequacy ratio. Regulator wants at least 11%; higher means more buffer against loan losses."],
  ["Circuit breaker", "NEPSE halts trading when the index moves 4%, 5% or 6% in a day. You cannot exit during a halt — size positions for that."],
  ["T+2", "Settlement two working days after the trade. Cash and shares move on T+2, not instantly."],
  ["Book closure", "The date after which you must already hold shares to receive a dividend or rights. Buying on the ex-date does not qualify."],
  ["Bonus vs rights", "Bonus shares are free and dilute EPS. Rights shares are sold to existing holders, usually below market, and also dilute until the proceeds earn."],
  ["Free float", "Shares available to ordinary investors. Thin float means a small order can move the price 5% — good for momentum, terrible for exits."],
  ["Earnings yield", "EPS divided by price, the inverse of P/E. Compare it with the 364-day T-bill: 1.95% today."],
];

export function render(ctx) {
  const costs = ctx.methodology?.costs || {};
  const scoring = ctx.methodology?.scoring || {};
  const sources = ctx.methodology?.sources || [];

  return `
  <div class="card">
    <div class="card-title"><span>The only rules that matter</span><span class="faint">read first</span></div>
    <ol style="margin:0;padding-left:17px;display:flex;flex-direction:column;gap:8px;font-size:12px;line-height:1.55;color:var(--text-dim)">
      <li><strong style="color:var(--text)">Never risk more than 1-2% of capital on one trade.</strong> A 50% loss needs a 100% gain to recover.</li>
      <li><strong style="color:var(--text)">Liquidity is a position, not a footnote.</strong> If you cannot exit in one day without moving the price, it is not a trade.</li>
      <li><strong style="color:var(--text)">Fees and tax eat 1% round-trip.</strong> A 2% target is not a trade; it is a donation.</li>
      <li><strong style="color:var(--text)">Valuation sets the floor, liquidity sets the ceiling.</strong> Cheap stocks stay cheap without a catalyst.</li>
      <li><strong style="color:var(--text)">A stop is a decision made when you are calm.</strong> Decide it before you buy, then honour it.</li>
      <li><strong style="color:var(--text)">Diversify across sectors, not across five hydropower stocks.</strong> They fall together.</li>
      <li><strong style="color:var(--text)">No leverage in a market with circuit breakers.</strong> A halt can wipe a margin account before you can react.</li>
      <li><strong style="color:var(--text)">Write down why you bought.</strong> If the reason disappears, so should the position.</li>
    </ol>
  </div>

  <div class="section-head"><h2>Position size</h2><span class="hint">risk-first calculator</span></div>
  <div class="card">
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
      <label style="display:flex;flex-direction:column;gap:4px">
        <span class="k" style="font-size:9.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em">Capital (Rs)</span>
        <input id="calc-capital" class="select" type="number" inputmode="decimal" value="100000" style="max-width:none;width:100%" />
      </label>
      <label style="display:flex;flex-direction:column;gap:4px">
        <span class="k" style="font-size:9.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em">Risk per trade (%)</span>
        <input id="calc-risk" class="select" type="number" inputmode="decimal" step="0.25" value="1.5" style="max-width:none;width:100%" />
      </label>
      <label style="display:flex;flex-direction:column;gap:4px">
        <span class="k" style="font-size:9.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em">Entry price</span>
        <input id="calc-entry" class="select" type="number" inputmode="decimal" value="500" style="max-width:none;width:100%" />
      </label>
      <label style="display:flex;flex-direction:column;gap:4px">
        <span class="k" style="font-size:9.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em">Stop price</span>
        <input id="calc-stop" class="select" type="number" inputmode="decimal" value="460" style="max-width:none;width:100%" />
      </label>
    </div>
    <div id="calc-out" style="margin-top:11px;padding:11px 12px;background:var(--surface-2);border:1px solid var(--line);border-radius:10px;font-size:12px;line-height:1.7"></div>
    <p class="note" style="margin:8px 0 0">Never let one position's stop-out cost more than the risk budget. Add brokerage and taxes on top.</p>
  </div>

  <div class="section-head"><h2>Real costs</h2><span class="hint">round trip</span></div>
  <div class="card tight">
    <div class="kv" style="grid-template-columns:1fr">
      ${[
        ["Broker commission", costs.broker],
        ["SEBON fee", costs.sebon],
        ["DP charge", costs.dp],
        ["Capital gains tax (individual)", costs.cgt_individual],
        ["Capital gains tax (institution)", costs.cgt_institution],
        ["Settlement", costs.settlement],
      ]
        .filter(([, v]) => v)
        .map(([k, v]) => `<div style="display:flex;justify-content:space-between;gap:12px;align-items:baseline"><span class="k">${esc(k)}</span><span class="v" style="font-size:11px;text-align:right">${esc(v)}</span></div>`)
        .join("")}
    </div>
    <div class="callout warn" style="margin-top:10px">${esc(costs.note || "")}</div>
  </div>

  <div class="section-head"><h2>How the scores work</h2><span class="hint">no black box</span></div>
  <div class="card">
    <div style="font-size:11.5px;color:var(--text-dim);line-height:1.6">
      <strong style="color:var(--text)">Short-term</strong> — momentum 30% · trend 20% · liquidity 20% · setup 15% · risk 15%.
      <br /><strong style="color:var(--text)">Long-term</strong> — valuation 30% · quality 25% · dividend 15% · growth 15% · balance sheet 15%.
    </div>
    <div class="note" style="margin-top:9px">
      Each input is converted to a percentile inside the listed universe, then weighted. Missing data is dropped and the remaining
      weights are renormalised, so a gap never silently becomes a zero. Flags (overvalued, loss-making, high NPL, spike) sit outside
      the score so they are visible rather than buried.
    </div>
    <div class="score-row" style="margin-top:12px">
      <span class="score-label">Example</span>
      <span class="score-track"><span class="score-fill" style="width:72%"></span></span>
      <span class="score-num">72</span>
    </div>
    <p class="note" style="margin:6px 0 0">72 = better than roughly seven out of ten listed stocks on the measured factors. Not a probability of gain.</p>
  </div>

  <div class="section-head"><h2>Why forecasts fail</h2><span class="hint">the honest part</span></div>
  <div class="card">
    <div style="display:flex;flex-direction:column;gap:9px">
      ${[
        ["Random walk", "At daily and weekly horizons, NEPSE is close to a random walk. Studies across markets find directional accuracy of 50-55% at best, and most of that edge dies out-of-sample."],
        ["Regime breaks", "A monetary-policy circular or a political shock changes the rules overnight. Models trained on the old regime fail exactly when it matters."],
        ["Survivorship", "Delisted and merged companies vanish from history. Backtests on today's list flatter themselves."],
        ["Costs and liquidity", "A backtest that ignores 1% friction and thin float will show profits that never existed."],
        ["Overfitting", "Tune enough parameters on one market and you will fit noise. Walk-forward validation is the only antidote."],
      ]
        .map(
          ([t, d]) => `<div>
            <div style="font-size:12px;font-weight:650;margin-bottom:2px">${esc(t)}</div>
            <div style="font-size:11.5px;color:var(--muted);line-height:1.55">${esc(d)}</div>
          </div>`
        )
        .join("")}
    </div>
  </div>

  <div class="section-head"><h2>Glossary</h2><span class="hint">tap to expand</span></div>
  <div>
    ${GLOSSARY.map(
      ([term, def]) => `
      <details class="driver">
        <summary class="driver-head">
          <span class="driver-name" style="font-size:12px">${esc(term)}</span>
          <span class="faint">${icon("chevron", 13)}</span>
        </summary>
        <div class="driver-body">${esc(def)}</div>
      </details>`
    ).join("")}
  </div>

  <div class="section-head"><h2>Sources</h2><span class="hint">every number has a home</span></div>
  <div class="card tight">
    <div class="rows">
      ${sources
        .map(
          (s) => `<a class="row" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">
            <div class="row-main">
              <div class="row-sym" style="font-size:12px;font-family:var(--sans);font-weight:650">${esc(s.name)}</div>
              <div class="row-name" style="max-width:240px">${esc(s.what)}</div>
            </div>
            <span class="faint">${icon("external", 14)}</span>
          </a>`
        )
        .join("")}
    </div>
  </div>

  <div class="card" style="border-color:rgba(245,183,61,0.25);background:linear-gradient(180deg,#141208,#0d0c08)">
    <div class="card-title" style="color:var(--amber)">Disclaimer</div>
    <p style="margin:0;font-size:11.5px;line-height:1.65;color:var(--text-dim)">
      Stocker is an educational research tool. It is not investment advice, not a recommendation, and not a solicitation.
      Data is collected from public sources and can be wrong, delayed or incomplete. Prices in Nepal can hit circuit breakers
      and become untradeable. Do your own work, size positions so you can survive being wrong, and consult a licensed advisor
      before risking money.
    </p>
    <p style="margin:9px 0 0;font-size:10.5px;color:var(--faint)">
      Built for Nepal. Data as of ${esc(ctx.meta.asOf || "—")}. Scores and forecasts are model output, not facts.
    </p>
  </div>`;
}
