// ─────────────────────────────────────────────────────────────
// PricePrediction.jsx — Real API History + Live Prediction
// src/components/PricePrediction.jsx
// ─────────────────────────────────────────────────────────────
import { useState, useEffect, useRef, useMemo } from "react";
import {
  linearRegPredict,
  rankMetalsToBuy,
  getTrend,
  METAL_PURITY,
  MARKET_CONTEXT,
} from "../utils/metalAdvisor";
import { FALLBACK_HISTORY } from "../utils/metalPrices";

const MOQ       = { copper: 100, nickel: 50, zinc: 200, tin: 25, aluminium: 200, iron: 500 };
const LEAD_TIME = { copper: 7, nickel: 14, zinc: 5, tin: 10, aluminium: 5, iron: 3 };

const METAL_COLORS = {
  copper: "#d97b36", nickel: "#9ca3af", zinc: "#6ec6a8",
  tin: "#9fa8da", aluminium: "#b0bec5", iron: "#bcaaa4",
};

const VOL_LABEL = (v) =>
  v > 25 ? "Very High" : v > 18 ? "High" : v > 12 ? "Medium" : "Low";

export default function PricePrediction({ prices, priceHistory, histSource, usdInr }) {
  const [selectedMetal, setSelectedMetal] = useState("copper");
  const [daysAhead,     setDaysAhead]     = useState(14);
  const [activeTab,     setActiveTab]     = useState("chart");

  const chartRef      = useRef(null);
  const chartInstance = useRef(null);
  const ChartJS       = useRef(null);

  const metals    = ["copper", "nickel", "zinc", "tin", "aluminium", "iron"];
  const rateReady = !!usdInr;
  const price     = prices[selectedMetal] || 0;

  // Use real API history; fall back to FALLBACK_HISTORY if missing
  const history = useMemo(() => {
    const h = priceHistory?.[selectedMetal];
    return h?.length >= 5 ? h : (FALLBACK_HISTORY[selectedMetal] ?? [price]);
  }, [priceHistory, selectedMetal, price]);

  // Forecast from real history data
  const predictions = useMemo(
    () => linearRegPredict(history, daysAhead),
    [history, daysAhead]
  );

  const lastPredicted = predictions[predictions.length - 1] ?? price;
  const trend  = getTrend(price, lastPredicted);
  const change = lastPredicted - price;

  // Compute stats from real history for display
  const histStats = useMemo(() => {
    if (history.length < 2) return {};
    const returns = [];
    for (let i = 1; i < history.length; i++) {
      if (history[i - 1] > 0) returns.push((history[i] - history[i - 1]) / history[i - 1]);
    }
    const meanRet = returns.length ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
    const variance = returns.length ? returns.reduce((s, r) => s + (r - meanRet) ** 2, 0) / returns.length : 0;
    const annVol   = Math.round(Math.sqrt(variance) * Math.sqrt(252) * 100);
    const hi30 = Math.max(...history);
    const lo30 = Math.min(...history);
    const sma5  = Math.round(history.slice(-5).reduce((a, b) => a + b, 0) / Math.min(5, history.length));
    const sma14 = Math.round(history.slice(-14).reduce((a, b) => a + b, 0) / Math.min(14, history.length));
    return { annVol, hi30, lo30, sma5, sma14, dataPoints: history.length };
  }, [history]);

  // Rankings with real history
  const rankings = useMemo(
    () => rankMetalsToBuy(prices, MOQ, {}, LEAD_TIME, priceHistory ?? FALLBACK_HISTORY),
    [prices, priceHistory]
  );

  // Chart labels
  const histLabels = history.map((_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (history.length - 1 - i));
    return i % 5 === 0 || i === history.length - 1
      ? `${d.getDate()}/${d.getMonth() + 1}` : "";
  });
  const predLabels = Array.from({ length: daysAhead }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i + 1);
    return (i + 1) % 5 === 0 || i === daysAhead - 1
      ? `+${d.getDate()}/${d.getMonth() + 1}` : "";
  });

  const allLabels      = [...histLabels, ...predLabels];
  const historicalData = [...history, ...Array(daysAhead).fill(null)];
  const predData       = [...Array(history.length - 1).fill(null), history[history.length - 1], ...predictions];

  useEffect(() => {
    if (activeTab !== "chart") return;
    let cancelled = false;

    const initChart = async () => {
      if (!ChartJS.current) {
        const mod = await import("chart.js/auto");
        if (cancelled) return;
        ChartJS.current = mod.default;
      }
      if (!chartRef.current || cancelled) return;
      if (chartInstance.current) {
        try { chartInstance.current.destroy(); } catch (_) {}
        chartInstance.current = null;
      }

      const mc = METAL_COLORS[selectedMetal] ?? "#378ADD";

      chartInstance.current = new ChartJS.current(chartRef.current, {
        type: "line",
        data: {
          labels: allLabels,
          datasets: [
            {
              label: `${selectedMetal} actual (${histSource === "live" ? "LME live" : "demo"})`,
              data: historicalData,
              borderColor: mc,
              backgroundColor: mc + "14",
              borderWidth: 2.5,
              pointRadius: 0,
              pointHoverRadius: 5,
              tension: 0.35,
              fill: true,
              spanGaps: false,
            },
            {
              label: "Forecast (EWMA + real trend)",
              data: predData,
              borderColor: "#1D9E75",
              backgroundColor: "rgba(29,158,117,0.06)",
              borderWidth: 2.5,
              borderDash: [7, 4],
              pointRadius: 0,
              pointHoverRadius: 5,
              tension: 0.35,
              fill: true,
              spanGaps: false,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 400, easing: "easeInOutQuart" },
          interaction: { mode: "index", intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: "rgba(12,14,22,0.95)",
              borderColor: "rgba(255,255,255,0.1)",
              borderWidth: 1,
              padding: 12,
              callbacks: {
                label: (ctx) => {
                  if (ctx.parsed.y == null) return "";
                  const inr = `₹${Math.round(ctx.parsed.y).toLocaleString("en-IN")}`;
                  const usd = rateReady ? `  ($${(ctx.parsed.y / usdInr).toFixed(2)})` : "";
                  return `  ${ctx.dataset.label.split("(")[0].trim()}: ${inr}${usd}`;
                },
              },
            },
          },
          scales: {
            x: {
              ticks: { font: { size: 10 }, maxRotation: 0, color: "#4b5563" },
              grid: { color: "rgba(255,255,255,0.03)" },
            },
            y: {
              position: "right",
              ticks: {
                font: { size: 10 }, color: "#4b5563",
                callback: (v) => "₹" + Math.round(v).toLocaleString("en-IN"),
              },
              grid: { color: "rgba(255,255,255,0.04)" },
            },
          },
        },
      });
    };

    initChart();
    return () => {
      cancelled = true;
      if (chartInstance.current) {
        try { chartInstance.current.destroy(); } catch (_) {}
        chartInstance.current = null;
      }
    };
  }, [selectedMetal, daysAhead, history, predictions, rateReady, activeTab, histSource]);

  const trendColor = trend.label === "Rising" ? "#ff6b6b"
    : trend.label === "Falling" ? "#22c55e" : "#6b7280";

  const tabBtn = (id) => ({
    padding: "7px 16px", borderRadius: "8px", border: "none", cursor: "pointer",
    fontWeight: 500, fontSize: "13px", transition: "all 0.2s",
    background: activeTab === id ? "rgba(29,158,117,0.25)" : "rgba(255,255,255,0.06)",
    color: activeTab === id ? "#1D9E75" : "rgba(255,255,255,0.55)",
  });

  const maxScore = rankings[0]?.score ?? 1;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>

      {/* ════════ PRICE PREDICTION CHART ════════ */}
      <div className="glass">
        <div style={{ display: "flex", justifyContent: "space-between",
          alignItems: "flex-start", flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
          <div>
            <h3 style={{ marginBottom: "4px" }}>📈 Price Prediction Engine</h3>
            <p style={{ fontSize: "12px", opacity: 0.5 }}>
              {histSource === "live"
                ? `Real LME prices via metalpriceapi.com · EWMA + actual trend forecast`
                : `Demo history · Add VITE_METAL_PRICE_API_KEY for real LME data`}
            </p>
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            <button style={tabBtn("chart")}        onClick={() => setActiveTab("chart")}>📊 Chart</button>
            <button style={tabBtn("fundamentals")} onClick={() => setActiveTab("fundamentals")}>🌐 Market Intel</button>
          </div>
        </div>

        {/* Metal pills */}
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "14px" }}>
          {metals.map((m) => (
            <button key={m} onClick={() => setSelectedMetal(m)}
              style={{ padding: "6px 14px", borderRadius: "20px", border: "none",
                cursor: "pointer", fontSize: "13px", fontWeight: 500, transition: "all 0.18s",
                background: selectedMetal === m ? METAL_COLORS[m] + "30" : "rgba(255,255,255,0.06)",
                color: selectedMetal === m ? METAL_COLORS[m] : "rgba(255,255,255,0.55)",
                border: selectedMetal === m ? `1px solid ${METAL_COLORS[m]}55` : "1px solid transparent",
              }}>
              {m.charAt(0).toUpperCase() + m.slice(1)}
            </button>
          ))}
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "12px", opacity: 0.5 }}>Forecast: {daysAhead}d</span>
            <input type="range" min={7} max={30} step={1} value={daysAhead}
              onChange={(e) => setDaysAhead(Number(e.target.value))}
              style={{ width: "100px", accentColor: "#1D9E75" }} />
          </div>
        </div>

        {/* KPI row */}
        <div className="stats" style={{ marginBottom: "16px" }}>
          <div className="card">
            <span className="card-label">Live Price</span>
            <h2 style={{ color: METAL_COLORS[selectedMetal] }}>
              ₹{price.toLocaleString("en-IN")}
            </h2>
            {rateReady && <p style={{ fontSize: "0.75em", opacity: 0.6, marginTop: 3 }}>
              ${(price / usdInr).toFixed(2)} USD/kg
            </p>}
            <p style={{ fontSize: "0.7em", opacity: 0.45, marginTop: 4 }}>
              {histSource === "live" ? "🟢 LME live" : "🟡 Demo"}
            </p>
          </div>
          <div className="card">
            <span className="card-label">{daysAhead}-Day Forecast</span>
            <h2>₹{lastPredicted.toLocaleString("en-IN")}</h2>
            {rateReady && <p style={{ fontSize: "0.75em", opacity: 0.6, marginTop: 3 }}>
              ${(lastPredicted / usdInr).toFixed(2)} USD/kg
            </p>}
            <p style={{ fontSize: "0.7em", opacity: 0.45, marginTop: 4 }}>
              EWMA + real trend
            </p>
          </div>
          <div className="card">
            <span className="card-label">Expected Change</span>
            <h2 style={{ color: trendColor }}>
              {trend.icon} {change >= 0 ? "+" : ""}₹{Math.abs(Math.round(change)).toLocaleString("en-IN")}
            </h2>
            <p style={{ fontSize: "0.75em", color: trendColor, marginTop: 3 }}>
              {trend.label} · {Math.abs(trend.pct).toFixed(2)}%
            </p>
          </div>
          <div className="card floor">
            <span className="card-label">30d Volatility</span>
            <h2 style={{ fontSize: "1.35rem" }}>{VOL_LABEL(histStats.annVol ?? 0)}</h2>
            <p style={{ fontSize: "0.75em", opacity: 0.6, marginTop: 3 }}>
              σ ≈ {histStats.annVol ?? "—"}% p.a.
              {histStats.dataPoints && ` · ${histStats.dataPoints} days`}
            </p>
          </div>
        </div>

        {/* Tech levels row */}
        {histStats.hi30 && (
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "14px" }}>
            {[
              { label: "30d High",   val: `₹${(histStats.hi30).toLocaleString("en-IN")}` },
              { label: "30d Low",    val: `₹${(histStats.lo30).toLocaleString("en-IN")}` },
              { label: "SMA-5",      val: `₹${(histStats.sma5).toLocaleString("en-IN")}` },
              { label: "SMA-14",     val: `₹${(histStats.sma14).toLocaleString("en-IN")}` },
              { label: "RSI-14",     val: (() => {
                const rec = rankings.find(r => r.metal === selectedMetal);
                return rec ? `${rec.rsi} — ${rec.rsiLabel}` : "—";
              })() },
              { label: "vs 30d Avg", val: (() => {
                const rec = rankings.find(r => r.metal === selectedMetal);
                if (!rec) return "—";
                return `${rec.premiumToAvg >= 0 ? "+" : ""}${rec.premiumToAvg}%`;
              })() },
            ].map(({ label, val }) => (
              <div key={label} style={{ padding: "6px 12px", borderRadius: "8px",
                background: "rgba(255,255,255,0.04)", fontSize: "12px" }}>
                <span style={{ opacity: 0.5, marginRight: 6 }}>{label}:</span>
                <strong>{val}</strong>
              </div>
            ))}
          </div>
        )}

        {/* Chart */}
        {activeTab === "chart" && (
          <>
            <div style={{ display: "flex", gap: "20px", marginBottom: "8px",
              fontSize: "12px", opacity: 0.55 }}>
              <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <span style={{ width: 18, height: 2, background: METAL_COLORS[selectedMetal],
                  display: "inline-block", borderRadius: 2 }} />
                Actual 30d ({histSource === "live" ? "LME via API" : "demo data"})
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <span style={{ width: 18, height: 2, background: "#1D9E75",
                  display: "inline-block", borderRadius: 2 }} />
                Forecast {daysAhead}d (EWMA + real slope)
              </span>
            </div>
            <div style={{ position: "relative", width: "100%", height: "300px" }}>
              <canvas ref={chartRef} />
            </div>
          </>
        )}

        {/* Market Intel */}
        {activeTab === "fundamentals" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {metals.map((m) => {
              const rec = rankings.find(r => r.metal === m);
              if (!rec) return null;
              return (
                <div key={m} onClick={() => setSelectedMetal(m)}
                  style={{ padding: "14px 16px", borderRadius: "12px", cursor: "pointer",
                    background: "rgba(255,255,255,0.03)",
                    border: selectedMetal === m
                      ? `1.5px solid ${METAL_COLORS[m]}55`
                      : "1px solid rgba(255,255,255,0.07)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between",
                    alignItems: "center", marginBottom: "6px" }}>
                    <span style={{ fontWeight: 700, textTransform: "capitalize",
                      color: METAL_COLORS[m], fontSize: "14px" }}>{m}</span>
                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      <span style={{ fontSize: "11px", color: rec.trendColor, fontWeight: 600 }}>
                        {rec.trendLabel}
                      </span>
                      <span style={{ fontSize: "11px", padding: "2px 8px", borderRadius: "5px",
                        background: rec.buySignalColor + "22", color: rec.buySignalColor,
                        fontWeight: 600 }}>
                        {rec.buySignal}
                      </span>
                    </div>
                  </div>
                  <p style={{ fontSize: "12px", opacity: 0.6, marginBottom: "8px", lineHeight: "1.5" }}>
                    {MARKET_CONTEXT[m]}
                  </p>
                  <div style={{ display: "flex", gap: "14px", fontSize: "11px", opacity: 0.5, flexWrap: "wrap" }}>
                    <span>Vol: {VOL_LABEL(rec.annualisedVol)} ({rec.annualisedVol}% p.a.)</span>
                    <span>RSI: {rec.rsi} · {rec.rsiLabel}</span>
                    <span>30d avg premium: {rec.premiumToAvg >= 0 ? "+" : ""}{rec.premiumToAvg}%</span>
                    <span>Support: ₹{rec.support.toLocaleString("en-IN")}</span>
                    <span>Resistance: ₹{rec.resistance.toLocaleString("en-IN")}</span>
                    <span style={{ color: "#6b7280" }}>
                      Data: {rec.histDataPoints} day{rec.histDataPoints !== 1 ? "s" : ""}
                      {histSource === "live" ? " (LME)" : " (demo)"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <p style={{ marginTop: "12px", fontSize: "11px", opacity: 0.4 }}>
          {histSource === "live"
            ? "History: metalpriceapi.com /v1/timeframe (real LME daily closes). Forecast: EWMA mean-reversion + actual price slope."
            : "Add VITE_METAL_PRICE_API_KEY in .env for real LME data. Currently using demo history."}
        </p>
      </div>

      {/* ════════ MOQ PROCUREMENT RANKING ════════ */}
      <div className="glass">
        <h3 style={{ marginBottom: "6px" }}>⚖️ MOQ Procurement Priority</h3>
        <p style={{ fontSize: "13px", opacity: 0.55, marginBottom: "20px" }}>
          Score derived from real price data · Urgency (40) + Trend from LME history (20)
          + Volatility (15) + Value/₹ (25)
        </p>

        {rankings.map((item, idx) => {
          const isBest = idx === 0;
          const barPct = Math.round((item.score / maxScore) * 100);

          return (
            <div key={item.metal} style={{ marginBottom: "14px", padding: "16px",
              borderRadius: "12px",
              border: isBest ? `1.5px solid ${METAL_COLORS[item.metal]}66` : "1px solid rgba(255,255,255,0.07)",
              background: isBest ? METAL_COLORS[item.metal] + "0c" : "rgba(255,255,255,0.02)" }}>

              {/* Header */}
              <div style={{ display: "flex", justifyContent: "space-between",
                alignItems: "center", marginBottom: "10px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <span style={{ fontWeight: 700, fontSize: "15px", minWidth: "24px",
                    color: isBest ? METAL_COLORS[item.metal] : "rgba(255,255,255,0.3)" }}>
                    {isBest ? "★" : idx + 1}
                  </span>
                  <span style={{ fontWeight: 700, textTransform: "capitalize",
                    color: METAL_COLORS[item.metal], fontSize: "15px" }}>
                    {item.metal}
                  </span>
                  {isBest && (
                    <span style={{ fontSize: "11px", padding: "3px 10px", borderRadius: "6px",
                      background: "rgba(29,158,117,0.15)", color: "#1D9E75", fontWeight: 600 }}>
                      Top Priority
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  <span style={{ fontSize: "12px", color: item.trendColor, fontWeight: 500 }}>
                    {item.trendLabel}
                  </span>
                  <span style={{ padding: "3px 10px", borderRadius: "6px", fontSize: "12px",
                    fontWeight: 600, background: item.buySignalColor + "22",
                    color: item.buySignalColor, border: `1px solid ${item.buySignalColor}44` }}>
                    {item.buySignal}
                  </span>
                </div>
              </div>

              {/* Score bar */}
              <div style={{ marginBottom: "12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between",
                  fontSize: "11px", opacity: 0.55, marginBottom: "4px" }}>
                  <span>Priority Score</span>
                  <span style={{ fontWeight: 600, color: item.buySignalColor }}>{item.score}/100</span>
                </div>
                <div style={{ height: "6px", borderRadius: "3px",
                  background: "rgba(255,255,255,0.07)", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${barPct}%`, borderRadius: "3px",
                    background: item.buySignalColor, transition: "width 0.5s ease" }} />
                </div>
              </div>

              {/* Score breakdown */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)",
                gap: "8px", marginBottom: "12px" }}>
                {[
                  { label: "Urgency",      val: item.urgencyScore,  max: 40, tip: "Stock vs lead time" },
                  { label: "Price Trend",  val: item.trendScore,    max: 20, tip: `Slope: ${item.slopePct >= 0 ? "+" : ""}${(item.slopePct).toFixed(3)}%/day from real data` },
                  { label: "Volatility",   val: item.volScore,      max: 15, tip: `${item.annualisedVol}% p.a. from API history` },
                  { label: "Value/₹",      val: item.valueNorm,     max: 25, tip: `Purity ${item.purity}%` },
                ].map(({ label, val, max, tip }) => (
                  <div key={label} style={{ background: "rgba(255,255,255,0.04)",
                    borderRadius: "8px", padding: "8px 10px" }} title={tip}>
                    <p style={{ fontSize: "10px", opacity: 0.5, marginBottom: "3px",
                      textTransform: "uppercase", letterSpacing: "0.4px" }}>{label}</p>
                    <p style={{ fontSize: "14px", fontWeight: 600 }}>
                      {val}<span style={{ fontSize: "10px", opacity: 0.4 }}>/{max}</span>
                    </p>
                    <p style={{ fontSize: "10px", opacity: 0.4, marginTop: 2 }}>{tip}</p>
                  </div>
                ))}
              </div>

              {/* Key facts chips */}
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {[
                  { label: "Price",      val: `₹${item.price.toLocaleString("en-IN")}/kg${rateReady ? ` ($${(item.price/usdInr).toFixed(2)})` : ""}` },
                  { label: "MOQ",        val: `${item.moqKg} kg` },
                  { label: "MOQ Cost",   val: `₹${Math.round(item.moqCostINR).toLocaleString("en-IN")}${rateReady ? ` ($${Math.round(item.moqCostINR/usdInr).toLocaleString("en-IN")})` : ""}` },
                  { label: "Lead Time",  val: `${item.lt}d` },
                  { label: "Stock Left", val: item.daysStock >= 99 ? "∞" : `${item.daysStock}d`, urgent: item.daysStock < item.lt },
                  { label: "30d Vol",    val: `${item.annualisedVol}% p.a.` },
                  { label: "RSI",        val: `${item.rsi} · ${item.rsiLabel}`, rsiColor: item.rsiColor },
                  { label: "Support",    val: `₹${item.support.toLocaleString("en-IN")}` },
                  { label: "Resistance", val: `₹${item.resistance.toLocaleString("en-IN")}` },
                  { label: "SMA-5",      val: `₹${item.sma5?.toLocaleString("en-IN")}` },
                  { label: "SMA-14",     val: `₹${item.sma14?.toLocaleString("en-IN")}` },
                ].map(({ label, val, urgent, rsiColor }) => (
                  <div key={label} style={{ padding: "5px 10px", borderRadius: "6px",
                    background: "rgba(255,255,255,0.04)",
                    border: urgent ? "1px solid rgba(255,107,107,0.3)" : "none" }}>
                    <p style={{ fontSize: "10px", opacity: 0.45, marginBottom: "2px" }}>{label}</p>
                    <p style={{ fontSize: "12px", fontWeight: 600,
                      color: urgent ? "#ff6b6b" : rsiColor ?? "inherit" }}>{val}</p>
                  </div>
                ))}
              </div>

              {/* Urgency warnings */}
              {item.urgencyDays < 0 && (
                <div style={{ marginTop: "10px", padding: "8px 12px", borderRadius: "8px",
                  background: "rgba(163,45,45,0.15)", border: "1px solid rgba(163,45,45,0.3)",
                  fontSize: "12px", color: "#ff6b6b" }}>
                  ⚠ Stock exhausts {Math.abs(item.urgencyDays)}d <em>before</em> supplier can deliver.
                  Order {item.moqKg} kg immediately.
                </div>
              )}
              {item.urgencyDays >= 0 && item.urgencyDays < 7 && (
                <div style={{ marginTop: "10px", padding: "8px 12px", borderRadius: "8px",
                  background: "rgba(245,201,122,0.10)", border: "1px solid rgba(245,201,122,0.2)",
                  fontSize: "12px", color: "#f5c97a" }}>
                  📅 Only {item.urgencyDays}d buffer beyond lead time — place order within 2–3 days.
                </div>
              )}
            </div>
          );
        })}

        <p style={{ fontSize: "11px", opacity: 0.4, marginTop: "4px" }}>
          {histSource === "live"
            ? "Trend score & volatility computed from real LME history via metalpriceapi.com /v1/timeframe."
            : "Add VITE_METAL_PRICE_API_KEY to get trend/vol from real LME data instead of demo history."}
        </p>
      </div>
    </div>
  );
}
