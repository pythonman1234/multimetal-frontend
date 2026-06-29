// ─────────────────────────────────────────────────────────────
// App.jsx — Live prices + Live historical data from metalpriceapi.com
// src/App.jsx
// ─────────────────────────────────────────────────────────────
import { useState, useEffect, useCallback } from "react";
import "./App.css";

import { products } from "./data/products";
import { grades }   from "./data/grades";
import { calculateFloorPrice } from "./utils/floorCalculator";
import {
  fetchLiveMetalPrices,
  fetchHistoricalPrices,
  fetchUsdInrRate,
  FALLBACK_PRICES_INR,
  FALLBACK_HISTORY,
} from "./utils/metalPrices";

import PricePrediction       from "./components/PricePrediction";
import PurchaseRecommendation from "./components/PurchaseRecommendation";

const METAL_COLORS = {
  copper: "#d97b36", nickel: "#9ca3af", zinc: "#6ec6a8",
  tin: "#9fa8da", aluminium: "#b0bec5", iron: "#bcaaa4",
};

function DualPrice({ inr, usdInr, decimals = 2 }) {
  const usd = usdInr ? inr / usdInr : null;
  return (
    <span>
      ₹{Number(inr).toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
      {usd !== null && (
        <span style={{ display: "block", fontSize: "0.72em", opacity: 0.7, marginTop: 2 }}>
          ${usd.toFixed(decimals)} USD
        </span>
      )}
    </span>
  );
}

export default function App() {
  const [selectedProduct, setSelectedProduct] = useState("");
  const [quotePrice, setQuotePrice]           = useState("");

  // ── Prices & Rates ──
  const [usdInr,       setUsdInr]       = useState(null);
  const [prices,       setPrices]       = useState(FALLBACK_PRICES_INR);
  const [priceHistory, setPriceHistory] = useState(FALLBACK_HISTORY);  // { copper:[...], ... }
  const [priceSource,  setPriceSource]  = useState("fallback");
  const [histSource,   setHistSource]   = useState("fallback");
  const [priceTimestamp, setPriceTimestamp] = useState(null);
  const [loading,      setLoading]      = useState(true);
  const [lastRefresh,  setLastRefresh]  = useState(null);

  const fetchAllData = useCallback(async () => {
    setLoading(true);
    try {
      const exchangeKey = import.meta.env.VITE_EXCHANGE_API_KEY;
      const metalKey    = import.meta.env.VITE_METAL_PRICE_API_KEY;

      // 1. USD/INR rate first (needed for conversion)
      const rate = await fetchUsdInrRate(exchangeKey);
      setUsdInr(rate);

      // 2. Today's live prices
      const { prices: livePrices, source, timestamp } = await fetchLiveMetalPrices(metalKey, rate);
      setPrices(livePrices);
      setPriceSource(source);
      setPriceTimestamp(timestamp);

      // 3. 30-day historical prices (for chart & prediction)
      const { history, source: hSrc } = await fetchHistoricalPrices(metalKey, rate, 30);
      setPriceHistory(history);
      setHistSource(hSrc);

      setLastRefresh(new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }));
    } catch (err) {
      console.error("fetchAllData error:", err);
      setUsdInr(84.5);
      setPrices(FALLBACK_PRICES_INR);
      setPriceHistory(FALLBACK_HISTORY);
      setPriceSource("fallback");
      setHistSource("fallback");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllData();
    const interval = setInterval(fetchAllData, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [fetchAllData]);

  const rateReady = !!usdInr;
  const product   = products.find((p) => p.id === Number(selectedProduct));
  const grade     = product ? grades.find((g) => g.id === product.gradeId) : null;
  const result    = product && grade ? calculateFloorPrice(grade, prices, product.spread) : null;
  const approved  = quotePrice && result && Number(quotePrice) >= result.floorPrice;
  const difference = quotePrice && result ? Number(quotePrice) - result.floorPrice : 0;

  const fmt = (n, d = 0) =>
    Number(n).toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });

  const inputStyle = {
    padding: "6px 10px", borderRadius: "8px",
    border: "0.5px solid rgba(255,255,255,0.15)",
    background: "rgba(255,255,255,0.07)", color: "inherit",
    fontSize: "13px", width: "100%",
  };

  return (
    <div className="app">
      <div className="blob blob1" />
      <div className="blob blob2" />
      <div className="container">

        {/* ── Hero ── */}
        <div className="hero">
          <p className="hero-eyebrow">Floor Price Intelligence</p>
          <h1>MULTIMETALS LIMITED</h1>
          <p>Real-time metal cost simulation, floor pricing & purchase advisory</p>
          <div className="hero-badges">
            <span className={`badge ${priceSource === "live" ? "badge-live" : ""}`}>
              {priceSource === "live" ? "🟢 Live Prices" : "🟡 Demo Prices"}
            </span>
            <span className={`badge ${histSource === "live" ? "badge-live" : ""}`}>
              {histSource === "live" ? "🟢 Live History" : "🟡 Demo History"}
            </span>
            {rateReady && (
              <span className="badge badge-rate">💱 1 USD = ₹{fmt(usdInr, 2)}</span>
            )}
            {lastRefresh && <span className="badge">🕐 {lastRefresh}</span>}
          </div>
        </div>

        {/* ── Market Data Panel ── */}
        <div className="glass">
          <div className="glass-header">
            <span className="glass-title">📊 Live Market Prices</span>
            <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
              {priceSource === "live" && priceTimestamp && (
                <span className="tag">LME · {priceTimestamp}</span>
              )}
              {priceSource === "fallback" && (
                <span className="tag" style={{ color: "#f5c97a" }}>
                  Demo — add VITE_METAL_PRICE_API_KEY in .env
                </span>
              )}
              <button onClick={fetchAllData} disabled={loading}
                style={{ padding: "6px 14px", borderRadius: "8px",
                  border: "1px solid rgba(255,255,255,0.12)",
                  background: "rgba(255,255,255,0.06)", color: "inherit",
                  cursor: loading ? "not-allowed" : "pointer",
                  fontSize: "12px", opacity: loading ? 0.5 : 1 }}>
                {loading ? "⟳ Fetching..." : "⟳ Refresh"}
              </button>
            </div>
          </div>

          <p style={{ fontSize: "13px", opacity: 0.6, marginBottom: "18px" }}>
            Prices in ₹ INR/kg · Edit manually to override live values
          </p>

          <div className="stats">
            {Object.entries(prices).map(([metal, price]) => (
              <div className="card" key={metal}
                style={{ borderTop: `2px solid ${METAL_COLORS[metal]}33` }}>
                <span className="card-label" style={{ color: METAL_COLORS[metal], opacity: 0.9 }}>
                  {metal.charAt(0).toUpperCase() + metal.slice(1)}
                </span>
                <input type="number" value={price}
                  onChange={(e) => {
                    setPrices((prev) => ({ ...prev, [metal]: Number(e.target.value) }));
                    setPriceSource("manual");
                  }} style={inputStyle} />
                {rateReady && (
                  <p style={{ marginTop: 6, fontSize: "0.78em", opacity: 0.6 }}>
                    ≈ ${(price / usdInr).toFixed(2)} USD/kg
                  </p>
                )}
              </div>
            ))}

            <div className="card floor">
              <span className="card-label">Exchange Rate</span>
              <h2>{loading ? "⟳" : rateReady ? `₹${fmt(usdInr, 2)}` : "—"}</h2>
              <p style={{ fontSize: "0.72em", opacity: 0.6, marginTop: 4 }}>1 USD =</p>
              <p style={{ marginTop: "10px", fontSize: "12px",
                color: priceSource === "live" ? "#1D9E75" : "#f5c97a" }}>
                {priceSource === "live" ? "🟢 Live" : "🟡 Fallback"} ·{" "}
                {histSource === "live" ? "🟢 Live History" : "🟡 Demo History"}
              </p>
            </div>
          </div>

          {priceSource !== "live" && (
            <div style={{ marginTop: "12px", padding: "12px 16px", borderRadius: "10px",
              background: "rgba(245,201,122,0.08)", border: "1px solid rgba(245,201,122,0.2)",
              fontSize: "12px", opacity: 0.85 }}>
              💡 <strong>Live prices + history chahiye?</strong>{" "}
              <code>README.md</code> dekho — free signup at{" "}
              <strong>metalpriceapi.com</strong>, key <code>.env</code> mein daalo.
            </div>
          )}
        </div>

        {/* ── Stats ── */}
        <div className="stats">
          <div className="card">
            <span className="card-label">Total Products</span>
            <h2>{products.length}</h2>
          </div>
          <div className="card">
            <span className="card-label">Metal Grades</span>
            <h2>{grades.length}</h2>
          </div>
          <div className="card floor">
            <span className="card-label">Data Source</span>
            <h2 style={{ fontSize: "1.3rem" }}>
              {loading ? "LOADING" : priceSource === "live" ? "LIVE API" : "DEMO"}
            </h2>
          </div>
        </div>

        {/* ── Product Selection ── */}
        <div className="glass">
          <label>Select Product for Floor Price Calculation</label>
          <select value={selectedProduct}
            onChange={(e) => { setSelectedProduct(e.target.value); setQuotePrice(""); }}>
            <option value="">— Choose a Product —</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>

        {product && grade && result && (
          <>
            <div className="two-col">
              <div className="glass" style={{ marginBottom: 0 }}>
                <h3 style={{ marginBottom: "16px" }}>📋 Product Details</h3>
                <div className="info-table">
                  {[
                    ["Product", product.name],
                    ["Grade",   grade.name],
                    ["Spread",  `₹${fmt(product.spread, 2)}${rateReady ? ` ($${(product.spread / usdInr).toFixed(2)})` : ""}`],
                  ].map(([k, v]) => (
                    <div className="info-row" key={k}>
                      <span>{k}</span><strong>{v}</strong>
                    </div>
                  ))}
                </div>
              </div>

              <div className="glass" style={{ marginBottom: 0 }}>
                <h3 style={{ marginBottom: "16px" }}>⚗️ Grade Composition</h3>
                <div className="composition-bars">
                  {["copper","nickel","zinc","tin","aluminium","iron"].map((m) => {
                    const pct = grade[m] || 0;
                    if (!pct) return null;
                    return (
                      <div className="comp-row" key={m}>
                        <span className="comp-label">{m.slice(0,3).toUpperCase()}</span>
                        <div className="comp-bar-track">
                          <div className={`comp-bar comp-bar--${m}`} style={{ width: `${pct}%` }} />
                        </div>
                        <span className="comp-pct">{pct}%</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="stats">
              <div className="card">
                <span className="card-label">Metal Cost</span>
                <h2><DualPrice inr={result.metalCost} usdInr={usdInr} /></h2>
              </div>
              <div className="card">
                <span className="card-label">Melt Loss (3%)</span>
                <h2><DualPrice inr={result.meltLoss} usdInr={usdInr} /></h2>
              </div>
              <div className="card floor">
                <span className="card-label">Floor Price / kg</span>
                <h2><DualPrice inr={result.floorPrice} usdInr={usdInr} /></h2>
              </div>
            </div>

            <div className="glass">
              <h3 style={{ marginBottom: "18px" }}>📐 Cost Breakdown</h3>
              <div className="breakdown-table">
                {["copper","nickel","zinc","tin","aluminium","iron"].map((m) => {
                  const pct = grade[m] || 0;
                  if (!pct) return null;
                  const val = (pct * prices[m]) / 100;
                  return (
                    <div className="breakdown-row" key={m}>
                      <span className="breakdown-label">
                        <span className="pct-badge">{pct}%</span>
                        {m.charAt(0).toUpperCase() + m.slice(1)} @ ₹{fmt(prices[m])}/kg
                      </span>
                      <span className="breakdown-value">
                        ₹{fmt(val, 2)}
                        {rateReady && <em className="usd-tag">${(val/usdInr).toFixed(2)}</em>}
                      </span>
                    </div>
                  );
                })}
                <div className="breakdown-divider" />
                {[["Metal Cost", result.metalCost], ["Melt Loss (3%)", result.meltLoss], ["Spread", product.spread]].map(([k,v]) => (
                  <div className="breakdown-row" key={k}>
                    <span className="breakdown-label">{k}</span>
                    <span className="breakdown-value">
                      ₹{fmt(v, 2)}
                      {rateReady && <em className="usd-tag">${(v/usdInr).toFixed(2)}</em>}
                    </span>
                  </div>
                ))}
                <div className="breakdown-row breakdown-total">
                  <span className="breakdown-label">🏁 Floor Price / kg</span>
                  <span className="breakdown-value">
                    ₹{fmt(result.floorPrice, 2)}
                    {rateReady && <em className="usd-tag">${(result.floorPrice/usdInr).toFixed(2)}</em>}
                  </span>
                </div>
              </div>
            </div>

            <div className="glass">
              <label>Validate Quotation Price (₹ INR/kg)</label>
              <input type="number" placeholder="Enter customer quote price in ₹"
                value={quotePrice} onChange={(e) => setQuotePrice(e.target.value)} />
              {quotePrice && (
                <>
                  <div className={approved ? "status success" : "status danger"}>
                    {approved ? "✅ Quote Above Floor · Auto Approved" : "⚠ Quote Below Floor · MD Approval Required"}
                  </div>
                  <div className="diff-card" style={{ marginTop: "16px" }}>
                    <div className="diff-card-inner">
                      <div className="diff-block">
                        <span className="card-label">Difference (INR)</span>
                        <h2 style={{ color: difference >= 0 ? "#22c55e" : "#ef4444" }}>
                          {difference >= 0 ? "+" : ""}₹{fmt(difference, 2)}
                        </h2>
                      </div>
                      {rateReady && (
                        <div className="diff-block diff-block--usd">
                          <span className="card-label">Difference (USD)</span>
                          <h2 style={{ color: difference >= 0 ? "#22c55e" : "#ef4444" }}>
                            {difference >= 0 ? "+" : ""}${(difference / usdInr).toFixed(2)}
                          </h2>
                        </div>
                      )}
                    </div>
                    <div className="diff-meta">
                      <span>Floor: ₹{fmt(result.floorPrice, 2)}</span>
                      <span>Quote: ₹{fmt(Number(quotePrice), 2)}</span>
                      <span>Margin: {result.floorPrice > 0 ? ((difference / result.floorPrice) * 100).toFixed(1) : 0}%</span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </>
        )}

        {/* ── Price Prediction + MOQ — receives live history ── */}
        <PricePrediction prices={prices} priceHistory={priceHistory} histSource={histSource} usdInr={usdInr} />

        {/* ── Purchase Recommendation ── */}
        <PurchaseRecommendation prices={prices} usdInr={usdInr} />

      </div>
    </div>
  );
}
