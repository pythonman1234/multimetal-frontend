// ─────────────────────────────────────────────────────────────
// PurchaseRecommendation.jsx — Complete & Fixed
// src/components/PurchaseRecommendation.jsx
// ─────────────────────────────────────────────────────────────
import { useState, useMemo } from "react";
import { generateRecommendations, getDashboardKPIs, daysDiff } from "../utils/purchaseAdvisor";

// ── Static config ──
const YIELD_PCT   = { copper: 97, nickel: 95, zinc: 98, tin: 99, aluminium: 96, iron: 98 };

// MOQ = Minimum Order Quantity in kg per metal
const MOQ         = { copper: 100, nickel: 50, zinc: 200, tin: 25, aluminium: 200, iron: 500 };

// Lead time = supplier delivery days
const LEAD_TIME   = { copper: 7, nickel: 14, zinc: 5, tin: 10, aluminium: 5, iron: 3 };

const DEFAULT_INVENTORY = { copper: 320, nickel: 80, zinc: 500, tin: 40, aluminium: 600, iron: 900 };

function offsetDate(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split("T")[0];
}

// Demo pending orders — dispatch dates relative to today so they're always relevant
const PENDING_ORDERS = [
  { id: "PO-001", metal: "copper",    dispatchDate: offsetDate(3),  qtyKg: 150, priceType: "fixed",  metalLocked: false },
  { id: "PO-002", metal: "nickel",    dispatchDate: offsetDate(6),  qtyKg: 60,  priceType: "fixed",  metalLocked: false },
  { id: "PO-003", metal: "zinc",      dispatchDate: offsetDate(12), qtyKg: 300, priceType: "linked", metalLocked: false },
  { id: "PO-004", metal: "tin",       dispatchDate: offsetDate(4),  qtyKg: 30,  priceType: "fixed",  metalLocked: false },
  { id: "PO-005", metal: "copper",    dispatchDate: offsetDate(20), qtyKg: 200, priceType: "linked", metalLocked: false },
  { id: "PO-006", metal: "iron",      dispatchDate: offsetDate(2),  qtyKg: 400, priceType: "linked", metalLocked: false },
  { id: "PO-007", metal: "aluminium", dispatchDate: offsetDate(8),  qtyKg: 180, priceType: "fixed",  metalLocked: false },
  { id: "PO-008", metal: "nickel",    dispatchDate: offsetDate(18), qtyKg: 45,  priceType: "linked", metalLocked: false },
];

// Generate 90-day demand history ONCE (outside component = stable across renders)
function genDemand(avg, n = 90) {
  return Array.from({ length: n }, () =>
    Math.max(0, avg + (Math.random() - 0.5) * avg * 0.4)
  );
}
const HISTORIC_DEMAND = {
  copper:    genDemand(18),
  nickel:    genDemand(5),
  zinc:      genDemand(22),
  tin:       genDemand(2.5),
  aluminium: genDemand(30),
  iron:      genDemand(55),
};

// ── UI constants ──
const URGENCY_STYLE = {
  high:   { bg: "rgba(163,45,45,0.12)",    border: "#A32D2D", color: "#ff6b6b", label: "🔴 Urgent" },
  medium: { bg: "rgba(245,201,122,0.10)",  border: "#f5c97a", color: "#f5c97a", label: "🟡 Soon"   },
  low:    { bg: "rgba(29,158,117,0.08)",   border: "#1D9E75", color: "#1D9E75", label: "🟢 Hold"   },
};
const ACTION_EMOJI = {
  "Buy Now": "🛒", "Buy Soon": "📦", "Buy Partial / MOQ": "⚖️", "Hedge / Lock": "🔒", Hold: "✅",
};

export default function PurchaseRecommendation({ prices, usdInr }) {
  const rateReady = !!usdInr;

  const [policy, setPolicy] = useState({
    daysCoverTarget: 14,
    serviceLevelPct: 95,
    maxInventoryDays: 45,
    maxExposureINR: 5000000,
    hedgeThresholdDays: 10,
  });

  const [inventory, setInventory] = useState(DEFAULT_INVENTORY);
  const [showInventoryEditor, setShowInventoryEditor] = useState(false);
  const [showPolicyEditor, setShowPolicyEditor]       = useState(false);
  const [activeTab, setActiveTab] = useState("recommendations");
  const [purchaseLog, setPurchaseLog] = useState([]);
  const [buyModal, setBuyModal] = useState(null);
  const [buyQtyInput, setBuyQtyInput] = useState("");
  const [buySuccess, setBuySuccess] = useState(null);

  const recommendations = useMemo(
    () => generateRecommendations({
      inventory,
      yieldPct: YIELD_PCT,
      moq: MOQ,
      leadTimeDays: LEAD_TIME,
      prices,
      pendingOrders: PENDING_ORDERS,
      historicDemand: HISTORIC_DEMAND,
      policy,
    }),
    [inventory, prices, policy]
  );

  const kpis = useMemo(() => getDashboardKPIs(recommendations), [recommendations]);

  const fmt = (n) => Math.round(n).toLocaleString("en-IN");
  const fmtUSD = (inr) => rateReady ? ` ($${Math.round(inr / usdInr).toLocaleString("en-IN")})` : "";
  const todayStr = new Date().toISOString().split("T")[0];

  // ── Buy modal ──
  function openBuyModal(rec) {
    // If buyQty is 0 (e.g. Hedge/Lock), default to MOQ
    const suggested = rec.buyQty > 0 ? rec.buyQty : MOQ[rec.metal] || 100;
    setBuyModal({ metal: rec.metal, suggestedQty: suggested, price: prices[rec.metal] ?? 0 });
    setBuyQtyInput(String(suggested));
    setBuySuccess(null);
  }

  function confirmPurchase() {
    const qty = Number(buyQtyInput);
    if (!qty || qty <= 0) return;
    const cost = qty * buyModal.price;
    setInventory((prev) => ({ ...prev, [buyModal.metal]: (prev[buyModal.metal] ?? 0) + qty }));
    setPurchaseLog((prev) => [{
      id: Date.now(), metal: buyModal.metal, qty, costINR: cost,
      pricePerKg: buyModal.price,
      time: new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
      date: new Date().toLocaleDateString("en-IN"),
    }, ...prev]);
    setBuySuccess({ metal: buyModal.metal, qty, cost });
  }

  function closeModal() { setBuyModal(null); setBuyQtyInput(""); setBuySuccess(null); }

  const inputStyle = {
    padding: "6px 10px", borderRadius: "8px",
    border: "0.5px solid rgba(255,255,255,0.15)",
    background: "rgba(255,255,255,0.07)", color: "inherit", fontSize: "13px", width: "100%",
  };

  const tabBtn = (name) => ({
    padding: "8px 18px", borderRadius: "8px", border: "none", cursor: "pointer",
    fontWeight: 500, fontSize: "13px", transition: "all 0.2s",
    background: activeTab === name ? "rgba(29,158,117,0.25)" : "rgba(255,255,255,0.06)",
    color: activeTab === name ? "#1D9E75" : "rgba(255,255,255,0.6)",
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem", marginTop: "1.25rem" }}>

      {/* ── Buy Modal ── */}
      {buyModal && (
        <div
          style={{ position: "fixed", inset: 0, zIndex: 999, background: "rgba(0,0,0,0.7)",
            backdropFilter: "blur(6px)", display: "flex", alignItems: "center",
            justifyContent: "center", padding: "20px" }}
          onClick={(e) => { if (e.target === e.currentTarget) closeModal(); }}
        >
          <div style={{ background: "#141820", borderRadius: "18px", padding: "28px",
            width: "100%", maxWidth: "420px", border: "1px solid rgba(255,255,255,0.12)",
            boxShadow: "0 24px 64px rgba(0,0,0,0.6)" }}>

            {!buySuccess ? (
              <>
                <h3 style={{ marginBottom: "6px", textTransform: "capitalize" }}>
                  🛒 Buy {buyModal.metal}
                </h3>
                <p style={{ fontSize: "13px", opacity: 0.6, marginBottom: "8px" }}>
                  Current price: ₹{fmt(buyModal.price)}/kg{fmtUSD(buyModal.price)}
                </p>
                <p style={{ fontSize: "12px", opacity: 0.5, marginBottom: "18px" }}>
                  MOQ: {MOQ[buyModal.metal]} kg · Lead time: {LEAD_TIME[buyModal.metal]}d
                </p>

                {/* Quick select pills */}
                <p style={{ fontSize: "12px", opacity: 0.55, marginBottom: "8px" }}>Quick select (kg)</p>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
                  {[buyModal.suggestedQty,
                    Math.ceil(buyModal.suggestedQty * 1.25 / MOQ[buyModal.metal]) * MOQ[buyModal.metal],
                    Math.ceil(buyModal.suggestedQty * 1.5  / MOQ[buyModal.metal]) * MOQ[buyModal.metal],
                    Math.ceil(buyModal.suggestedQty * 2    / MOQ[buyModal.metal]) * MOQ[buyModal.metal],
                  ].filter((v, i, a) => v > 0 && a.indexOf(v) === i).map((qty) => (
                    <button key={qty} onClick={() => setBuyQtyInput(String(qty))}
                      style={{ padding: "5px 14px", borderRadius: "6px", border: "none",
                        cursor: "pointer", fontSize: "13px",
                        background: buyQtyInput === String(qty) ? "rgba(29,158,117,0.35)" : "rgba(255,255,255,0.08)",
                        color: buyQtyInput === String(qty) ? "#1D9E75" : "inherit",
                        fontWeight: buyQtyInput === String(qty) ? 600 : 400 }}>
                      {qty} kg
                    </button>
                  ))}
                </div>

                <label style={{ fontSize: "12px", opacity: 0.6, display: "block", marginBottom: "6px" }}>
                  Custom quantity (kg) — min {MOQ[buyModal.metal]} kg, multiples of {MOQ[buyModal.metal]}
                </label>
                <input type="number" value={buyQtyInput}
                  onChange={(e) => setBuyQtyInput(e.target.value)}
                  style={{ ...inputStyle, fontSize: "16px", padding: "10px 14px" }}
                  placeholder={`Min ${MOQ[buyModal.metal]} kg`}
                  min={MOQ[buyModal.metal]} step={MOQ[buyModal.metal]} />

                {/* Warn if not MOQ multiple */}
                {Number(buyQtyInput) > 0 && Number(buyQtyInput) % MOQ[buyModal.metal] !== 0 && (
                  <p style={{ fontSize: "11px", color: "#f5c97a", marginTop: "6px" }}>
                    ⚠ Nearest MOQ multiple: {Math.ceil(Number(buyQtyInput) / MOQ[buyModal.metal]) * MOQ[buyModal.metal]} kg
                  </p>
                )}

                {Number(buyQtyInput) > 0 && (
                  <div style={{ marginTop: "14px", padding: "12px 14px", borderRadius: "10px",
                    background: "rgba(29,158,117,0.1)", border: "1px solid rgba(29,158,117,0.3)" }}>
                    <p style={{ fontSize: "12px", opacity: 0.65, marginBottom: "4px" }}>Estimated total cost</p>
                    <p style={{ fontSize: "22px", fontWeight: 700, color: "#1D9E75" }}>
                      ₹{fmt(Number(buyQtyInput) * buyModal.price)}
                    </p>
                    {rateReady && (
                      <p style={{ fontSize: "12px", opacity: 0.6, marginTop: "2px" }}>
                        ≈ ${fmt((Number(buyQtyInput) * buyModal.price) / usdInr)} USD
                      </p>
                    )}
                    <p style={{ fontSize: "11px", opacity: 0.5, marginTop: "6px" }}>
                      {buyQtyInput} kg × ₹{fmt(buyModal.price)}/kg
                    </p>
                  </div>
                )}

                <div style={{ display: "flex", gap: "10px", marginTop: "18px" }}>
                  <button onClick={closeModal}
                    style={{ flex: 1, padding: "10px", borderRadius: "8px",
                      border: "1px solid rgba(255,255,255,0.15)", background: "transparent",
                      color: "inherit", cursor: "pointer", fontSize: "13px" }}>
                    Cancel
                  </button>
                  <button onClick={confirmPurchase}
                    disabled={!Number(buyQtyInput) || Number(buyQtyInput) <= 0}
                    style={{ flex: 2, padding: "10px", borderRadius: "8px", border: "none",
                      background: Number(buyQtyInput) > 0
                        ? "linear-gradient(135deg,#1D9E75,#378ADD)"
                        : "rgba(255,255,255,0.1)",
                      color: Number(buyQtyInput) > 0 ? "#fff" : "rgba(255,255,255,0.3)",
                      cursor: Number(buyQtyInput) > 0 ? "pointer" : "not-allowed",
                      fontWeight: 600, fontSize: "14px" }}>
                    ✅ Confirm Purchase
                  </button>
                </div>
              </>
            ) : (
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: "52px", marginBottom: "12px" }}>✅</div>
                <h3 style={{ marginBottom: "8px", textTransform: "capitalize" }}>
                  {buySuccess.metal} Purchased!
                </h3>
                <p style={{ fontSize: "14px", opacity: 0.75, marginBottom: "6px" }}>
                  {buySuccess.qty} kg added to inventory
                </p>
                <p style={{ fontSize: "20px", fontWeight: 700, color: "#1D9E75", marginBottom: "4px" }}>
                  ₹{fmt(buySuccess.cost)}
                </p>
                {rateReady && (
                  <p style={{ fontSize: "12px", opacity: 0.6, marginBottom: "20px" }}>
                    ≈ ${fmt(buySuccess.cost / usdInr)} USD
                  </p>
                )}
                <p style={{ fontSize: "12px", opacity: 0.55, marginBottom: "20px" }}>
                  Inventory updated · Recommendations refreshed
                </p>
                <button onClick={closeModal}
                  style={{ padding: "10px 28px", borderRadius: "8px", border: "none",
                    background: "linear-gradient(135deg,#1D9E75,#378ADD)",
                    color: "#fff", fontWeight: 600, cursor: "pointer", fontSize: "14px" }}>
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Header ── */}
      <div className="glass">
        <h3 style={{ marginBottom: "6px" }}>🏭 Metal Purchase Recommendation Engine</h3>
        <p style={{ fontSize: "13px", opacity: 0.65 }}>
          Live ROP analysis · MOQ-aware · Safety stock · Hedge alerts · One-click purchase
        </p>
      </div>

      {/* ── KPI Dashboard ── */}
      <div className="stats">
        <div className="card">
          <span className="card-label">Metals Tracked</span>
          <h2>{kpis.total}</h2>
        </div>
        <div className="card" style={{ border: kpis.buyNow > 0 ? "1.5px solid #A32D2D" : undefined }}>
          <span className="card-label">Urgent Actions</span>
          <h2 style={{ color: kpis.buyNow > 0 ? "#ff6b6b" : "inherit" }}>{kpis.buyNow}</h2>
        </div>
        <div className="card" style={{ border: kpis.atRisk > 0 ? "1.5px solid #f5c97a" : undefined }}>
          <span className="card-label">Hedge Alerts</span>
          <h2 style={{ color: kpis.atRisk > 0 ? "#f5c97a" : "inherit" }}>{kpis.atRisk}</h2>
        </div>
        <div className="card floor">
          <span className="card-label">Avg Coverage</span>
          <h2>{kpis.avgCoverage > 0 ? `${kpis.avgCoverage}d` : "—"}</h2>
        </div>
        <div className="card">
          <span className="card-label">Total Buy Cost</span>
          <h2 style={{ fontSize: "1.1rem" }}>₹{fmt(kpis.totalBuyCost)}</h2>
          {rateReady && <p style={{ fontSize: "0.72em", opacity: 0.65, marginTop: 3 }}>${fmt(kpis.totalBuyCost / usdInr)} USD</p>}
        </div>
      </div>

      {/* ── Controls ── */}
      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
        <button onClick={() => setShowInventoryEditor(v => !v)}
          style={{ ...inputStyle, width: "auto", cursor: "pointer", padding: "8px 16px" }}>
          {showInventoryEditor ? "▲" : "▼"} Edit Inventory (kg)
        </button>
        <button onClick={() => setShowPolicyEditor(v => !v)}
          style={{ ...inputStyle, width: "auto", cursor: "pointer", padding: "8px 16px" }}>
          {showPolicyEditor ? "▲" : "▼"} Edit Policy Params
        </button>
      </div>

      {/* ── Inventory Editor ── */}
      {showInventoryEditor && (
        <div className="glass">
          <h3 style={{ marginBottom: "14px" }}>📦 Inventory on Hand (kg)</h3>
          <div className="stats">
            {Object.keys(inventory).map((metal) => (
              <div className="card" key={metal}>
                <span className="card-label" style={{ textTransform: "capitalize" }}>{metal}</span>
                <input type="number" style={inputStyle} value={inventory[metal]}
                  onChange={(e) => setInventory(prev => ({ ...prev, [metal]: Number(e.target.value) }))} />
                <p style={{ fontSize: "11px", opacity: 0.55, marginTop: 4 }}>
                  Yield: {YIELD_PCT[metal]}% · MOQ: {MOQ[metal]} kg · Lead: {LEAD_TIME[metal]}d
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Policy Editor ── */}
      {showPolicyEditor && (
        <div className="glass">
          <h3 style={{ marginBottom: "14px" }}>⚙️ Policy Parameters</h3>
          <div className="stats">
            {[
              { key: "daysCoverTarget",    label: "Days Cover Target",    suffix: "days" },
              { key: "serviceLevelPct",    label: "Service Level",        suffix: "%" },
              { key: "maxInventoryDays",   label: "Max Inventory Days",   suffix: "days" },
              { key: "maxExposureINR",     label: "Max Exposure",         suffix: "₹" },
              { key: "hedgeThresholdDays", label: "Hedge Trigger",        suffix: "days" },
            ].map(({ key, label, suffix }) => (
              <div className="card" key={key}>
                <span className="card-label">{label}</span>
                <input type="number" style={inputStyle} value={policy[key]}
                  onChange={(e) => setPolicy(prev => ({ ...prev, [key]: Number(e.target.value) }))} />
                <p style={{ fontSize: "11px", opacity: 0.5, marginTop: 4 }}>{suffix}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Tabs ── */}
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        {[
          { id: "recommendations", label: "🛒 Recommendations" },
          { id: "orders",          label: "📋 Pending Orders" },
          { id: "coverage",        label: "📊 Coverage Days" },
          { id: "moq",             label: "⚖️ MOQ Reference" },
          { id: "history",         label: `🧾 Purchase Log${purchaseLog.length > 0 ? ` (${purchaseLog.length})` : ""}` },
        ].map(({ id, label }) => (
          <button key={id} style={tabBtn(id)} onClick={() => setActiveTab(id)}>{label}</button>
        ))}
      </div>

      {/* ══════════════════════════════════════════════ */}
      {/* TAB: Recommendations                         */}
      {/* ══════════════════════════════════════════════ */}
      {activeTab === "recommendations" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {recommendations.map((rec) => {
            const s = URGENCY_STYLE[rec.urgency];
            const canBuy = rec.action !== "Hold";

            return (
              <div key={rec.metal} style={{ padding: "18px", borderRadius: "16px",
                border: `1.5px solid ${s.border}`, background: s.bg }}>

                {/* Row 1: Header */}
                <div style={{ display: "flex", justifyContent: "space-between",
                  alignItems: "center", marginBottom: "12px", flexWrap: "wrap", gap: "8px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <span style={{ fontSize: "24px" }}>{ACTION_EMOJI[rec.action] ?? "📌"}</span>
                    <div>
                      <span style={{ fontWeight: 700, textTransform: "capitalize", fontSize: "17px" }}>
                        {rec.metal}
                      </span>
                      <span style={{ marginLeft: "10px", fontSize: "12px", padding: "3px 10px",
                        borderRadius: "6px", background: s.bg, color: s.color,
                        border: `1px solid ${s.border}`, fontWeight: 500 }}>
                        {s.label}
                      </span>
                    </div>
                  </div>
                  <span style={{ fontSize: "15px", fontWeight: 600, color: s.color }}>{rec.action}</span>
                </div>

                {/* Row 2: Metrics */}
                <div style={{ display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
                  gap: "8px", marginBottom: "12px" }}>
                  {[
                    { label: "On Hand",       value: `${rec.onHandKg} kg` },
                    { label: "Effective Stock",value: `${rec.effectiveStock} kg` },
                    { label: "Yield",          value: `${rec.yieldPct}%` },
                    { label: "MOQ",            value: `${rec.moqKg} kg` },
                    { label: "Lead Time",      value: `${rec.leadTimeDays}d` },
                    { label: "ROP",            value: `${rec.rop} kg` },
                    { label: "Safety Stock",   value: `${rec.safetyStock} kg` },
                    { label: "Coverage",       value: rec.coverageDays >= 999 ? "—" : `${rec.coverageDays}d` },
                    { label: "Avg Daily",      value: `${rec.avgDailyDemand} kg/d` },
                    { label: "Suggested Buy",  value: rec.buyQty > 0 ? `${rec.buyQty} kg` : "—", highlight: true },
                    { label: "Price/kg",       value: `₹${fmt(rec.pricePerKg)}` },
                    { label: "Est. Cost",      value: rec.expectedCostINR > 0
                      ? `₹${fmt(rec.expectedCostINR)}${fmtUSD(rec.expectedCostINR)}`
                      : "—", highlight: rec.expectedCostINR > 0 },
                  ].map(({ label, value, highlight }) => (
                    <div key={label} style={{ background: highlight
                      ? "rgba(29,158,117,0.12)" : "rgba(255,255,255,0.04)",
                      borderRadius: "8px", padding: "8px 10px",
                      border: highlight ? "1px solid rgba(29,158,117,0.25)" : "none" }}>
                      <p style={{ fontSize: "10px", opacity: 0.55, marginBottom: "3px", textTransform: "uppercase", letterSpacing: "0.5px" }}>{label}</p>
                      <p style={{ fontSize: "13px", fontWeight: 600, color: highlight ? "#1D9E75" : "inherit" }}>{value}</p>
                    </div>
                  ))}
                </div>

                {/* Hedge alert */}
                {rec.hedgeRecommended && (
                  <div style={{ background: "rgba(245,201,122,0.10)", border: "1px solid #f5c97a",
                    borderRadius: "8px", padding: "10px 14px", marginBottom: "10px", fontSize: "13px" }}>
                    🔒 <strong>Hedge Alert:</strong> Fixed-price orders worth ₹{fmt(rec.fixedRiskValue)}
                    {fmtUSD(rec.fixedRiskValue)} ({rec.fixedRiskQty} kg) — lock metal immediately
                  </div>
                )}

                {/* Next dispatch */}
                {rec.nextDispatch && (
                  <div style={{ fontSize: "12px", opacity: 0.65, marginBottom: "10px" }}>
                    Next dispatch: <strong>{rec.nextDispatch.dispatchDate}</strong>
                    {" · "} Projected stock: <strong>{rec.projectedStockAtDispatch ?? "?"} kg</strong>
                    {rec.projectedStockAtDispatch !== null && rec.projectedStockAtDispatch <= 0 && (
                      <span style={{ color: "#ff6b6b", marginLeft: 8 }}>⚠ Shortfall!</span>
                    )}
                  </div>
                )}

                {/* Reasons */}
                <div style={{ display: "flex", flexDirection: "column", gap: "4px",
                  marginBottom: canBuy ? "14px" : 0 }}>
                  {rec.reasons.map((r, i) => (
                    <p key={i} style={{ fontSize: "12px", opacity: 0.7 }}>• {r}</p>
                  ))}
                </div>

                {canBuy && (
                  <button onClick={() => openBuyModal(rec)}
                    style={{ marginTop: "4px", padding: "10px 20px", borderRadius: "10px",
                      border: "none", cursor: "pointer", fontWeight: 600, fontSize: "14px",
                      background: "linear-gradient(135deg,#1D9E75,#378ADD)",
                      color: "#fff", width: "100%", letterSpacing: "0.3px" }}>
                    🛒 Buy {rec.metal.charAt(0).toUpperCase() + rec.metal.slice(1)}
                    {rec.buyQty > 0 ? ` — ${rec.buyQty} kg suggested` : ""}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ══════════════════════════════════════════════ */}
      {/* TAB: Pending Orders                          */}
      {/* ══════════════════════════════════════════════ */}
      {activeTab === "orders" && (
        <div className="glass">
          <h3 style={{ marginBottom: "14px" }}>📋 Pending Orders</h3>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.12)", textAlign: "left" }}>
                  {["Order ID", "Metal", "Dispatch Date", "Days Left", "Qty (kg)", "Price Type", "Metal Locked", "Risk"].map((h) => (
                    <th key={h} style={{ padding: "8px 12px", opacity: 0.55, fontWeight: 500 }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PENDING_ORDERS.map((o) => {
                  const dUntil = daysDiff(todayStr, o.dispatchDate);
                  const isPast = dUntil <= 0;
                  const isAtRisk = o.priceType === "fixed" && !o.metalLocked && !isPast && dUntil <= policy.hedgeThresholdDays;
                  return (
                    <tr key={o.id} style={{ borderBottom: "1px solid rgba(255,255,255,0.05)",
                      background: isPast ? "transparent" : isAtRisk ? "rgba(163,45,45,0.07)" : "transparent",
                      opacity: isPast ? 0.4 : 1 }}>
                      <td style={{ padding: "8px 12px", fontFamily: "monospace", fontSize: "12px" }}>{o.id}</td>
                      <td style={{ padding: "8px 12px", textTransform: "capitalize", fontWeight: 500 }}>{o.metal}</td>
                      <td style={{ padding: "8px 12px" }}>{o.dispatchDate}</td>
                      <td style={{ padding: "8px 12px" }}>
                        <span style={{ color: isPast ? "#6b7280" : dUntil <= 5 ? "#ff6b6b" : "#f5c97a", fontWeight: 500 }}>
                          {isPast ? "Dispatched" : `${dUntil}d`}
                        </span>
                      </td>
                      <td style={{ padding: "8px 12px" }}>{o.qtyKg} kg</td>
                      <td style={{ padding: "8px 12px" }}>
                        <span style={{ padding: "2px 8px", borderRadius: "5px", fontSize: "11px", fontWeight: 500,
                          background: o.priceType === "fixed" ? "rgba(163,45,45,0.2)" : "rgba(29,158,117,0.2)",
                          color: o.priceType === "fixed" ? "#ff6b6b" : "#1D9E75" }}>
                          {o.priceType}
                        </span>
                      </td>
                      <td style={{ padding: "8px 12px" }}>{o.metalLocked ? "✅" : "❌"}</td>
                      <td style={{ padding: "8px 12px" }}>
                        {isPast ? <span style={{ opacity: 0.4, fontSize: "11px" }}>Past</span>
                          : isAtRisk ? <span style={{ color: "#ff6b6b", fontWeight: 600 }}>⚠ High Risk</span>
                          : <span style={{ opacity: 0.35 }}>—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════ */}
      {/* TAB: Coverage Days                           */}
      {/* ══════════════════════════════════════════════ */}
      {activeTab === "coverage" && (
        <div className="glass">
          <h3 style={{ marginBottom: "14px" }}>📊 Coverage Days by Metal</h3>
          <p style={{ fontSize: "12px", opacity: 0.6, marginBottom: "20px" }}>
            Target: {policy.daysCoverTarget}d · Green ≥ target · Yellow ≥ 50% target · Red &lt; 50%
          </p>
          {recommendations.map((rec) => {
            const displayDays = rec.coverageDays >= 999 ? policy.daysCoverTarget : rec.coverageDays;
            const pct = Math.min((displayDays / policy.daysCoverTarget) * 100, 100);
            const barColor = rec.coverageDays >= policy.daysCoverTarget ? "#1D9E75"
              : rec.coverageDays >= policy.daysCoverTarget * 0.5 ? "#f5c97a" : "#A32D2D";
            return (
              <div key={rec.metal} style={{ marginBottom: "18px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "5px", fontSize: "13px" }}>
                  <span style={{ textTransform: "capitalize", fontWeight: 600 }}>{rec.metal}</span>
                  <span style={{ color: barColor, fontWeight: 500 }}>
                    {rec.coverageDays >= 999 ? "No demand data" : `${rec.coverageDays}d`}
                    {rec.coverageDays < policy.daysCoverTarget && rec.coverageDays < 999 && (
                      <span style={{ opacity: 0.6, fontSize: "11px", marginLeft: 8 }}>
                        (target: {policy.daysCoverTarget}d)
                      </span>
                    )}
                  </span>
                </div>
                <div style={{ height: "10px", borderRadius: "5px",
                  background: "rgba(255,255,255,0.07)", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${pct}%`, borderRadius: "5px",
                    background: barColor, transition: "width 0.5s ease" }} />
                </div>
                <div style={{ display: "flex", justifyContent: "space-between",
                  fontSize: "11px", opacity: 0.5, marginTop: "4px" }}>
                  <span>{rec.effectiveStock} kg effective · {rec.onHandKg} kg on hand · {rec.yieldPct}% yield</span>
                  <span>{rec.avgDailyDemand > 0 ? `${rec.avgDailyDemand} kg/day` : "No demand"}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ══════════════════════════════════════════════ */}
      {/* TAB: MOQ Reference                           */}
      {/* ══════════════════════════════════════════════ */}
      {activeTab === "moq" && (
        <div className="glass">
          <h3 style={{ marginBottom: "6px" }}>⚖️ MOQ & Supplier Reference</h3>
          <p style={{ fontSize: "12px", opacity: 0.6, marginBottom: "20px" }}>
            Minimum Order Quantities, lead times and current prices per metal
          </p>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.12)", textAlign: "left" }}>
                  {["Metal", "MOQ (kg)", "Lead Time", "Price/kg (₹)", "Price/kg ($)", "MOQ Cost (₹)", "MOQ Cost ($)"].map(h => (
                    <th key={h} style={{ padding: "10px 12px", opacity: 0.55, fontWeight: 500 }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Object.keys(MOQ).map((metal) => {
                  const moqCostINR = MOQ[metal] * (prices[metal] ?? 0);
                  const moqCostUSD = rateReady ? moqCostINR / usdInr : null;
                  return (
                    <tr key={metal} style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
                      <td style={{ padding: "10px 12px", textTransform: "capitalize", fontWeight: 600 }}>{metal}</td>
                      <td style={{ padding: "10px 12px", color: "#f5c97a", fontWeight: 600 }}>{MOQ[metal]} kg</td>
                      <td style={{ padding: "10px 12px" }}>{LEAD_TIME[metal]} days</td>
                      <td style={{ padding: "10px 12px" }}>₹{fmt(prices[metal] ?? 0)}</td>
                      <td style={{ padding: "10px 12px", opacity: 0.7 }}>
                        {rateReady ? `$${((prices[metal] ?? 0) / usdInr).toFixed(2)}` : "—"}
                      </td>
                      <td style={{ padding: "10px 12px", color: "#1D9E75", fontWeight: 600 }}>₹{fmt(moqCostINR)}</td>
                      <td style={{ padding: "10px 12px", opacity: 0.7 }}>
                        {moqCostUSD ? `$${fmt(moqCostUSD)}` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p style={{ fontSize: "11px", opacity: 0.45, marginTop: "14px" }}>
            * MOQ and lead times are demo values. Update in <code>PurchaseRecommendation.jsx</code> → MOQ and LEAD_TIME constants.
          </p>
        </div>
      )}

      {/* ══════════════════════════════════════════════ */}
      {/* TAB: Purchase Log                            */}
      {/* ══════════════════════════════════════════════ */}
      {activeTab === "history" && (
        <div className="glass">
          <h3 style={{ marginBottom: "14px" }}>🧾 Purchase Log</h3>
          {purchaseLog.length === 0 ? (
            <p style={{ opacity: 0.45, fontSize: "13px", textAlign: "center", padding: "40px 0" }}>
              Koi purchase nahi hua abhi tak. Recommendations tab mein "Buy" button dabao.
            </p>
          ) : (
            <>
              <div className="stats" style={{ marginBottom: "16px" }}>
                <div className="card">
                  <span className="card-label">Total Purchases</span>
                  <h2>{purchaseLog.length}</h2>
                </div>
                <div className="card floor">
                  <span className="card-label">Total Spent</span>
                  <h2 style={{ fontSize: "1.1rem" }}>₹{fmt(purchaseLog.reduce((s, e) => s + e.costINR, 0))}</h2>
                  {rateReady && (
                    <p style={{ fontSize: "0.72em", opacity: 0.65, marginTop: 3 }}>
                      ${fmt(purchaseLog.reduce((s, e) => s + e.costINR, 0) / usdInr)} USD
                    </p>
                  )}
                </div>
                <div className="card">
                  <span className="card-label">Metals Bought</span>
                  <h2>{[...new Set(purchaseLog.map((e) => e.metal))].length}</h2>
                </div>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.12)", textAlign: "left" }}>
                      {["Time", "Metal", "Qty (kg)", "Price/kg", "Total Cost"].map(h => (
                        <th key={h} style={{ padding: "8px 12px", opacity: 0.55, fontWeight: 500 }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {purchaseLog.map((entry) => (
                      <tr key={entry.id} style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
                        <td style={{ padding: "8px 12px", opacity: 0.6, fontSize: "12px" }}>{entry.date} {entry.time}</td>
                        <td style={{ padding: "8px 12px", textTransform: "capitalize", fontWeight: 600 }}>{entry.metal}</td>
                        <td style={{ padding: "8px 12px" }}>{entry.qty} kg</td>
                        <td style={{ padding: "8px 12px" }}>₹{fmt(entry.pricePerKg)}</td>
                        <td style={{ padding: "8px 12px", color: "#1D9E75", fontWeight: 600 }}>
                          ₹{fmt(entry.costINR)}
                          {rateReady && <span style={{ opacity: 0.6, fontSize: "11px", marginLeft: 6 }}>(${fmt(entry.costINR / usdInr)})</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      <p style={{ fontSize: "11px", opacity: 0.4, textAlign: "center", marginTop: "4px" }}>
        ⚠ Demo inventory & orders. Connect ERP/API for live production data.
      </p>
    </div>
  );
}
