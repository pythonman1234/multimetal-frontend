// ─────────────────────────────────────────────────────────────
// metalPrices.js — Live + Historical Metal Price Fetcher
// metalpriceapi.com free plan endpoints:
//   /v1/latest    → today's prices
//   /v1/timeframe → historical prices by date range
// src/utils/metalPrices.js
// ─────────────────────────────────────────────────────────────

const TROY_OZ_PER_KG = 32.1507; // 1 troy oz = 0.0311035 kg

// metalpriceapi.com symbols
export const METAL_SYMBOLS = {
  copper:    "XCU",
  nickel:    "XNI",
  zinc:      "XZN",
  tin:       "XSN",
  aluminium: "XAL",
  iron:      "XFE",
};

// Fallback INR/kg prices (June 2025 LME averages)
export const FALLBACK_PRICES_INR = {
  copper:    870,
  nickel:    1320,
  zinc:      240,
  tin:       2800,
  aluminium: 230,
  iron:      75,
};

// Fallback 30-day history per metal (realistic INR/kg daily closes, newest last)
// These are used when API key is missing or quota exhausted
export const FALLBACK_HISTORY = {
  copper:    [832,835,838,842,845,840,836,844,850,855,852,848,856,860,858,862,865,861,857,863,868,872,870,875,873,869,866,871,868,870],
  nickel:    [1285,1290,1295,1300,1308,1312,1305,1298,1310,1315,1318,1312,1320,1325,1319,1315,1322,1328,1323,1318,1325,1330,1327,1322,1318,1315,1320,1318,1316,1320],
  zinc:      [232,234,236,238,235,237,240,238,242,240,237,239,243,241,238,240,244,242,239,241,245,243,240,242,238,236,239,241,239,240],
  tin:       [2720,2735,2745,2750,2760,2755,2748,2762,2775,2780,2772,2768,2780,2790,2785,2778,2790,2800,2795,2788,2800,2810,2805,2798,2803,2810,2808,2802,2806,2800],
  aluminium: [222,224,225,226,224,226,228,227,229,230,228,226,229,231,230,228,230,232,231,229,231,233,232,230,228,229,231,230,229,230],
  iron:      [74,74,75,75,74,73,74,75,76,75,74,75,76,76,75,74,75,76,75,74,75,76,75,74,75,75,74,75,74,75],
};

// ── Helpers ──

function dateStr(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().split("T")[0]; // "YYYY-MM-DD"
}

function convertToINR(usdPerTroyOz, usdInr) {
  return Math.round(usdPerTroyOz * TROY_OZ_PER_KG * usdInr);
}

/**
 * Fetch today's live prices from metalpriceapi.com /v1/latest
 */
export async function fetchLiveMetalPrices(apiKey, usdInr) {
  if (!apiKey || !usdInr) {
    return { prices: FALLBACK_PRICES_INR, source: "fallback", timestamp: null };
  }

  try {
    const symbols = Object.values(METAL_SYMBOLS).join(",");
    const url = `https://api.metalpriceapi.com/v1/latest?api_key=${apiKey}&base=USD&currencies=${symbols}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data.success) throw new Error(data.error?.info || data.error?.message || "API error");

    const prices = {};
    for (const [metal, symbol] of Object.entries(METAL_SYMBOLS)) {
      const rate = data.rates?.[symbol];
      prices[metal] = rate ? convertToINR(rate, usdInr) : FALLBACK_PRICES_INR[metal];
    }

    return {
      prices,
      source: "live",
      timestamp: data.timestamp
        ? new Date(data.timestamp * 1000).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
        : new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
    };
  } catch (err) {
    console.warn("fetchLiveMetalPrices failed:", err.message);
    return { prices: FALLBACK_PRICES_INR, source: "fallback", timestamp: null };
  }
}

/**
 * Fetch 30-day historical daily prices from metalpriceapi.com /v1/timeframe
 *
 * API returns: { rates: { "2025-06-01": { XCU: 0.003..., XNI: ... }, ... } }
 * Each rate = USD per troy oz
 *
 * @param {string} apiKey
 * @param {number} usdInr  - today's USD→INR rate (used for conversion)
 * @param {number} days    - how many days back (default 30, max 365 on free)
 * @returns {Promise<{ history: Object, source: string }>}
 *   history = { copper: [oldest…newest INR/kg], nickel: [...], ... }
 */
export async function fetchHistoricalPrices(apiKey, usdInr, days = 30) {
  if (!apiKey || !usdInr) {
    return { history: FALLBACK_HISTORY, source: "fallback" };
  }

  try {
    const startDate = dateStr(days);
    const endDate   = dateStr(0); // today
    const symbols   = Object.values(METAL_SYMBOLS).join(",");

    const url = `https://api.metalpriceapi.com/v1/timeframe?api_key=${apiKey}&base=USD&currencies=${symbols}&start_date=${startDate}&end_date=${endDate}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data.success) throw new Error(data.error?.info || data.error?.message || "API error");

    // Sort dates oldest → newest
    const sortedDates = Object.keys(data.rates).sort();

    if (sortedDates.length < 5) throw new Error("Too few data points returned");

    // Build per-metal array
    const history = {};
    for (const [metal, symbol] of Object.entries(METAL_SYMBOLS)) {
      history[metal] = sortedDates.map((date) => {
        const rate = data.rates[date]?.[symbol];
        return rate ? convertToINR(rate, usdInr) : null;
      }).filter(Boolean); // remove nulls (weekends/holidays have null in some feeds)
    }

    return { history, source: "live" };
  } catch (err) {
    console.warn("fetchHistoricalPrices failed:", err.message);
    return { history: FALLBACK_HISTORY, source: "fallback" };
  }
}

/**
 * Fetch USD→INR exchange rate from exchangerate-api.com
 */
export async function fetchUsdInrRate(apiKey) {
  const FALLBACK = 84.5;
  if (!apiKey) return FALLBACK;

  try {
    const res = await fetch(`https://v6.exchangerate-api.com/v6/${apiKey}/latest/USD`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.result !== "success") throw new Error("API error");
    return data.conversion_rates?.INR ?? FALLBACK;
  } catch (err) {
    console.warn("fetchUsdInrRate failed:", err.message);
    return FALLBACK;
  }
}
