# SmartFare

Full-stack flight fare search, fare trajectory tracking, PNR booking, and DGCA passenger guidance web application.

- **Live Website:** [https://smart-fare-blue.vercel.app](https://smart-fare-blue.vercel.app)
- **Backend API:** [https://smartfare-vn3w.onrender.com](https://smartfare-vn3w.onrender.com)

## Key Features
- **Flight Search & Popular Routes:** Search one-way or round-trip fares by route and date; popular route cards submit searches immediately. Refine results by price, airline, stops, times, duration, and available flight details, then sort or reset filters.
- **Fare Trajectory Analysis:** Switch fare day modes and view fare movement trends before booking.
- **Fare Summary & Price Lock:** Keep a trip-aware sticky fare summary visible on the Flights tab and lock its fare for 15 minutes; route, date, passenger, cabin, airline, or filter changes release the lock.
- **Fare Alerts & Price Watchlist:** Create, pause, and delete browser-saved INR target alerts for a selected route, airline, and trip type, with live fare threshold indicators.
- **Fare Estimates & History:** Flight cards, sticky totals, cabin cards, alerts, and history use the shared deterministic frontend fare engine, including its modelled taxes and fees. Backend XGBoost predictions are a separate route-trajectory forecast and are not substituted for displayed fares.
- **User Auth & Bookings:** Register/login, book flights with generated PNRs, view bookings under *My Bookings*, download PDF tickets, and cancel bookings.
- **DGCA Delay & Disruption Guidance:** Get passenger rights and compensation guidance based on delay duration and scenario.
- **Production-Safe API Handling:** Client-side API_BASE validation ensures reliable backend routing in production builds.

## Tech Stack
- **Frontend:** React, Vite, JavaScript
- **Backend:** FastAPI, Python
- **Deployment:** Vercel (Frontend), Render (Backend)

## Run Locally

### 1. Backend
    python -m venv .venv
    .venv\Scripts\Activate.ps1
    pip install -r requirements.txt
    uvicorn backend.main:app --reload

### 2. Frontend
    cd frontend
    npm install
    npm run dev
