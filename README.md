<div align="center">

# EcoConnect

**Real-Time Circular Raw-Material Exchange & Perishability-Aware Dispatch Platform**

[![Python](https://img.shields.io/badge/Python-3.11-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![SQLite](https://img.shields.io/badge/SQLite-SQLAlchemy_2.0-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Tests](https://img.shields.io/badge/Pytest-7%2F7_Passing-15803D?style=flat-square&logo=pytest&logoColor=white)](#testing)

Built at **SolveSphere: AI & DS Ideathon 2026** (Environment Theme) · **KLH University, Bowrampet Campus** · **Team Asgardians**

</div>

---

## Overview

Every day, commercial kitchens, cafes, carpentry workshops, and retail warehouses discard usable **food scraps, sawdust, and cardboard packaging** into landfills—while local composters, mushroom farms, briquette makers, and small businesses pay full market rates to source those exact raw materials.

**EcoConnect** bridges this gap in real time across Hyderabad with four dedicated role portals, dynamic perishability pricing, multi-vendor pickup pooling, and OTP-verified escrow settlement.

---

## Core Innovations

| Innovation | Problem Solved | How It Works |
| :--- | :--- | :--- |
| **Spoilage Auto-Drop Pricing** | Perishable food rots unsold at fixed prices. | Paid batches automatically drop in price as expiry approaches: `>12h` Full Price → `6–12h` **-25%** → `2–6h` **-50%** → `≤2h` **₹0 Auto Free Rescue**. |
| **3.5 km Milk-Run Pooling** | Driving across the city for 10 kg from one shop wastes fuel. | Python Haversine clustering groups 2–4 nearby vendors within 3.5 km into a single nearest-neighbor EV route rendered on OpenStreetMap with 1-click atomic claiming. |
| **5-Second Daily Vendor Mode** | Busy shopkeepers will not fill out 10-field B2B forms nightly. | 1-Tap **Repeat Yesterday** (from supplier history), browser **Web Speech Voice-to-Post**, and instant **English / తెలుగు (Telugu)** switching. |
| **Escrow + 4-Digit Pickup OTP** | Fear of rotten waste or unpaid no-shows. | Funds lock in simulated UPI/EcoWallet Escrow. Accepting generates a cryptographic 4-digit OTP (`HTTP 400` on mismatch); verified handover auto-splits **95% to Supplier / 5% Platform Fee**. |

---

## Four Role-Based Portals

* **Supplier Portal** *(Cafes, Canteens, Woodshops, Warehouses)* — 5-second surplus posting, Repeat Yesterday, Voice-to-Post, EN/Telugu toggle, request approval/rejection, OTP issuance, and EcoWallet payouts.
* **Receiver Portal** *(Composters, Farms, Briquette Makers, Recyclers)* — Live OpenStreetMap marketplace, 0–100 explainable Match Score (`45% Proximity + 35% Urgency + 20% Fit`), Milk-Run route preview, Escrow checkout, 4-digit Pickup OTP, 1–5★ ratings, and printable ESG receipts.
* **EV Delivery Agent Portal** *(Local EV Dispatch)* — Live pickup queue, 3-stage dispatch progression (`Accepted → In Transit → OTP Verified & Completed`), and strict OTP handover validation.
* **Admin Operations Portal** *(Ops, Finance & Compliance)* — Live Recharts diversion analytics, Escrow & Transaction Ledger, role-filtered User & Listing moderation, Settings workspace, and 1-click ESG CSV export.

> **Split-Screen Demo Support:** Authentication tokens (`PyJWT`) and preferences are stored in per-tab **`sessionStorage`** (not `localStorage`), allowing 2–4 side-by-side browser windows to run different roles simultaneously and sync in real time via native WebSockets (`/ws/live`).

---

## System Architecture

```text
┌──────────────────────────────┐        REST + WS (/ws/live)        ┌─────────────────────────────────┐
│     React 18 + Vite 5 UI     │ ◄────────────────────────────────► │        FastAPI Backend          │
│  • 4 Dedicated Role Portals  │                                    │  • PBKDF2-SHA256 + PyJWT Auth   │
│  • Leaflet (OpenStreetMap)   │                                    │  • Native WebSocket Event Bus   │
│  • Recharts ESG Analytics    │                                    │  • 15s Asyncio Expiry Watchdog  │
│  • Web Speech API + EN/TE    │                                    └────────────────┬────────────────┘
└──────────────────────────────┘                                                     │
                                                                    ┌────────────────▼────────────────┐
                                                                    │      Python Core Services       │
                                                                    │  • matcher.py (Score & Decay)   │
                                                                    │  • clusterer.py (3.5 km Routes) │
                                                                    │  • impact_calc.py (CO2e & CSV)  │
                                                                    └────────────────┬────────────────┘
                                                                                     │ SQLAlchemy 2.0
                                                                    ┌────────────────▼────────────────┐
                                                                    │      SQLite (ecoconnect.db)     │
                                                                    │  users • waste_listings         │
                                                                    │  material_requests (pickup_otp) │
                                                                    │  transaction_logs • activity    │
                                                                    └─────────────────────────────────┘
```

---

## Project Structure

```text
2420080016_Solvesphere_Hackathon/
├── backend/
│   ├── requirements.txt
│   └── app/
│       ├── main.py                # FastAPI app, lifespan seeding, /ws/live
│       ├── database.py            # SQLAlchemy 2.0 engine & auto-init
│       ├── models.py              # 5 normalized SQLite tables
│       ├── schemas.py             # Pydantic v2 request/response schemas
│       ├── auth.py                # PBKDF2 hashing, PyJWT & role guards
│       ├── realtime.py            # WebSocket manager & 15s expiry watchdog
│       ├── routes/                # auth, listings, requests, analytics
│       └── services/              # matcher.py, clusterer.py, impact_calc.py
├── frontend/
│   ├── package.json
│   └── src/
│       ├── components/            # Navbar, WasteMap, ListingCard, Modals
│       ├── pages/                 # Role portals, Marketplace, Dispatch, Admin, Settings
│       ├── hooks/                 # useRealtime.js, usePreferences.js
│       ├── services/              # api.js (sessionStorage JWT client)
│       └── constants/             # Hyderabad localities & material metadata
├── data/
│   └── demo_listings.json         # Seeded Hyderabad sample surplus batches
├── tests/
│   └── test_api.py                # 7 end-to-end API, Escrow, OTP & WS tests
├── .env.example
└── .gitignore
```

---

## Key API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/auth/login` · `/api/auth/demo-login` | Authenticate user or instant demo persona (`buyer`, `supplier`, `agent`, `admin`) |
| `GET / POST` | `/api/listings` | Fetch Haversine-scored listings (with Spoilage Auto-Drop) or publish surplus |
| `GET` | `/api/listings/clusters` | Compute 3.5 km multi-vendor Milk-Run clusters & travel savings |
| `POST` | `/api/listings/clusters/claim` | Atomically claim all stops in a Milk-Run cluster |
| `GET` | `/api/listings/quick-templates` | Fetch supplier's previous batches for 1-Tap Repeat Yesterday |
| `POST` | `/api/requests` | Create pickup request & lock funds into Escrow (if paid) |
| `PATCH` | `/api/requests/{id}/status` | Transition `accepted` (issues 4-digit OTP) → `in_transit` → `completed` (verifies OTP) / `rejected` (100% refund) |
| `POST` | `/api/requests/{id}/rate` | Submit 1–5★ quality rating & update rolling supplier trust score |
| `GET` | `/api/analytics/impact` · `/finance` · `/export-csv` | Live CO2e impact metrics, Escrow financial ledger, and CSV audit download |
| `WS` | `/ws/live` | Real-time broadcast stream for multi-window synchronization |

---

## Local Setup & Run

### 1. Backend (FastAPI)

```bash
# Clone the repository
git clone [https://github.com/HarshithDevX/2420080016_Solvesphere_Hackathon.git](https://github.com/HarshithDevX/2420080016_Solvesphere_Hackathon.git)
cd 2420080016_Solvesphere_Hackathon

# Create virtual environment and install dependencies
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r backend/requirements.txt

# Start the API server (auto-seeds SQLite on first run)
cd backend
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (React + Vite)

Open a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open **`http://localhost:5173`** (open two side-by-side windows to test live Receiver ↔ Supplier WebSocket updates).

---

## Demo Accounts

All seeded accounts share the password **`demo123`** (or use the 1-click Hackathon Demo Access button on the sign-in screen):

| Role | Email | Persona |
| :--- | :--- | :--- |
| **Receiver** | `buyer@ecoconnect.demo` | GreenGrow Urban Composters (Kukatpally) |
| **Supplier** | `supplier@ecoconnect.demo` | Deccan Kitchen & Woodworks (Madhapur) |
| **EV Agent** | `agent@ecoconnect.demo` | Ravi Kumar — EcoFleet EV Dispatch (Miyapur) |
| **Admin** | `admin@ecoconnect.demo` | Meera Nair — Operations Admin (Hyderabad) |

---

## Testing

Run the full automated backend test suite (covers 4-role auth, matching math, Spoilage Auto-Drop discounts, 3.5 km Milk-Run claims, Escrow hold/payout/refund, OTP `HTTP 400` validation, CSV export, and WebSockets):

```bash
pytest tests/test_api.py -v
```

Build the frontend production bundle:

```bash
cd frontend && npm run build
```

---

## Transparency & Demo Disclosure

* **Synthetic Data:** Hyderabad vendor names, localities, and sample listings in `data/demo_listings.json` are labeled hackathon seed records.
* **CO2e Emission Factors:** Impact estimates use documented demo multipliers (`Food Scraps: 1.9`, `Packaging: 1.2`, `Sawdust: 0.8` kg CO2e avoided per kg diverted) designed to plug directly into verified EPA/IPCC datasets in production.
* **Payments:** UPI and EcoWallet escrow transactions execute deterministically in SQLite without external payment keys.

---

## Author

**D. Harshith** — KLH (Deemed to be University), Bowrampet Campus  
GitHub: [@HarshithDevX](https://github.com/HarshithDevX)
