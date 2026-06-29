// ─────────────────────────────────────────────────────────────
// purchaseAdvisor.js  — Fixed, Complete & Production-Ready
// Core logic for Metal Purchase Recommendation Engine
// src/utils/purchaseAdvisor.js
// ─────────────────────────────────────────────────────────────

const Z_SCORES = { 90: 1.28, 95: 1.65, 98: 2.05, 99: 2.33 };

function stdDev(values) {
  if (!values || values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / values.length;
  return Math.sqrt(variance);
}

export function todayStr() {
  return new Date().toISOString().split("T")[0];
}

export function daysDiff(fromDate, toDate) {
  const ms = new Date(toDate) - new Date(fromDate);
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

/**
 * Main Metal Purchase Recommendation Engine
 *
 * @param {Object} config
 * @param {Object}  config.inventory        - { copper: 500, nickel: 200, ... } kg on hand
 * @param {Object}  config.yieldPct         - { copper: 97, nickel: 95, ... } usable %
 * @param {Object}  config.moq              - { copper: 100, nickel: 50, ... } minimum order kg
 * @param {Object}  config.leadTimeDays     - { copper: 7, nickel: 14, ... }
 * @param {Object}  config.prices           - { copper: 870, nickel: 1320, ... } INR/kg
 * @param {Array}   config.pendingOrders    - [{ id, metal, dispatchDate, qtyKg, priceType, metalLocked }]
 * @param {Object}  config.historicDemand   - { copper: [12,15,10,...], ... } last 90 days kg/day
 * @param {Object}  config.policy           - { daysCoverTarget, serviceLevelPct, maxInventoryDays, maxExposureINR, hedgeThresholdDays }
 * @returns {Array} recommendations sorted by urgency
 */
export function generateRecommendations({
  inventory,
  yieldPct,
  moq,
  leadTimeDays,
  prices,
  pendingOrders,
  historicDemand,
  policy,
}) {
  const {
    daysCoverTarget = 14,
    serviceLevelPct = 95,
    maxInventoryDays = 45,
    maxExposureINR = 5000000,
    hedgeThresholdDays = 10,
  } = policy;

  const z = Z_SCORES[serviceLevelPct] ?? 1.65;
  const metals = Object.keys(inventory);
  const today = todayStr();
  const recommendations = [];

  for (const metal of metals) {
    const onHand = inventory[metal] ?? 0;
    const yieldFrac = (yieldPct[metal] ?? 100) / 100;
    const effectiveStock = onHand * yieldFrac;
    const lt = leadTimeDays[metal] ?? 7;
    const minOrderQty = moq[metal] ?? 0;
    const price = prices[metal] ?? 0;
    const demand = historicDemand[metal] ?? [];

    // ── 1. Average daily demand (rolling 90d) ──
    const avgDaily = demand.length > 0
      ? demand.reduce((a, b) => a + b, 0) / demand.length
      : 0;

    // ── 2. Lead time demand — ONLY future orders within lead time window ──
    const leadTimeDemand = pendingOrders
      .filter((o) => {
        const dUntil = daysDiff(today, o.dispatchDate);
        return o.metal === metal && dUntil > 0 && dUntil <= lt;
      })
      .reduce((sum, o) => sum + o.qtyKg, 0);

    // ── 3. Safety Stock ──
    const sigma = stdDev(demand);
    const statSafety = z * sigma * Math.sqrt(Math.max(lt, 1));
    const policySafety = daysCoverTarget * avgDaily;
    // MOQ is a buying constraint, NOT part of safety stock formula
    const safetyStock = Math.max(statSafety, policySafety);

    // ── 4. Reorder Point ──
    const rop = leadTimeDemand + safetyStock;

    // ── 5. Fixed-price orders at risk (future only) ──
    const fixedPriceAtRisk = pendingOrders.filter((o) => {
      const dUntil = daysDiff(today, o.dispatchDate);
      return (
        o.metal === metal &&
        o.priceType === "fixed" &&
        !o.metalLocked &&
        dUntil > 0 &&
        dUntil <= hedgeThresholdDays
      );
    });
    const fixedRiskQty = fixedPriceAtRisk.reduce((s, o) => s + o.qtyKg, 0);
    const fixedRiskValue = fixedRiskQty * price;

    // ── 6. Decide action & buy quantity ──
    let action = "Hold";
    let buyQty = 0;
    let reasons = [];
    let urgency = "low";

    if (effectiveStock <= rop) {
      // Raw needed quantity
      let rawBuy = leadTimeDemand + daysCoverTarget * avgDaily - effectiveStock;
      rawBuy = Math.max(rawBuy, 0);

      // Apply MOQ — round UP to nearest MOQ multiple
      if (minOrderQty > 0) {
        rawBuy = Math.ceil(Math.max(rawBuy, minOrderQty) / minOrderQty) * minOrderQty;
      }

      // Cap to max inventory days
      if (avgDaily > 0) {
        rawBuy = Math.min(rawBuy, maxInventoryDays * avgDaily);
      }

      // Cap to exposure limit
      if (price > 0 && maxExposureINR > 0) {
        rawBuy = Math.min(rawBuy, maxExposureINR / price);
      }

      buyQty = Math.max(0, Math.round(rawBuy));

      if (effectiveStock <= safetyStock * 0.5) {
        action = "Buy Now";
        urgency = "high";
        reasons.push("⚠ Stock critically below safety level");
      } else {
        action = "Buy Soon";
        urgency = "medium";
        reasons.push(
          `Stock ${effectiveStock.toFixed(0)} kg is below ROP ${rop.toFixed(0)} kg`
        );
      }

      if (leadTimeDemand > 0) {
        reasons.push(`${leadTimeDemand.toFixed(0)} kg needed within ${lt}-day lead time`);
      }

      if (minOrderQty > 0 && buyQty <= minOrderQty) {
        action = action === "Buy Now" ? "Buy Now" : "Buy Partial / MOQ";
        reasons.push(`MOQ = ${minOrderQty} kg (rounded up to nearest lot)`);
      }
    } else {
      const covDays = avgDaily > 0 ? (effectiveStock / avgDaily).toFixed(1) : "∞";
      reasons.push(
        `Adequate stock — ${effectiveStock.toFixed(0)} kg effective (${covDays}d coverage) vs ROP ${rop.toFixed(0)} kg`
      );
    }

    // ── 7. Hedging trigger (independent of stock) ──
    let hedgeRecommended = false;
    if (fixedPriceAtRisk.length > 0) {
      hedgeRecommended = true;
      const hedgeReason = `${fixedPriceAtRisk.length} fixed-price order(s) dispatching within ${hedgeThresholdDays}d — lock metal or hedge immediately`;
      if (action === "Hold") {
        action = "Hedge / Lock";
        urgency = "high";
      }
      reasons.push(hedgeReason);
    }

    // ── 8. Coverage days — cap at 999 when no demand ──
    const coverageDays = avgDaily > 0
      ? parseFloat((effectiveStock / avgDaily).toFixed(1))
      : 999;

    const expectedCost = buyQty * price;

    // ── 9. Next future dispatch ──
    const futureOrders = pendingOrders
      .filter((o) => o.metal === metal && daysDiff(today, o.dispatchDate) > 0)
      .sort((a, b) => new Date(a.dispatchDate) - new Date(b.dispatchDate));

    const nextDispatch = futureOrders[0] ?? null;
    const daysToDispatch = nextDispatch ? daysDiff(today, nextDispatch.dispatchDate) : null;
    const projectedStockAtDispatch = nextDispatch
      ? Math.max(0, effectiveStock - avgDaily * daysToDispatch - (nextDispatch.qtyKg || 0))
      : null;

    recommendations.push({
      metal,
      action,
      urgency,
      buyQty,
      expectedCostINR: expectedCost,
      effectiveStock: Math.round(effectiveStock),
      rop: Math.round(rop),
      safetyStock: Math.round(safetyStock),
      leadTimeDemand: Math.round(leadTimeDemand),
      avgDailyDemand: parseFloat(avgDaily.toFixed(2)),
      coverageDays,
      hedgeRecommended,
      fixedRiskQty: Math.round(fixedRiskQty),
      fixedRiskValue: Math.round(fixedRiskValue),
      reasons,
      nextDispatch,
      projectedStockAtDispatch: projectedStockAtDispatch !== null
        ? Math.round(projectedStockAtDispatch)
        : null,
      // Extra for UI
      onHandKg: onHand,
      yieldPct: yieldPct[metal] ?? 100,
      moqKg: minOrderQty,
      leadTimeDays: lt,
      pricePerKg: price,
    });
  }

  const urgencyOrder = { high: 0, medium: 1, low: 2 };
  return recommendations.sort(
    (a, b) => urgencyOrder[a.urgency] - urgencyOrder[b.urgency]
  );
}

export function computeFloorCostPerKg(grade, prices, overhead = 0, minMargin = 0) {
  const metals = ["copper", "nickel", "zinc", "tin", "aluminium", "iron"];
  const metalCost = metals.reduce(
    (sum, m) => sum + ((grade[m] || 0) * (prices[m] || 0)) / 100,
    0
  );
  const meltLoss = metalCost * 0.03;
  return {
    metalCost,
    meltLoss,
    overhead,
    minMargin,
    totalFloor: metalCost + meltLoss + overhead + minMargin,
  };
}

export function getDashboardKPIs(recommendations) {
  const total = recommendations.length;
  const buyNow = recommendations.filter((r) => r.urgency === "high").length;
  const atRisk = recommendations.filter((r) => r.hedgeRecommended).length;
  const totalBuyCost = recommendations.reduce((s, r) => s + r.expectedCostINR, 0);
  const validCoverages = recommendations.filter((r) => r.coverageDays < 999);
  const avgCoverage = validCoverages.length > 0
    ? validCoverages.reduce((s, r) => s + r.coverageDays, 0) / validCoverages.length
    : 0;

  return {
    total,
    buyNow,
    atRisk,
    totalBuyCost,
    avgCoverage: parseFloat(avgCoverage.toFixed(1)),
  };
}
