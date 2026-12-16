# SmartFare Step 5A — Fare Truth Audit

**Scope:** analysis only. No application, backend, dataset, UI, fare formula, or `.gitignore` changes were made for this audit.
**Audit date:** 2026-12-16. Live API: `https://smartfare-vn3w.onrender.com`. Live website: `https://smart-fare-blue.vercel.app`.
**Evidence limits:** the live comparison is between a 2022-trained model output and the frontend's deterministic estimate, not either value versus a contemporary airline quote. Dataset numbers below use all rows in `data/Clean_Dataset.csv` (2022 snapshot).

## Part 0 — Repository state

### 0a. Worktree changes and assets

At audit time the pre-existing worktree included:

| Path | State / observed diff |
|---|---|
| `.gitignore` | Modified before this audit; one added `.vercel` ignore entry. Not edited for Step 5A and not to be committed. |
| `frontend/src/components/home/HomeSections.jsx` | Modified: popular-route image selection uses a not-yet-used destination image where possible, falls back to the other route city, and passes a wide-image variant. No fare logic change. |
| `frontend/src/components/home/home.css` | Modified: styling for the wider popular-route city images/card. No fare logic change. |
| `frontend/public/assets/manifest.json` | Modified to list the published city and hero assets. |
| `frontend/src/assets/manifest.json` | Matching source manifest update for those assets. |
| `frontend/assets-src/` | Untracked; 30 zero-byte source placeholders (8 airline SVGs, 3 cabin JPGs, 7 city JPGs, 6 hero JPGs, 6 offer JPGs). |
| `frontend/public/assets/cities/` | Untracked; 7 real city images, 2,944,870 bytes (2,944.87 KB / 2,875.85 KiB). |
| `frontend/public/assets/hero/` | Untracked; 1 real hero image, 155,513 bytes (155.51 KB / 151.87 KiB). |
| `docs/step5a-my-trips.png` | Screenshot evidence requested in Part 5, captured during this audit; kept out of the report-only commit. |

Public asset folder totals: `cities/` 7 files / 2,944,870 bytes; `hero/` 1 / 155,513 bytes; `airlines/`, `cabins/`, and `offers/` 0 published files. **Total: 8 real public images, 3,100,383 bytes (3,100.38 KB / 3,027.72 KiB).** The tracked home/manifest diff was 5 files, 176 insertions and 49 deletions. The additions in `frontend/assets-src/` are empty placeholders, not actual image bytes.

### 0b. Backend contract/schema diff since `8be0c14`

| Area | Difference |
|---|---|
| Endpoints | No endpoint additions, removals, or path changes. |
| Booking create request | `passenger_name` became optional; `passenger_names` was added as an optional array, validated for 1–9 entries and 2–120 characters each. The backend joins the supplied names into the existing response/storage string. |
| Booking response | No response-field/schema change; PNR and existing booking response shape remain. |
| `models.py` | `Booking.passenger_name` declaration widened from `String(120)` to `String(1096)`; no new columns. |
| Existing database | The application hard-codes SQLite (`sqlite:///.../smartfare.db`); it has no production database URL override. `Base.metadata.create_all()` creates missing tables, but does not alter an existing table. SQLite does not enforce VARCHAR length, so this width-only change does not require a functional migration for the existing SQLite database. |
| Local test database | `backend/database.py` points to repository-root `smartfare.db`. The `*.db` ignore rule excludes it; it is not tracked by Git. |

No fare endpoint/request/response contract was changed in the range reviewed.

## Part 1 — Fare pipeline map

### Live BLR → DEL example: raw API fields

The live `POST /api/flights/search` request used Bangalore → Delhi, Morning → Evening, Economy, `days_left=7`, `airline_filter=ALL`, `max_stops=null`. These are three actual raw response objects from that response (including nested disruption fields):

```json
{"flight_id":"AI-135","airline":"Air_India","source_city":"Bangalore","destination_city":"Delhi","departure_time":"Morning","arrival_time":"Evening","travel_class":"Economy","stops_num":0,"duration_hrs":1.6,"days_left":7,"predicted_fare_inr":5273.71,"disruption":{"route":"Bangalore->Delhi","disruption_risk_score":0.262,"risk_level":"Moderate","avg_delay_mins_illustrative":32,"cancel_rate_pct_illustrative":2.23,"data_nature":"Illustrative/Assumed - Replace with real DGCA data"}}
{"flight_id":"SP-237","airline":"SpiceJet","source_city":"Bangalore","destination_city":"Delhi","departure_time":"Morning","arrival_time":"Evening","travel_class":"Economy","stops_num":0,"duration_hrs":2.1,"days_left":7,"predicted_fare_inr":6273.74,"disruption":{"route":"Bangalore->Delhi","disruption_risk_score":0.337,"risk_level":"High","avg_delay_mins_illustrative":37,"cancel_rate_pct_illustrative":2.87,"data_nature":"Illustrative/Assumed - Replace with real DGCA data"}}
{"flight_id":"AI-101","airline":"AirAsia","source_city":"Bangalore","destination_city":"Delhi","departure_time":"Morning","arrival_time":"Evening","travel_class":"Economy","stops_num":0,"duration_hrs":1.9,"days_left":7,"predicted_fare_inr":6363.95,"disruption":{"route":"Bangalore->Delhi","disruption_risk_score":0.29,"risk_level":"Moderate","avg_delay_mins_illustrative":34,"cancel_rate_pct_illustrative":2.47,"data_nature":"Illustrative/Assumed - Replace with real DGCA data"}}
```

### Displayed values and actual inputs

Source paths below are repository-relative. `fareEngine.js` means `frontend/src/fare/fareEngine.js`; the calculator's fare is a deterministic frontend estimate, not a quoted airline fare. “Passenger” distinguishes per-adult values from the search's trip total.

| Displayed amount | Source and function | Route/distance | Date | `days_left` | Airline | Cabin | Stops | Duration | Dep. bucket | Arr. bucket | Passengers | Fare type |
|---|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| Flight card price, per adult | `fareEngine.js` pricing used when `App.jsx` builds `enrichedFlights` | Yes | Yes | Yes, derived from date | Yes | Yes | No | No | No | No, per-adult | Yes |
| Sticky fare bar, per adult / trip total | `App.jsx` → shared trip pricing in `fareEngine.js` | Yes | Yes | Yes, derived | Yes | Yes | No | No | No | Per-adult display; passenger mix affects total | Yes |
| Cabin card “From” | `App.jsx` / `CabinFareCards.jsx` → trip pricing | Yes | Yes | Yes, derived | Yes / available choices | Yes | No | No | No | Per-adult display; trip total uses mix | Yes |
| Popular routes “From” | `homeFareService.js` → backend search availability, then `fareEngine.js` | Yes | Yes (preset dates) | Yes, derived | Yes / available choices | Yes | No | No | No | One adult per-adult display | Yes |
| Fare Alerts current fare | `App.jsx` current matching estimate → `fareEngine.js` | Yes | Yes | Yes, derived | Yes / selected match | Yes | No | No | No | Per-adult comparison | Yes |
| Fare History points | `FareHistoryModal.jsx` / history pricing → `fareEngine.js` | Yes | Yes (each shifted date) | Yes, derived | Yes / selected match | Yes | No | No | No | Per-adult comparison | Yes |

Stops, duration, and departure/arrival buckets can affect which backend flight records are returned or selected, but they are **not direct fare-engine pricing inputs** for these amounts. Passenger count does not change a per-adult fare; it affects the total. The backend model, by contrast, receives route, airline, class, stops, duration, departure/arrival buckets, and days-left; passenger count and frontend fare type are not model features.

### Where XGBoost output goes

`backend/ml_service.py` supplies `predicted_fare_inr` in the search response and the backend sorts its flight list by it. `App.jsx` then maps each flight into `enrichedFlights` and replaces that field with the fare-engine `grandTotal`; the card and sticky amounts are calculated from the fare engine. Thus the raw per-flight prediction is not the card price and is not preserved on that frontend object.

It is **not only fetched**: backend-generated `fare_trajectory[].predicted_fare_inr` is handed to the lazily rendered Fare Trajectory chart. The booking/PDF path also stores and displays a model prediction as “FARE ESTIMATE” / “Predicted Fare (ML)” in My Trips/PDF. That is distinct from the selected fare-engine display amount and can mislead as to what was booked. The `/api/meta` response reports XGBoost GroupKFold R² 0.9449, MAE ₹3,099.05, RMSE ₹5,328, on the 2022 snapshot.

## Part 2 — Model output vs formula on live API data

The live matrix made 24 real requests (six routes × two lead times × two cabins), with 12 records each: 288 flight records. Dates used were 2026-12-23 (7 days) and 2027-01-20 (35 days). Each request returned six airline labels and both 0- and 1-stop variants. No route fulfillment/mock was used. The comparison's “card price” is the production frontend fare-engine's per-adult value computed from the same returned flight and search inputs; it is not a displayed airline quotation.

| Measure | All flights |
|---|---:|
| Sample size | 288 |
| Pearson correlation: XGBoost predicted fare vs formula card fare | 0.7654 |
| Spearman rank correlation | 0.7773 |
| Median absolute percentage difference, `abs(card − model) / model` | 42.07% |
| Mean absolute percentage difference | 41.71% |

| Cabin | n | Pearson | Spearman | Median abs. % diff. | Mean abs. % diff. |
|---|---:|---:|---:|---:|---:|
| Economy | 144 | 0.3762 | 0.3680 | 26.91% | 33.51% |
| Business | 144 | 0.2145 | 0.1574 | 51.71% | 49.91% |

Largest percentage disagreements (formula card amount relative to model value):

| Route | Days | Cabin | Airline | Stops | Model ₹ | Card ₹ | Absolute % difference |
|---|---:|---|---|---:|---:|---:|---:|
| BLR–DEL | 35 | Economy | AirAsia | 0 | 2,403.74 | 6,422 | 167.17% |
| BLR–DEL | 35 | Economy | Vistara | 0 | 2,642.23 | 6,735 | 154.90% |
| BLR–DEL | 35 | Economy | Air_India | 0 | 2,724.71 | 6,537 | 139.92% |
| HYD–DEL | 35 | Economy | AirAsia | 0 | 2,152.94 | 4,643 | 115.66% |
| HYD–DEL | 35 | Economy | Air_India | 0 | 2,285.05 | 4,724 | 106.74% |

Paired same-airline/route/date/class non-stop vs one-stop predictions (one-stop minus non-stop):

| Cabin | Paired comparisons | Median delta | Mean delta | Range |
|---|---:|---:|---:|---:|
| Economy | 72 | ₹1,492.57 | ₹1,544.04 | −₹401.82 to ₹3,818.37 |
| Business | 72 | ₹7,112.98 | ₹7,289.75 | −₹981.53 to ₹17,958.03 |
| All | 144 | ₹2,308.12 | ₹4,416.89 | −₹981.53 to ₹17,958.03 |

All 144 paired predictions differed; one-stop was not invariably higher. The full row-level 288-flight matrix, with model and per-adult card values, is included below.

| Route | Date | Days left | Cabin | Flight ID | Airline | Stops | Duration (h) | XGBoost prediction (?) | Formula card / adult (?) |
|---|---|---:|---|---|---|---:|---:|---:|---:|
| BLR-DEL | 2026-12-23 | 7 | Economy | AI-135 | Air_India | 0 | 1.6 | 5,273.71 | 8,641.00 |
| BLR-DEL | 2026-12-23 | 7 | Economy | SP-237 | SpiceJet | 0 | 2.1 | 6,273.74 | 8,209.00 |
| BLR-DEL | 2026-12-23 | 7 | Economy | AI-101 | AirAsia | 0 | 1.9 | 6,363.95 | 8,481.00 |
| BLR-DEL | 2026-12-23 | 7 | Economy | VI-271 | Vistara | 0 | 1.9 | 6,451.51 | 8,917.00 |
| BLR-DEL | 2026-12-23 | 7 | Economy | IN-203 | Indigo | 0 | 2.4 | 6,634.71 | 7,744.00 |
| BLR-DEL | 2026-12-23 | 7 | Economy | AI-152 | Air_India | 1 | 3.5 | 7,042.57 | 8,641.00 |
| BLR-DEL | 2026-12-23 | 7 | Economy | GO-169 | GO_FIRST | 0 | 2.6 | 7,243.98 | 7,810.00 |
| BLR-DEL | 2026-12-23 | 7 | Economy | AI-118 | AirAsia | 1 | 3.8 | 7,584.56 | 8,481.00 |
| BLR-DEL | 2026-12-23 | 7 | Economy | SP-254 | SpiceJet | 1 | 4.0 | 8,094.93 | 8,209.00 |
| BLR-DEL | 2026-12-23 | 7 | Economy | IN-220 | Indigo | 1 | 3.0 | 8,380.40 | 7,744.00 |
| BLR-DEL | 2026-12-23 | 7 | Economy | GO-186 | GO_FIRST | 1 | 3.2 | 8,620.74 | 7,810.00 |
| BLR-DEL | 2026-12-23 | 7 | Economy | VI-288 | Vistara | 1 | 3.8 | 9,124.13 | 8,917.00 |
| BLR-DEL | 2026-12-23 | 7 | Business | AI-135 | Air_India | 0 | 1.6 | 20,765.93 | 25,136.00 |
| BLR-DEL | 2026-12-23 | 7 | Business | VI-271 | Vistara | 0 | 1.9 | 24,862.67 | 25,961.00 |
| BLR-DEL | 2026-12-23 | 7 | Business | AI-101 | AirAsia | 0 | 1.9 | 25,142.97 | 24,658.00 |
| BLR-DEL | 2026-12-23 | 7 | Business | SP-237 | SpiceJet | 0 | 2.1 | 28,063.47 | 23,845.00 |
| BLR-DEL | 2026-12-23 | 7 | Business | AI-152 | Air_India | 1 | 3.5 | 28,619.89 | 25,136.00 |
| BLR-DEL | 2026-12-23 | 7 | Business | IN-203 | Indigo | 0 | 2.4 | 34,107.56 | 22,457.00 |
| BLR-DEL | 2026-12-23 | 7 | Business | GO-169 | GO_FIRST | 0 | 2.6 | 35,524.86 | 22,656.00 |
| BLR-DEL | 2026-12-23 | 7 | Business | GO-186 | GO_FIRST | 1 | 3.2 | 37,756.97 | 22,656.00 |
| BLR-DEL | 2026-12-23 | 7 | Business | AI-118 | AirAsia | 1 | 3.8 | 37,926.33 | 24,658.00 |
| BLR-DEL | 2026-12-23 | 7 | Business | IN-220 | Indigo | 1 | 3.0 | 38,629.30 | 22,457.00 |
| BLR-DEL | 2026-12-23 | 7 | Business | SP-254 | SpiceJet | 1 | 4.0 | 41,685.68 | 23,845.00 |
| BLR-DEL | 2026-12-23 | 7 | Business | VI-288 | Vistara | 1 | 3.8 | 41,825.87 | 25,961.00 |
| BLR-DEL | 2027-01-20 | 35 | Economy | AI-101 | AirAsia | 0 | 1.9 | 2,403.74 | 6,422.00 |
| BLR-DEL | 2027-01-20 | 35 | Economy | VI-271 | Vistara | 0 | 1.9 | 2,642.23 | 6,735.00 |
| BLR-DEL | 2027-01-20 | 35 | Economy | AI-135 | Air_India | 0 | 1.6 | 2,724.71 | 6,537.00 |
| BLR-DEL | 2027-01-20 | 35 | Economy | IN-203 | Indigo | 0 | 2.4 | 3,287.54 | 5,893.00 |
| BLR-DEL | 2027-01-20 | 35 | Economy | AI-152 | Air_India | 1 | 3.5 | 3,312.84 | 6,537.00 |
| BLR-DEL | 2027-01-20 | 35 | Economy | SP-237 | SpiceJet | 0 | 2.1 | 3,429.20 | 6,227.00 |
| BLR-DEL | 2027-01-20 | 35 | Economy | AI-118 | AirAsia | 1 | 3.8 | 3,915.57 | 6,422.00 |
| BLR-DEL | 2027-01-20 | 35 | Economy | GO-169 | GO_FIRST | 0 | 2.6 | 4,283.08 | 5,941.00 |
| BLR-DEL | 2027-01-20 | 35 | Economy | IN-220 | Indigo | 1 | 3.0 | 4,538.29 | 5,893.00 |
| BLR-DEL | 2027-01-20 | 35 | Economy | GO-186 | GO_FIRST | 1 | 3.2 | 4,790.94 | 5,941.00 |
| BLR-DEL | 2027-01-20 | 35 | Economy | VI-288 | Vistara | 1 | 3.8 | 5,050.76 | 6,735.00 |
| BLR-DEL | 2027-01-20 | 35 | Economy | SP-254 | SpiceJet | 1 | 4.0 | 5,326.15 | 6,227.00 |
| BLR-DEL | 2027-01-20 | 35 | Business | AI-135 | Air_India | 0 | 1.6 | 18,182.63 | 18,851.00 |
| BLR-DEL | 2027-01-20 | 35 | Business | VI-271 | Vistara | 0 | 1.9 | 21,028.42 | 19,442.00 |
| BLR-DEL | 2027-01-20 | 35 | Business | AI-101 | AirAsia | 0 | 1.9 | 21,541.90 | 18,508.00 |
| BLR-DEL | 2027-01-20 | 35 | Business | SP-237 | SpiceJet | 0 | 2.1 | 24,474.79 | 17,925.00 |
| BLR-DEL | 2027-01-20 | 35 | Business | AI-152 | Air_India | 1 | 3.5 | 26,469.29 | 18,851.00 |
| BLR-DEL | 2027-01-20 | 35 | Business | IN-203 | Indigo | 0 | 2.4 | 30,098.19 | 16,929.00 |
| BLR-DEL | 2027-01-20 | 35 | Business | GO-169 | GO_FIRST | 0 | 2.6 | 31,379.07 | 17,071.00 |
| BLR-DEL | 2027-01-20 | 35 | Business | GO-186 | GO_FIRST | 1 | 3.2 | 33,443.76 | 17,071.00 |
| BLR-DEL | 2027-01-20 | 35 | Business | AI-118 | AirAsia | 1 | 3.8 | 33,977.73 | 18,508.00 |
| BLR-DEL | 2027-01-20 | 35 | Business | IN-220 | Indigo | 1 | 3.0 | 34,243.68 | 16,929.00 |
| BLR-DEL | 2027-01-20 | 35 | Business | SP-254 | SpiceJet | 1 | 4.0 | 37,139.42 | 17,925.00 |
| BLR-DEL | 2027-01-20 | 35 | Business | VI-288 | Vistara | 1 | 3.8 | 37,572.01 | 19,442.00 |
| DEL-BOM | 2026-12-23 | 7 | Economy | AI-135 | Air_India | 0 | 1.6 | 5,563.60 | 5,794.00 |
| DEL-BOM | 2026-12-23 | 7 | Economy | AI-101 | AirAsia | 0 | 1.9 | 6,135.92 | 5,688.00 |
| DEL-BOM | 2026-12-23 | 7 | Economy | VI-271 | Vistara | 0 | 1.9 | 6,340.43 | 5,977.00 |
| DEL-BOM | 2026-12-23 | 7 | Economy | SP-237 | SpiceJet | 0 | 2.1 | 6,567.76 | 5,509.00 |
| DEL-BOM | 2026-12-23 | 7 | Economy | IN-203 | Indigo | 0 | 2.4 | 6,936.72 | 5,202.00 |
| DEL-BOM | 2026-12-23 | 7 | Economy | AI-152 | Air_India | 1 | 3.5 | 8,090.52 | 5,794.00 |
| DEL-BOM | 2026-12-23 | 7 | Economy | GO-169 | GO_FIRST | 0 | 2.6 | 8,099.62 | 5,246.00 |
| DEL-BOM | 2026-12-23 | 7 | Economy | AI-118 | AirAsia | 1 | 3.8 | 8,197.64 | 5,688.00 |
| DEL-BOM | 2026-12-23 | 7 | Economy | IN-220 | Indigo | 1 | 3.0 | 9,150.53 | 5,202.00 |
| DEL-BOM | 2026-12-23 | 7 | Economy | SP-254 | SpiceJet | 1 | 4.0 | 9,231.67 | 5,509.00 |
| DEL-BOM | 2026-12-23 | 7 | Economy | GO-186 | GO_FIRST | 1 | 3.2 | 9,554.77 | 5,246.00 |
| DEL-BOM | 2026-12-23 | 7 | Economy | VI-288 | Vistara | 1 | 3.8 | 9,584.00 | 5,977.00 |
| DEL-BOM | 2026-12-23 | 7 | Business | AI-135 | Air_India | 0 | 1.6 | 21,619.60 | 16,693.00 |
| DEL-BOM | 2026-12-23 | 7 | Business | AI-152 | Air_India | 1 | 3.5 | 23,289.29 | 16,693.00 |
| DEL-BOM | 2026-12-23 | 7 | Business | AI-101 | AirAsia | 0 | 1.9 | 28,058.86 | 16,377.00 |
| DEL-BOM | 2026-12-23 | 7 | Business | VI-271 | Vistara | 0 | 1.9 | 28,720.20 | 17,237.00 |
| DEL-BOM | 2026-12-23 | 7 | Business | SP-237 | SpiceJet | 0 | 2.1 | 30,663.44 | 15,841.00 |
| DEL-BOM | 2026-12-23 | 7 | Business | IN-203 | Indigo | 0 | 2.4 | 31,718.96 | 14,925.00 |
| DEL-BOM | 2026-12-23 | 7 | Business | GO-186 | GO_FIRST | 1 | 3.2 | 31,879.25 | 15,056.00 |
| DEL-BOM | 2026-12-23 | 7 | Business | AI-118 | AirAsia | 1 | 3.8 | 32,073.12 | 16,377.00 |
| DEL-BOM | 2026-12-23 | 7 | Business | IN-220 | Indigo | 1 | 3.0 | 32,761.42 | 14,925.00 |
| DEL-BOM | 2026-12-23 | 7 | Business | GO-169 | GO_FIRST | 0 | 2.6 | 32,860.78 | 15,056.00 |
| DEL-BOM | 2026-12-23 | 7 | Business | VI-288 | Vistara | 1 | 3.8 | 35,591.62 | 17,237.00 |
| DEL-BOM | 2026-12-23 | 7 | Business | SP-254 | SpiceJet | 1 | 4.0 | 35,775.43 | 15,841.00 |
| DEL-BOM | 2027-01-20 | 35 | Economy | AI-101 | AirAsia | 0 | 1.9 | 2,560.12 | 4,361.00 |
| DEL-BOM | 2027-01-20 | 35 | Economy | AI-135 | Air_India | 0 | 1.6 | 2,722.97 | 4,438.00 |
| DEL-BOM | 2027-01-20 | 35 | Economy | VI-271 | Vistara | 0 | 1.9 | 2,780.52 | 4,569.00 |
| DEL-BOM | 2027-01-20 | 35 | Economy | IN-203 | Indigo | 0 | 2.4 | 3,189.22 | 4,008.00 |
| DEL-BOM | 2027-01-20 | 35 | Economy | AI-152 | Air_India | 1 | 3.5 | 3,366.81 | 4,438.00 |
| DEL-BOM | 2027-01-20 | 35 | Economy | SP-237 | SpiceJet | 0 | 2.1 | 3,654.03 | 4,231.00 |
| DEL-BOM | 2027-01-20 | 35 | Economy | AI-118 | AirAsia | 1 | 3.8 | 3,930.19 | 4,361.00 |
| DEL-BOM | 2027-01-20 | 35 | Economy | IN-220 | Indigo | 1 | 3.0 | 4,476.80 | 4,008.00 |
| DEL-BOM | 2027-01-20 | 35 | Economy | GO-169 | GO_FIRST | 0 | 2.6 | 4,577.09 | 4,041.00 |
| DEL-BOM | 2027-01-20 | 35 | Economy | VI-288 | Vistara | 1 | 3.8 | 4,716.00 | 4,569.00 |
| DEL-BOM | 2027-01-20 | 35 | Economy | GO-186 | GO_FIRST | 1 | 3.2 | 5,077.70 | 4,041.00 |
| DEL-BOM | 2027-01-20 | 35 | Economy | SP-254 | SpiceJet | 1 | 4.0 | 5,663.47 | 4,231.00 |
| DEL-BOM | 2027-01-20 | 35 | Business | AI-135 | Air_India | 0 | 1.6 | 19,515.98 | 12,641.00 |
| DEL-BOM | 2027-01-20 | 35 | Business | AI-152 | Air_India | 1 | 3.5 | 22,869.31 | 12,641.00 |
| DEL-BOM | 2027-01-20 | 35 | Business | AI-101 | AirAsia | 0 | 1.9 | 24,703.04 | 12,413.00 |
| DEL-BOM | 2027-01-20 | 35 | Business | VI-271 | Vistara | 0 | 1.9 | 24,771.78 | 13,034.00 |
| DEL-BOM | 2027-01-20 | 35 | Business | SP-237 | SpiceJet | 0 | 2.1 | 26,580.75 | 12,024.00 |
| DEL-BOM | 2027-01-20 | 35 | Business | IN-203 | Indigo | 0 | 2.4 | 29,394.10 | 11,360.00 |
| DEL-BOM | 2027-01-20 | 35 | Business | GO-186 | GO_FIRST | 1 | 3.2 | 30,017.26 | 11,455.00 |
| DEL-BOM | 2027-01-20 | 35 | Business | AI-118 | AirAsia | 1 | 3.8 | 30,347.96 | 12,413.00 |
| DEL-BOM | 2027-01-20 | 35 | Business | GO-169 | GO_FIRST | 0 | 2.6 | 30,489.96 | 11,455.00 |
| DEL-BOM | 2027-01-20 | 35 | Business | IN-220 | Indigo | 1 | 3.0 | 30,736.57 | 11,360.00 |
| DEL-BOM | 2027-01-20 | 35 | Business | VI-288 | Vistara | 1 | 3.8 | 33,002.92 | 13,034.00 |
| DEL-BOM | 2027-01-20 | 35 | Business | SP-254 | SpiceJet | 1 | 4.0 | 33,693.73 | 12,024.00 |
| BLR-BOM | 2026-12-23 | 7 | Economy | AI-135 | Air_India | 0 | 1.6 | 4,041.06 | 4,441.00 |
| BLR-BOM | 2026-12-23 | 7 | Economy | AI-101 | AirAsia | 0 | 1.9 | 5,629.58 | 4,361.00 |
| BLR-BOM | 2026-12-23 | 7 | Economy | SP-237 | SpiceJet | 0 | 2.1 | 5,735.80 | 4,224.00 |
| BLR-BOM | 2026-12-23 | 7 | Economy | IN-203 | Indigo | 0 | 2.4 | 5,797.30 | 3,992.00 |
| BLR-BOM | 2026-12-23 | 7 | Economy | VI-271 | Vistara | 0 | 1.9 | 5,939.86 | 4,579.00 |
| BLR-BOM | 2026-12-23 | 7 | Economy | AI-152 | Air_India | 1 | 3.5 | 6,660.40 | 4,441.00 |
| BLR-BOM | 2026-12-23 | 7 | Economy | GO-169 | GO_FIRST | 0 | 2.6 | 7,523.50 | 4,025.00 |
| BLR-BOM | 2026-12-23 | 7 | Economy | AI-118 | AirAsia | 1 | 3.8 | 8,291.50 | 4,361.00 |
| BLR-BOM | 2026-12-23 | 7 | Economy | IN-220 | Indigo | 1 | 3.0 | 8,681.08 | 3,992.00 |
| BLR-BOM | 2026-12-23 | 7 | Economy | SP-254 | SpiceJet | 1 | 4.0 | 8,702.45 | 4,224.00 |
| BLR-BOM | 2026-12-23 | 7 | Economy | GO-186 | GO_FIRST | 1 | 3.2 | 9,016.07 | 4,025.00 |
| BLR-BOM | 2026-12-23 | 7 | Economy | VI-288 | Vistara | 1 | 3.8 | 9,758.23 | 4,579.00 |
| BLR-BOM | 2026-12-23 | 7 | Business | AI-135 | Air_India | 0 | 1.6 | 20,083.53 | 12,680.00 |
| BLR-BOM | 2026-12-23 | 7 | Business | AI-101 | AirAsia | 0 | 1.9 | 23,594.70 | 12,441.00 |
| BLR-BOM | 2026-12-23 | 7 | Business | VI-271 | Vistara | 0 | 1.9 | 23,712.96 | 13,094.00 |
| BLR-BOM | 2026-12-23 | 7 | Business | AI-152 | Air_India | 1 | 3.5 | 24,434.43 | 12,680.00 |
| BLR-BOM | 2026-12-23 | 7 | Business | SP-237 | SpiceJet | 0 | 2.1 | 26,079.95 | 12,034.00 |
| BLR-BOM | 2026-12-23 | 7 | Business | IN-203 | Indigo | 0 | 2.4 | 32,755.25 | 11,338.00 |
| BLR-BOM | 2026-12-23 | 7 | Business | GO-169 | GO_FIRST | 0 | 2.6 | 33,910.25 | 11,438.00 |
| BLR-BOM | 2026-12-23 | 7 | Business | GO-186 | GO_FIRST | 1 | 3.2 | 36,043.55 | 11,438.00 |
| BLR-BOM | 2026-12-23 | 7 | Business | AI-118 | AirAsia | 1 | 3.8 | 36,432.95 | 12,441.00 |
| BLR-BOM | 2026-12-23 | 7 | Business | IN-220 | Indigo | 1 | 3.0 | 36,833.23 | 11,338.00 |
| BLR-BOM | 2026-12-23 | 7 | Business | SP-254 | SpiceJet | 1 | 4.0 | 39,897.66 | 12,034.00 |
| BLR-BOM | 2026-12-23 | 7 | Business | VI-288 | Vistara | 1 | 3.8 | 41,670.99 | 13,094.00 |
| BLR-BOM | 2027-01-20 | 35 | Economy | AI-101 | AirAsia | 0 | 1.9 | 2,093.49 | 3,149.00 |
| BLR-BOM | 2027-01-20 | 35 | Economy | AI-135 | Air_India | 0 | 1.6 | 2,311.82 | 3,204.00 |
| BLR-BOM | 2027-01-20 | 35 | Economy | VI-271 | Vistara | 0 | 1.9 | 2,683.47 | 3,295.00 |
| BLR-BOM | 2027-01-20 | 35 | Economy | IN-203 | Indigo | 0 | 2.4 | 2,929.91 | 2,904.00 |
| BLR-BOM | 2027-01-20 | 35 | Economy | SP-237 | SpiceJet | 0 | 2.1 | 3,310.31 | 3,059.00 |
| BLR-BOM | 2027-01-20 | 35 | Economy | AI-152 | Air_India | 1 | 3.5 | 3,730.03 | 3,204.00 |
| BLR-BOM | 2027-01-20 | 35 | Economy | AI-118 | AirAsia | 1 | 3.8 | 4,396.31 | 3,149.00 |
| BLR-BOM | 2027-01-20 | 35 | Economy | GO-169 | GO_FIRST | 0 | 2.6 | 4,940.60 | 2,926.00 |
| BLR-BOM | 2027-01-20 | 35 | Economy | IN-220 | Indigo | 1 | 3.0 | 5,104.20 | 2,904.00 |
| BLR-BOM | 2027-01-20 | 35 | Economy | GO-186 | GO_FIRST | 1 | 3.2 | 5,639.57 | 2,926.00 |
| BLR-BOM | 2027-01-20 | 35 | Economy | VI-288 | Vistara | 1 | 3.8 | 5,707.57 | 3,295.00 |
| BLR-BOM | 2027-01-20 | 35 | Economy | SP-254 | SpiceJet | 1 | 4.0 | 6,103.61 | 3,059.00 |
| BLR-BOM | 2027-01-20 | 35 | Business | AI-135 | Air_India | 0 | 1.6 | 18,791.04 | 8,983.00 |
| BLR-BOM | 2027-01-20 | 35 | Business | VI-271 | Vistara | 0 | 1.9 | 21,272.99 | 9,260.00 |
| BLR-BOM | 2027-01-20 | 35 | Business | AI-101 | AirAsia | 0 | 1.9 | 21,368.00 | 8,824.00 |
| BLR-BOM | 2027-01-20 | 35 | Business | AI-152 | Air_India | 1 | 3.5 | 23,498.50 | 8,983.00 |
| BLR-BOM | 2027-01-20 | 35 | Business | SP-237 | SpiceJet | 0 | 2.1 | 23,901.79 | 8,552.00 |
| BLR-BOM | 2027-01-20 | 35 | Business | IN-203 | Indigo | 0 | 2.4 | 29,757.45 | 8,087.00 |
| BLR-BOM | 2027-01-20 | 35 | Business | GO-169 | GO_FIRST | 0 | 2.6 | 30,938.38 | 8,153.00 |
| BLR-BOM | 2027-01-20 | 35 | Business | GO-186 | GO_FIRST | 1 | 3.2 | 32,827.77 | 8,153.00 |
| BLR-BOM | 2027-01-20 | 35 | Business | AI-118 | AirAsia | 1 | 3.8 | 33,054.96 | 8,824.00 |
| BLR-BOM | 2027-01-20 | 35 | Business | IN-220 | Indigo | 1 | 3.0 | 33,382.70 | 8,087.00 |
| BLR-BOM | 2027-01-20 | 35 | Business | SP-254 | SpiceJet | 1 | 4.0 | 36,341.77 | 8,552.00 |
| BLR-BOM | 2027-01-20 | 35 | Business | VI-288 | Vistara | 1 | 3.8 | 38,035.53 | 9,260.00 |
| HYD-DEL | 2026-12-23 | 7 | Economy | AI-135 | Air_India | 0 | 1.6 | 5,140.60 | 6,660.00 |
| HYD-DEL | 2026-12-23 | 7 | Economy | AI-152 | Air_India | 1 | 3.5 | 5,837.38 | 6,660.00 |
| HYD-DEL | 2026-12-23 | 7 | Economy | AI-118 | AirAsia | 1 | 3.8 | 6,025.32 | 6,537.00 |
| HYD-DEL | 2026-12-23 | 7 | Economy | AI-101 | AirAsia | 0 | 1.9 | 6,059.40 | 6,537.00 |
| HYD-DEL | 2026-12-23 | 7 | Economy | SP-237 | SpiceJet | 0 | 2.1 | 6,096.06 | 6,328.00 |
| HYD-DEL | 2026-12-23 | 7 | Economy | VI-271 | Vistara | 0 | 1.9 | 6,107.20 | 6,871.00 |
| HYD-DEL | 2026-12-23 | 7 | Economy | SP-254 | SpiceJet | 1 | 4.0 | 6,310.07 | 6,328.00 |
| HYD-DEL | 2026-12-23 | 7 | Economy | GO-169 | GO_FIRST | 0 | 2.6 | 6,638.10 | 6,023.00 |
| HYD-DEL | 2026-12-23 | 7 | Economy | IN-203 | Indigo | 0 | 2.4 | 6,797.94 | 5,972.00 |
| HYD-DEL | 2026-12-23 | 7 | Economy | GO-186 | GO_FIRST | 1 | 3.2 | 7,083.64 | 6,023.00 |
| HYD-DEL | 2026-12-23 | 7 | Economy | IN-220 | Indigo | 1 | 3.0 | 7,238.36 | 5,972.00 |
| HYD-DEL | 2026-12-23 | 7 | Economy | VI-288 | Vistara | 1 | 3.8 | 7,241.94 | 6,871.00 |
| HYD-DEL | 2026-12-23 | 7 | Business | AI-135 | Air_India | 0 | 1.6 | 18,448.91 | 19,264.00 |
| HYD-DEL | 2026-12-23 | 7 | Business | AI-101 | AirAsia | 0 | 1.9 | 21,730.49 | 18,898.00 |
| HYD-DEL | 2026-12-23 | 7 | Business | VI-271 | Vistara | 0 | 1.9 | 22,035.91 | 19,897.00 |
| HYD-DEL | 2026-12-23 | 7 | Business | AI-152 | Air_India | 1 | 3.5 | 23,107.01 | 19,264.00 |
| HYD-DEL | 2026-12-23 | 7 | Business | SP-237 | SpiceJet | 0 | 2.1 | 24,785.78 | 18,275.00 |
| HYD-DEL | 2026-12-23 | 7 | Business | IN-203 | Indigo | 0 | 2.4 | 27,567.65 | 17,210.00 |
| HYD-DEL | 2026-12-23 | 7 | Business | GO-169 | GO_FIRST | 0 | 2.6 | 28,351.01 | 17,363.00 |
| HYD-DEL | 2026-12-23 | 7 | Business | GO-186 | GO_FIRST | 1 | 3.2 | 30,109.03 | 17,363.00 |
| HYD-DEL | 2026-12-23 | 7 | Business | AI-118 | AirAsia | 1 | 3.8 | 30,203.80 | 18,898.00 |
| HYD-DEL | 2026-12-23 | 7 | Business | IN-220 | Indigo | 1 | 3.0 | 30,757.98 | 17,210.00 |
| HYD-DEL | 2026-12-23 | 7 | Business | VI-288 | Vistara | 1 | 3.8 | 32,651.87 | 19,897.00 |
| HYD-DEL | 2026-12-23 | 7 | Business | SP-254 | SpiceJet | 1 | 4.0 | 33,612.01 | 18,275.00 |
| HYD-DEL | 2027-01-20 | 35 | Economy | AI-101 | AirAsia | 0 | 1.9 | 2,152.94 | 4,643.00 |
| HYD-DEL | 2027-01-20 | 35 | Economy | AI-135 | Air_India | 0 | 1.6 | 2,285.05 | 4,724.00 |
| HYD-DEL | 2027-01-20 | 35 | Economy | AI-152 | Air_India | 1 | 3.5 | 2,781.07 | 4,724.00 |
| HYD-DEL | 2027-01-20 | 35 | Economy | VI-271 | Vistara | 0 | 1.9 | 2,899.05 | 4,865.00 |
| HYD-DEL | 2027-01-20 | 35 | Economy | IN-203 | Indigo | 0 | 2.4 | 3,013.18 | 4,269.00 |
| HYD-DEL | 2027-01-20 | 35 | Economy | SP-237 | SpiceJet | 0 | 2.1 | 3,366.94 | 4,506.00 |
| HYD-DEL | 2027-01-20 | 35 | Economy | AI-118 | AirAsia | 1 | 3.8 | 3,569.34 | 4,643.00 |
| HYD-DEL | 2027-01-20 | 35 | Economy | GO-169 | GO_FIRST | 0 | 2.6 | 3,862.71 | 4,303.00 |
| HYD-DEL | 2027-01-20 | 35 | Economy | IN-220 | Indigo | 1 | 3.0 | 4,385.41 | 4,269.00 |
| HYD-DEL | 2027-01-20 | 35 | Economy | GO-186 | GO_FIRST | 1 | 3.2 | 4,436.54 | 4,303.00 |
| HYD-DEL | 2027-01-20 | 35 | Economy | VI-288 | Vistara | 1 | 3.8 | 5,039.06 | 4,865.00 |
| HYD-DEL | 2027-01-20 | 35 | Economy | SP-254 | SpiceJet | 1 | 4.0 | 5,178.34 | 4,506.00 |
| HYD-DEL | 2027-01-20 | 35 | Business | AI-135 | Air_India | 0 | 1.6 | 16,312.76 | 13,485.00 |
| HYD-DEL | 2027-01-20 | 35 | Business | AI-101 | AirAsia | 0 | 1.9 | 19,198.02 | 13,242.00 |
| HYD-DEL | 2027-01-20 | 35 | Business | VI-271 | Vistara | 0 | 1.9 | 19,385.96 | 13,903.00 |
| HYD-DEL | 2027-01-20 | 35 | Business | AI-152 | Air_India | 1 | 3.5 | 20,931.25 | 13,485.00 |
| HYD-DEL | 2027-01-20 | 35 | Business | SP-237 | SpiceJet | 0 | 2.1 | 22,401.17 | 12,830.00 |
| HYD-DEL | 2027-01-20 | 35 | Business | IN-203 | Indigo | 0 | 2.4 | 24,553.07 | 12,127.00 |
| HYD-DEL | 2027-01-20 | 35 | Business | GO-169 | GO_FIRST | 0 | 2.6 | 25,303.27 | 12,227.00 |
| HYD-DEL | 2027-01-20 | 35 | Business | GO-186 | GO_FIRST | 1 | 3.2 | 26,882.78 | 12,227.00 |
| HYD-DEL | 2027-01-20 | 35 | Business | AI-118 | AirAsia | 1 | 3.8 | 27,270.85 | 13,242.00 |
| HYD-DEL | 2027-01-20 | 35 | Business | IN-220 | Indigo | 1 | 3.0 | 27,465.71 | 12,127.00 |
| HYD-DEL | 2027-01-20 | 35 | Business | VI-288 | Vistara | 1 | 3.8 | 29,107.98 | 13,903.00 |
| HYD-DEL | 2027-01-20 | 35 | Business | SP-254 | SpiceJet | 1 | 4.0 | 30,166.07 | 12,830.00 |
| MAA-BLR | 2026-12-23 | 7 | Economy | AI-135 | Air_India | 0 | 1.6 | 4,543.82 | 2,956.00 |
| MAA-BLR | 2026-12-23 | 7 | Economy | SP-237 | SpiceJet | 0 | 2.1 | 5,059.95 | 2,808.00 |
| MAA-BLR | 2026-12-23 | 7 | Economy | AI-101 | AirAsia | 0 | 1.9 | 5,612.77 | 2,901.00 |
| MAA-BLR | 2026-12-23 | 7 | Economy | IN-203 | Indigo | 0 | 2.4 | 5,956.80 | 2,648.00 |
| MAA-BLR | 2026-12-23 | 7 | Economy | VI-271 | Vistara | 0 | 1.9 | 6,033.51 | 3,051.00 |
| MAA-BLR | 2026-12-23 | 7 | Economy | GO-169 | GO_FIRST | 0 | 2.6 | 6,991.38 | 2,671.00 |
| MAA-BLR | 2026-12-23 | 7 | Economy | SP-254 | SpiceJet | 1 | 4.0 | 7,368.07 | 2,808.00 |
| MAA-BLR | 2026-12-23 | 7 | Economy | AI-152 | Air_India | 1 | 3.5 | 7,580.70 | 2,956.00 |
| MAA-BLR | 2026-12-23 | 7 | Economy | IN-220 | Indigo | 1 | 3.0 | 7,720.87 | 2,648.00 |
| MAA-BLR | 2026-12-23 | 7 | Economy | AI-118 | AirAsia | 1 | 3.8 | 8,003.36 | 2,901.00 |
| MAA-BLR | 2026-12-23 | 7 | Economy | GO-186 | GO_FIRST | 1 | 3.2 | 8,568.82 | 2,671.00 |
| MAA-BLR | 2026-12-23 | 7 | Economy | VI-288 | Vistara | 1 | 3.8 | 9,506.12 | 3,051.00 |
| MAA-BLR | 2026-12-23 | 7 | Business | AI-135 | Air_India | 0 | 1.6 | 15,536.51 | 8,307.00 |
| MAA-BLR | 2026-12-23 | 7 | Business | VI-271 | Vistara | 0 | 1.9 | 20,121.06 | 8,589.00 |
| MAA-BLR | 2026-12-23 | 7 | Business | AI-101 | AirAsia | 0 | 1.9 | 20,672.67 | 8,142.00 |
| MAA-BLR | 2026-12-23 | 7 | Business | SP-237 | SpiceJet | 0 | 2.1 | 22,388.95 | 7,863.00 |
| MAA-BLR | 2026-12-23 | 7 | Business | AI-152 | Air_India | 1 | 3.5 | 25,020.21 | 8,307.00 |
| MAA-BLR | 2026-12-23 | 7 | Business | IN-203 | Indigo | 0 | 2.4 | 29,230.66 | 7,386.00 |
| MAA-BLR | 2026-12-23 | 7 | Business | GO-169 | GO_FIRST | 0 | 2.6 | 30,386.91 | 7,455.00 |
| MAA-BLR | 2026-12-23 | 7 | Business | GO-186 | GO_FIRST | 1 | 3.2 | 30,388.84 | 7,455.00 |
| MAA-BLR | 2026-12-23 | 7 | Business | AI-118 | AirAsia | 1 | 3.8 | 30,825.04 | 8,142.00 |
| MAA-BLR | 2026-12-23 | 7 | Business | IN-220 | Indigo | 1 | 3.0 | 30,997.40 | 7,386.00 |
| MAA-BLR | 2026-12-23 | 7 | Business | VI-288 | Vistara | 1 | 3.8 | 32,830.65 | 8,589.00 |
| MAA-BLR | 2026-12-23 | 7 | Business | SP-254 | SpiceJet | 1 | 4.0 | 33,595.96 | 7,863.00 |
| MAA-BLR | 2027-01-20 | 35 | Economy | AI-135 | Air_India | 0 | 1.6 | 1,789.80 | 2,210.00 |
| MAA-BLR | 2027-01-20 | 35 | Economy | AI-101 | AirAsia | 0 | 1.9 | 1,836.51 | 2,172.00 |
| MAA-BLR | 2027-01-20 | 35 | Economy | VI-271 | Vistara | 0 | 1.9 | 2,436.93 | 2,278.00 |
| MAA-BLR | 2027-01-20 | 35 | Economy | SP-237 | SpiceJet | 0 | 2.1 | 2,617.06 | 2,105.00 |
| MAA-BLR | 2027-01-20 | 35 | Economy | AI-152 | Air_India | 1 | 3.5 | 2,669.42 | 2,210.00 |
| MAA-BLR | 2027-01-20 | 35 | Economy | IN-203 | Indigo | 0 | 2.4 | 3,083.38 | 1,992.00 |
| MAA-BLR | 2027-01-20 | 35 | Economy | AI-118 | AirAsia | 1 | 3.8 | 3,516.65 | 2,172.00 |
| MAA-BLR | 2027-01-20 | 35 | Economy | IN-220 | Indigo | 1 | 3.0 | 3,970.70 | 1,992.00 |
| MAA-BLR | 2027-01-20 | 35 | Economy | SP-254 | SpiceJet | 1 | 4.0 | 4,568.39 | 2,105.00 |
| MAA-BLR | 2027-01-20 | 35 | Economy | VI-288 | Vistara | 1 | 3.8 | 4,737.36 | 2,278.00 |
| MAA-BLR | 2027-01-20 | 35 | Economy | GO-169 | GO_FIRST | 0 | 2.6 | 5,001.29 | 2,008.00 |
| MAA-BLR | 2027-01-20 | 35 | Economy | GO-186 | GO_FIRST | 1 | 3.2 | 5,537.01 | 2,008.00 |
| MAA-BLR | 2027-01-20 | 35 | Business | AI-135 | Air_India | 0 | 1.6 | 15,934.15 | 6,078.00 |
| MAA-BLR | 2027-01-20 | 35 | Business | VI-271 | Vistara | 0 | 1.9 | 19,086.16 | 6,279.00 |
| MAA-BLR | 2027-01-20 | 35 | Business | AI-101 | AirAsia | 0 | 1.9 | 19,890.04 | 5,962.00 |
| MAA-BLR | 2027-01-20 | 35 | Business | SP-237 | SpiceJet | 0 | 2.1 | 21,553.92 | 5,765.00 |
| MAA-BLR | 2027-01-20 | 35 | Business | AI-152 | Air_India | 1 | 3.5 | 25,610.14 | 6,078.00 |
| MAA-BLR | 2027-01-20 | 35 | Business | IN-203 | Indigo | 0 | 2.4 | 27,777.44 | 5,426.00 |
| MAA-BLR | 2027-01-20 | 35 | Business | GO-186 | GO_FIRST | 1 | 3.2 | 29,116.87 | 5,475.00 |
| MAA-BLR | 2027-01-20 | 35 | Business | GO-169 | GO_FIRST | 0 | 2.6 | 29,120.44 | 5,475.00 |
| MAA-BLR | 2027-01-20 | 35 | Business | IN-220 | Indigo | 1 | 3.0 | 29,544.63 | 5,426.00 |
| MAA-BLR | 2027-01-20 | 35 | Business | AI-118 | AirAsia | 1 | 3.8 | 29,594.31 | 5,962.00 |
| MAA-BLR | 2027-01-20 | 35 | Business | VI-288 | Vistara | 1 | 3.8 | 30,854.21 | 6,279.00 |
| MAA-BLR | 2027-01-20 | 35 | Business | SP-254 | SpiceJet | 1 | 4.0 | 31,803.73 | 5,765.00 |
| CCU-DEL | 2026-12-23 | 7 | Economy | AI-135 | Air_India | 0 | 1.6 | 6,615.06 | 6,975.00 |
| CCU-DEL | 2026-12-23 | 7 | Economy | AI-118 | AirAsia | 1 | 3.8 | 6,964.73 | 6,846.00 |
| CCU-DEL | 2026-12-23 | 7 | Economy | AI-101 | AirAsia | 0 | 1.9 | 7,118.22 | 6,846.00 |
| CCU-DEL | 2026-12-23 | 7 | Economy | IN-203 | Indigo | 0 | 2.4 | 7,504.67 | 6,252.00 |
| CCU-DEL | 2026-12-23 | 7 | Economy | GO-169 | GO_FIRST | 0 | 2.6 | 7,557.50 | 6,305.00 |
| CCU-DEL | 2026-12-23 | 7 | Economy | AI-152 | Air_India | 1 | 3.5 | 7,629.94 | 6,975.00 |
| CCU-DEL | 2026-12-23 | 7 | Economy | SP-237 | SpiceJet | 0 | 2.1 | 7,769.29 | 6,626.00 |
| CCU-DEL | 2026-12-23 | 7 | Economy | SP-254 | SpiceJet | 1 | 4.0 | 8,192.37 | 6,626.00 |
| CCU-DEL | 2026-12-23 | 7 | Economy | IN-220 | Indigo | 1 | 3.0 | 8,525.58 | 6,252.00 |
| CCU-DEL | 2026-12-23 | 7 | Economy | GO-186 | GO_FIRST | 1 | 3.2 | 8,656.22 | 6,305.00 |
| CCU-DEL | 2026-12-23 | 7 | Economy | VI-271 | Vistara | 0 | 1.9 | 9,092.36 | 7,196.00 |
| CCU-DEL | 2026-12-23 | 7 | Economy | VI-288 | Vistara | 1 | 3.8 | 10,671.50 | 7,196.00 |
| CCU-DEL | 2026-12-23 | 7 | Business | AI-135 | Air_India | 0 | 1.6 | 20,371.42 | 20,198.00 |
| CCU-DEL | 2026-12-23 | 7 | Business | AI-152 | Air_India | 1 | 3.5 | 26,347.34 | 20,198.00 |
| CCU-DEL | 2026-12-23 | 7 | Business | AI-101 | AirAsia | 0 | 1.9 | 27,235.08 | 19,813.00 |
| CCU-DEL | 2026-12-23 | 7 | Business | VI-271 | Vistara | 0 | 1.9 | 27,308.47 | 20,862.00 |
| CCU-DEL | 2026-12-23 | 7 | Business | SP-237 | SpiceJet | 0 | 2.1 | 30,357.54 | 19,157.00 |
| CCU-DEL | 2026-12-23 | 7 | Business | IN-203 | Indigo | 0 | 2.4 | 36,020.43 | 18,040.00 |
| CCU-DEL | 2026-12-23 | 7 | Business | GO-169 | GO_FIRST | 0 | 2.6 | 36,669.02 | 18,199.00 |
| CCU-DEL | 2026-12-23 | 7 | Business | AI-118 | AirAsia | 1 | 3.8 | 38,917.92 | 19,813.00 |
| CCU-DEL | 2026-12-23 | 7 | Business | GO-186 | GO_FIRST | 1 | 3.2 | 38,941.68 | 18,199.00 |
| CCU-DEL | 2026-12-23 | 7 | Business | IN-220 | Indigo | 1 | 3.0 | 39,834.22 | 18,040.00 |
| CCU-DEL | 2026-12-23 | 7 | Business | SP-254 | SpiceJet | 1 | 4.0 | 42,045.67 | 19,157.00 |
| CCU-DEL | 2026-12-23 | 7 | Business | VI-288 | Vistara | 1 | 3.8 | 43,405.07 | 20,862.00 |
| CCU-DEL | 2027-01-20 | 35 | Economy | AI-152 | Air_India | 1 | 3.5 | 3,550.83 | 4,879.00 |
| CCU-DEL | 2027-01-20 | 35 | Economy | AI-135 | Air_India | 0 | 1.6 | 3,952.65 | 4,879.00 |
| CCU-DEL | 2027-01-20 | 35 | Economy | AI-101 | AirAsia | 0 | 1.9 | 4,119.46 | 4,796.00 |
| CCU-DEL | 2027-01-20 | 35 | Economy | IN-203 | Indigo | 0 | 2.4 | 4,276.06 | 4,410.00 |
| CCU-DEL | 2027-01-20 | 35 | Economy | AI-118 | AirAsia | 1 | 3.8 | 4,360.77 | 4,796.00 |
| CCU-DEL | 2027-01-20 | 35 | Economy | GO-169 | GO_FIRST | 0 | 2.6 | 4,584.81 | 4,444.00 |
| CCU-DEL | 2027-01-20 | 35 | Economy | VI-271 | Vistara | 0 | 1.9 | 4,781.01 | 5,024.00 |
| CCU-DEL | 2027-01-20 | 35 | Economy | IN-220 | Indigo | 1 | 3.0 | 5,024.59 | 4,410.00 |
| CCU-DEL | 2027-01-20 | 35 | Economy | GO-186 | GO_FIRST | 1 | 3.2 | 5,140.43 | 4,444.00 |
| CCU-DEL | 2027-01-20 | 35 | Economy | SP-237 | SpiceJet | 0 | 2.1 | 5,768.70 | 4,653.00 |
| CCU-DEL | 2027-01-20 | 35 | Economy | VI-288 | Vistara | 1 | 3.8 | 6,155.09 | 5,024.00 |
| CCU-DEL | 2027-01-20 | 35 | Economy | SP-254 | SpiceJet | 1 | 4.0 | 6,410.64 | 4,653.00 |
| CCU-DEL | 2027-01-20 | 35 | Business | AI-135 | Air_India | 0 | 1.6 | 17,158.91 | 13,940.00 |
| CCU-DEL | 2027-01-20 | 35 | Business | VI-271 | Vistara | 0 | 1.9 | 22,598.29 | 14,373.00 |
| CCU-DEL | 2027-01-20 | 35 | Business | AI-101 | AirAsia | 0 | 1.9 | 23,107.61 | 13,690.00 |
| CCU-DEL | 2027-01-20 | 35 | Business | AI-152 | Air_India | 1 | 3.5 | 23,153.45 | 13,940.00 |
| CCU-DEL | 2027-01-20 | 35 | Business | SP-237 | SpiceJet | 0 | 2.1 | 26,464.38 | 13,264.00 |
| CCU-DEL | 2027-01-20 | 35 | Business | IN-203 | Indigo | 0 | 2.4 | 30,815.20 | 12,536.00 |
| CCU-DEL | 2027-01-20 | 35 | Business | GO-169 | GO_FIRST | 0 | 2.6 | 31,430.62 | 12,640.00 |
| CCU-DEL | 2027-01-20 | 35 | Business | GO-186 | GO_FIRST | 1 | 3.2 | 33,983.46 | 12,640.00 |
| CCU-DEL | 2027-01-20 | 35 | Business | AI-118 | AirAsia | 1 | 3.8 | 34,397.91 | 13,690.00 |
| CCU-DEL | 2027-01-20 | 35 | Business | IN-220 | Indigo | 1 | 3.0 | 34,700.34 | 12,536.00 |
| CCU-DEL | 2027-01-20 | 35 | Business | SP-254 | SpiceJet | 1 | 4.0 | 36,867.77 | 13,264.00 |
| CCU-DEL | 2027-01-20 | 35 | Business | VI-288 | Vistara | 1 | 3.8 | 37,783.21 | 14,373.00 |

## Part 3 — What `Clean_Dataset.csv` says

Dataset size: 300,153 rows, 2022 snapshot. Values are medians and row counts, split by `class`. Stops are parsed distinctly as 0, 1, and 2+; “2+” must not be conflated with one stop.

### Stops

| Cabin | Stops | Median price (₹) | Rows |
|---|---|---:|---:|
| Economy | 0 | 3,531 | 27,902 |
| Economy | 1 | 5,937 | 166,561 |
| Economy | 2+ | 8,012 | 12,203 |
| Business | 0 | 27,864 | 8,102 |
| Business | 1 | 54,608 | 84,302 |
| Business | 2+ | 68,743 | 1,083 |

### Days-left bands

| Cabin | Days left | Median price (₹) | Rows |
|---|---|---:|---:|
| Economy | 1–3 | 13,182 | 7,105 |
| Economy | 4–7 | 10,680 | 14,460 |
| Economy | 8–14 | 9,945 | 29,033 |
| Economy | 15–30 | 5,207 | 71,746 |
| Economy | 31–49 | 4,689 | 84,322 |
| Business | 1–3 | 59,306 | 3,096 |
| Business | 4–7 | 54,608 | 7,452 |
| Business | 8–14 | 53,209 | 13,772 |
| Business | 15–30 | 53,152 | 31,828 |
| Business | 31–49 | 52,715 | 37,339 |

### Airline

| Cabin | Airline label in dataset | Median price (₹) | Rows |
|---|---|---:|---:|
| Economy | AirAsia | 3,276 | 16,098 |
| Economy | Air_India | 6,082 | 47,994 |
| Economy | GO_FIRST | 5,336 | 23,173 |
| Economy | Indigo | 4,453 | 43,120 |
| Economy | SpiceJet | 5,654 | 9,011 |
| Economy | Vistara | 6,461 | 67,270 |
| Business | Air_India | 49,613 | 32,898 |
| Business | Vistara | 56,588 | 60,589 |

### Route and class stop ratio, and duration correlation

Ratio is one-stop median divided by non-stop median. Only report a ratio where both cells have at least 50 rows; duration statistic is Pearson correlation between `duration` and `price` within that route/class.

| Route | Economy ratio | Economy duration r | Business ratio | Business duration r |
|---|---:|---:|---:|---:|
| BLR–DEL | 0.954 | 0.1483 | 1.597 | 0.3770 |
| DEL–BOM | 2.169 | 0.3098 | 1.699 | 0.2663 |
| BLR–BOM | 2.984 | 0.3833 | 2.958 | 0.3275 |
| HYD–DEL | 2.185 | 0.3002 | 1.964 | 0.4597 |
| MAA–BLR | 3.980 | 0.3247 | insufficient (non-stop n=1) | −0.0672 |
| CCU–DEL | 1.615 | 0.3163 | 2.032 | 0.3160 |

Ten of the eleven route/class pairs with adequate non-stop and one-stop samples have a higher one-stop median; BLR–DEL Economy is the exception. MAA–BLR Business non-stop has only one row, so its ratio is **insufficient**. These are unadjusted associations, not causal multipliers: route, cabin, airline, time bucket, and other features vary together. The dataset shows an overall stops association, but **not a uniform stops effect**. Duration has positive, usually modest within-route/class correlations except MAA–BLR Business; that is also not a causal duration price curve.

## Part 4 — Time fields

| Column | Distinct bucket | Rows |
|---|---|---:|
| Departure | Afternoon | 47,794 |
| Departure | Early_Morning | 66,790 |
| Departure | Evening | 65,102 |
| Departure | Late_Night | 1,306 |
| Departure | Morning | 71,146 |
| Departure | Night | 48,015 |
| Arrival | Afternoon | 38,139 |
| Arrival | Early_Morning | 15,417 |
| Arrival | Evening | 78,323 |
| Arrival | Late_Night | 14,001 |
| Arrival | Morning | 62,735 |
| Arrival | Night | 91,538 |

The dataset columns and observed live backend response contain time-of-day buckets, not exact `HH:MM` clock times. `duration_hrs` is a numeric duration, not a scheduled clock time. Exact scheduled departure/arrival times are not present in the evidence.

## Part 5 — Booking and My Trips gap

### Current booking table

From `backend/models.py`, the `bookings` columns are: `id`, `pnr`, `user_id`, `airline`, `flight_code`, `source_city`, `destination_city`, `departure_time`, `arrival_time`, `travel_class`, `stops_num`, `duration_hrs`, `days_left`, `passenger_name`, `passenger_email`, `predicted_fare_inr`, `disruption_risk_score`, `status`, `created_at`. There are no departure/return dates, return-leg list, per-person passenger rows, or fare breakdown fields.

### Real test booking screenshot and contents

Screenshot: [`docs/step5a-my-trips.png`](step5a-my-trips.png). It was taken in Playwright against the **local** FastAPI/UI with the real local test booking and no route fulfillment mock. It is not a live-backend booking.

My Trips shows BLR → DEL; airline `SmartFare RoundTrip`; generic flight code `SF-101`; Economy; “Date not recorded”; Morning → Evening buckets; joined passenger names; per-adult ₹6,070; “FARE ESTIMATE” ₹6,070; PNR `2LEGNA`; and booking status. The saved row is one route/one leg despite its round-trip label. Refreshing the page displayed the persisted local booking.

Missing for a complete itinerary ticket: actual outbound and return dates, each leg's flight number/airline/route, exact scheduled times, stops/duration, distinct passenger names, trip type/return leg, a clearly distinguished fare estimate vs paid/confirmed amount, and any payment/issuance details.

Minimal future design (proposal only; not implemented): add `trip_type`, `departure_date`, nullable `return_date`, `legs_json`, `traveller_names_json`, and `fare_snapshot_json` to the booking model; accept those same structured dates/legs/travellers/fare snapshot fields on create; extend booking/list responses and render all legs/passengers in the PDF and My Trips. Because `create_all()` will not alter existing tables, include a real migration. Likely files: `backend/models.py`, `backend/main.py`, a migration file, `backend/pdf_service.py`, `frontend/src/App.jsx`, `frontend/src/components/booking/BookingModal.jsx`, `frontend/src/components/booking/TicketCard.jsx`, and `frontend/src/components/ui/MyTripsPage.jsx`.

## Part 6 — Truth table of model/prediction claims

“True” here distinguishes a real XGBoost result from a formula-based estimate. A mathematical formula is a model in the broad sense, but it is not the trained ML fare predictor.

| Location | Exact visible/documented claim | Truth today |
|---|---|---|
| App search filters (`App.jsx`) | “Powered by SmartFare AI” | Misleading: these controls are frontend filters; they do not call an AI/LLM or the XGBoost pricing model. |
| App search filters / results (`App.jsx`) | “Fare prediction” / “Buy now or wait?” | Misleading as a recommendation: card prices use the deterministic formula, not the raw XGBoost output; no buy/wait decision is actually produced. |
| Home highlight (`homeData.js`) | “See predicted price curves from 60 days down to 1 day before departure.” | Partly true: forecast trajectory is generated, but the live trajectory checkpoints cap at 45 days, not 60. |
| Home highlight (`homeData.js`) | “XGBOOST R2 ~0.945” | The statistic is true (live `/api/meta` gives 0.9449 GroupKFold), but it is historical validation, not live-card accuracy; current class-specific model/formula correlations are weak. |
| Home highlight (`homeData.js`) | “compare predicted INR fares side by side.” | Misleading for displayed card values: their amounts are formula fares; the ML outputs do not become the card amounts. |
| Popular routes (`HomeSections.jsx`) | “Explore modelled round-trip fares…”; fare badge “Model estimate” | The amounts are estimates from fare engine plus route availability; they are not XGBoost forecast values. Return schedules are estimates, not confirmed flights. |
| Smart picks (`HomeSections.jsx`) | “Smart picks from the fare model”; “Compare dates and cabins using SmartFare’s route estimates.”; “Model estimate”; “Fares are estimates from the SmartFare model…” | Calculated deterministic estimates. Not evidence of ML forecast values. |
| App price panel (`App.jsx`) | “SmartFare Price Intelligence”; “XGBoost R² 0.945”; “INR Fare Forecast” | R² statistic is true as historical grouped validation; displayed amount is not the raw model output. Thus the combination overstates the relationship between this badge and the shown fare. |
| App round-trip panel (`App.jsx`) | “Return options are modelled estimates.” | True only as estimates; not actual confirmed return schedules and not necessarily XGBoost predictions. |
| Fare insight strip (`FareInsightStrip.jsx`) | “Estimated by the fare model; not live airline prices” | Correctly disclaims live prices; “fare model” means the deterministic formula for the displayed history summary, not XGBoost. |
| Footer (`HomeFooter.jsx`) | “Fare model trained on a 2022 domestic flight dataset” | True: the backend model artifact/metadata describes the 2022 dataset. |
| Footer (`HomeFooter.jsx`) | “Fare and trend values are SmartFare model estimates, not live airline prices.” | Too broad if read as ML. Many shown values (cards, alerts, history, home) are formula estimates, not XGBoost outputs. |
| FAQ, Q1 (`FAQSection.jsx`) | “SmartFare uses a deterministic fare engine for route distance, travel date, airline, cabin, fare type, and passenger mix, then adds modelled taxes and fees. These are comparison estimates, not live airline quotes or guaranteed checkout prices.” | Accurate for the fare-engine UI amounts. |
| FAQ, Q2 (`FAQSection.jsx`) | “No. Fare History is generated from fare-engine estimates for nearby departure dates. It is not a record of past tickets or live prices.” | Accurate. |
| FAQ, Q3 (`FAQSection.jsx`) | “Alerts compare your target with SmartFare's current matching estimate and show an in-app notice when it reaches the target. Alert settings are stored in this browser; no email or push notification is sent.” | Accurate for browser alerts and formula estimate. |
| FAQ, Q4 (`FAQSection.jsx`) | “The 15-minute lock is a client-side simulation. It stores a fare snapshot and expiry in this browser, but does not reserve a seat or bind an airline fare. It releases on expiry or when fare-defining search inputs change.” | Accurate; not an ML-price claim. |
| FAQ, Q5 (`FAQSection.jsx`) | “Choose airports and dates, then set passengers, cabin, airline, stops, and departure-time preferences. Round-trip return options are modelled estimates, not confirmed schedules. GO FIRST and Vistara entries are legacy labels from the 2022 dataset; those airlines no longer operate under those names.” | Accurate caveat about returns and legacy labels; “modelled” should not be read as actual return inventory or XGBoost fare. |
| FAQ, Q6–Q7 (`FAQSection.jsx`) | Booking receipt / PNR answer; disruption and DGCA answer | No ML fare claim. |
| Fare History page (`FareHistoryModal.jsx`, `App.jsx`) | “Deterministic fare-engine estimates…”; “illustrative estimates, not recorded past ticket prices.” | Accurate. |
| README | “Review deterministic fare estimates around the selected departure date…” | Accurate. |
| `frontend/index.html` | “Domestic Flight Fare Forecasting”; “Forecast domestic flight fares in India…” | A forecast feature exists, but page copy does not distinguish forecast trajectory from formula-based card and history estimates. Over-broad without that distinction. |
| `frontend/public/llms.txt` | “Domestic Flight Fare Forecasting, Price Trajectory Insights…” | Same caveat: forecasting exists, but much of the price UI is formula output. |
| Backend OpenAPI metadata (`backend/main.py`) | “Flight Fare Prediction…” | Prediction endpoint/model exists; does not establish that the main UI card prices are those predictions. |
| Booking PDF (`backend/pdf_service.py`) | “Fare prediction is generated by an ML model trained on a 2022 flight dataset.” | True of that prediction value, but it is an estimate, not proof of purchase/paid fare and may represent only one leg of a round trip. |
| Booking PDF (`backend/pdf_service.py`) | “Predicted Fare (ML)” | The value is generated by the model; it is not the selected fare-engine card price or a confirmed amount paid. |
| My Trips ticket (`TicketCard.jsx`) | “FARE ESTIMATE” | The stored booking estimate is the backend model prediction; it can differ from the displayed fare-engine amount. The label does not explain that distinction. |
| Header chip requested in the audit | “INR · ML Fare” | Not present in the current checked-out UI source/page. The related current labels are “SmartFare Price Intelligence,” “XGBoost R² 0.945,” and “INR Fare Forecast.” |

## Part 7 — Options (not implemented)

| Option | Files likely affected | One-source-of-truth effect | What becomes true / principal risks | Effort |
|---|---|---|---|---:|
| **A. Keep `fareEngine`; add measured stop and duration effects** | `frontend/src/fare/fareEngine.js`; thread stop/duration to pricing call sites in `App.jsx` and `homeFareService.js`; focused tests and wording/docs. | Strongest path to consistency if all card, sticky, modal, home, alert, and history values continue to call the same engine. | Claims should say deterministic dataset-informed estimate, not ML fare. Dataset median stop ratios vary from 0.954 to 3.980 and duration correlations are mostly 0.15–0.46, so a single global multiplier would be misleading; route/class-specific effects risk overfitting confounded 2022 data. | 6–10 h |
| **B. Use XGBoost output as fare base; add only genuinely separate layers** | `frontend/src/App.jsx`, `frontend/src/fare/fareEngine.js`, `frontend/src/components/home/homeFareService.js`, forecast/history/alert data flow and related backend endpoint(s), tests/docs. | Can be consistent only if model base is preserved and every surface (including date-shifted history, alerts, modal and home) consumes the same prediction service. Current frontend overwrites the raw field. | ML-prediction wording becomes literally true for the base; live model/formula correlation is 0.765 overall but only 0.376 Economy and 0.215 Business, with 42.07% median absolute difference. Since the model already sees cabin/class, adding another cabin multiplier can double-count it. 2022 validation is not current ticket-price validation. | 12–20 h |
| **C. Blend formula and model** | Same plumbing as B plus blend policy/configuration, shared engine, tests, and all UI/docs consumers. | A single shared blended output is possible, but any surface retaining the old engine or raw model breaks consistency. | Can soften disagreement but creates an arbitrary blend unless fitted against independent current fares; neither correlation nor historical ratios establish the best blend weight. “ML-informed estimate” becomes accurate only if the blend is explicit and applied everywhere. | 16–24 h |

**Recommendation:** If required to select one now, choose **A**, narrowly and with route/class segmentation—not one global stop/duration factor. The historical data has a higher one-stop median in 10/11 sufficiently sampled route/class cells and positive duration correlation in most cells, so these are relevant omitted inputs in the current formula. But the BLR–DEL Economy exception (0.954), wide ratio range (1.597–3.980 in several cells), weak/negative small-cell duration case, and confounding argue against broad multipliers. The live model is not validated against live ticket quotes; the formula/model discrepancy (42.07% median; especially weak Business correlation) does not justify switching the card to XGBoost as if it were proven more truthful. Before calling either system accurate, compare both against independently collected, current airline quotes.

## Reproducibility and interpretation

- Live sample endpoint: `POST /api/flights/search`; actual response fields and nested disruption objects are included above. Matrix date inputs are calendar dates yielding the requested `days_left`.
- Model metrics are the live `/api/meta` response, not a locally inferred score.
- “Card price” matrix values are calculated with the checked-out frontend fare engine for each live record and its request inputs. They are per-adult estimates; they are not raw API fare predictions or ticket offers.
- CSV summaries use the entire 2022 `Clean_Dataset.csv`; correlations and median ratios are descriptive and not causal.
- The only file intended for the requested commit is this report. The separately requested screenshot is evidence, not part of that commit.
