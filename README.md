# 🏭 Multimetals Limited — Floor Price Intelligence Engine

Real-time metal cost simulation, floor pricing, purchase recommendations & hedging advisory.

---

## 🚀 Quick Start

```bash
cd multimetal
npm install
npm run dev
```

App opens at `http://localhost:5173`

---

## 🔑 API Keys — Kaun si chahiye, kahan se milegi FREE

### Abhi working hai (exchange rate):
Exchange rate API key already `.env` mein hai — USD/INR live rate aa raha hai.

### Sirf yeh ek key aur chahiye (metal prices):

| Key | Kiske liye | Free Plan | Signup |
|-----|-----------|-----------|--------|
| `VITE_METAL_PRICE_API_KEY` | LME copper, nickel, zinc, tin, aluminium, iron live prices | **100 req/month FREE** | [metalpriceapi.com](https://metalpriceapi.com/) |

**Steps:**
1. [metalpriceapi.com](https://metalpriceapi.com/) pe jaao
2. "Get Free API Key" pe click karo
3. Email se signup karo (no credit card)
4. Dashboard se key copy karo
5. `.env` file mein paste karo:
   ```
   VITE_METAL_PRICE_API_KEY=your_key_here
   ```
6. `npm run dev` restart karo — done! 🎉

**Bina key ke bhi kaam karta hai** — app realistic demo prices use karega jo tum manually edit kar sakte ho UI mein.

---

## ✅ Kya Fix Kiya Gaya (v2)

### Core Logic Bugs Fixed:
| Bug | Fix |
|-----|-----|
| `PurchaseAdvisor.js` import case mismatch (Linux crash) | Renamed to `purchaseAdvisor.js` |
| Past orders lead time demand mein count ho rahe the | Only future orders (daysUntil > 0) count now |
| MOQ sirf minimum check tha, rounding nahi thi | Buy qty rounds UP to nearest MOQ multiple |
| Safety stock mein MOQ add ho raha tha (wrong) | Safety stock = statistical + policy only; MOQ applied separately to buy qty |
| `coverageDays = Infinity` jab avgDaily = 0 | Capped at 999, displayed as "—" in UI |
| `DEFAULT_HISTORIC` har render pe regenerate hoti thi | Moved outside component — stable across renders |
| Buy modal: `suggestedQty = 0` pe quick-select pills `0 kg` dikhate the | Default to MOQ when buyQty is 0 |
| Orders tab: raw Date subtraction (off by hours) | `daysDiff()` util se calculate |
| Chart.js race condition — canvas null destroy crash | Cancelled flag + try/catch + ref-based Chart instance |
| Chart history regenerate hoti thi on every render | `useMemo` with stable deps |

### New Features:
- 🔴 **Live Metal Price API** — metalpriceapi.com integration (LME rates → INR/kg)
- ⟳ **Auto-refresh** every 5 minutes with manual refresh button
- 💱 **Dual currency** (₹ INR + $ USD) everywhere
- ⚖️ **MOQ Reference Tab** — table with MOQ, lead time, cost per lot per metal
- 📊 **Improved metrics** — On Hand, Yield, MOQ, Lead Time shown in each recommendation card
- 🔒 **Past orders** greyed out in orders tab (dispatched marker)
- ✅ **Margin %** shown in quote validation difference card
- ⚠ **MOQ warning** in buy modal when qty is not a multiple of MOQ

---

## 📁 Project Structure

```
src/
├── App.jsx                          # Main app — layout, routing, live data fetch
├── components/
│   ├── PricePrediction.jsx          # Chart.js price chart + metal ranking
│   └── PurchaseRecommendation.jsx   # Full purchase engine UI
├── utils/
│   ├── purchaseAdvisor.js           # 🧠 Core ROP/safety stock/recommendation logic
│   ├── metalPrices.js               # 🌐 Live API fetcher (metalpriceapi + exchangerate)
│   ├── metalAdvisor.js              # Price prediction + metal ranking utils
│   └── floorCalculator.js           # Floor price formula
├── data/
│   ├── products.js                  # 10 products with grade IDs & spreads
│   └── grades.js                    # 10 alloy grades with metal composition %
└── App.css                          # Dark theme styling
```

---

## 📐 Floor Price Formula

```
Floor Price = Metal Cost + Melt Loss (3%) + Spread

Metal Cost = Σ (composition% × price_per_kg) / 100
```

---

## 🏭 Purchase Recommendation Engine

### Algorithm (per metal):

```
AvgDaily     = mean(last 90d demand)
LeadDemand   = Σ(pending order qty where 0 < daysUntil ≤ leadTime)
SafetyStock  = max(z × σ × √leadTime,  daysCover × avgDaily)
ROP          = LeadDemand + SafetyStock
BuyQty       = roundUpToMOQ(max(0, LeadDemand + daysCover×avgDaily − effectiveStock))
             → capped by maxInventoryDays and maxExposureINR

Hedge alert  → any fixed-price order within hedgeThresholdDays without metalLocked
```

### Policy Parameters (editable in UI):
| Param | Default | Meaning |
|-------|---------|---------|
| Days Cover Target | 14 | Min days of stock to maintain |
| Service Level % | 95 | Statistical safety level (z=1.65) |
| Max Inventory Days | 45 | Cap buy to this many days of stock |
| Max Exposure ₹ | 50L | Max value of single purchase |
| Hedge Threshold Days | 10 | Alert when fixed-price order < N days away |

---

## 🔧 Customization

**MOQ & Lead Times** — Edit in `PurchaseRecommendation.jsx`:
```js
const MOQ       = { copper: 100, nickel: 50, zinc: 200, tin: 25, aluminium: 200, iron: 500 };
const LEAD_TIME = { copper: 7,   nickel: 14, zinc: 5,   tin: 10, aluminium: 5,   iron: 3   };
```

**Yield %** — Edit in `PurchaseRecommendation.jsx`:
```js
const YIELD_PCT = { copper: 97, nickel: 95, zinc: 98, tin: 99, aluminium: 96, iron: 98 };
```

**Fallback prices** (when no API key) — Edit in `metalPrices.js`:
```js
export const FALLBACK_PRICES_INR = { copper: 870, nickel: 1320, ... };
```

---

## 📊 Tech Stack

- React 18 + Vite
- Chart.js (lazy loaded)
- metalpriceapi.com (live LME prices)
- exchangerate-api.com (live USD/INR)
- Pure CSS — no extra UI library
