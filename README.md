<div align="center">

# EcoConnect

### Circular Materials. Smarter Logistics. Measurable Impact.

**A real-time circular raw-material exchange and perishability-aware dispatch platform**

<br/>

[![Python](https://img.shields.io/badge/Python-3.11-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![SQLite](https://img.shields.io/badge/SQLite-SQLAlchemy_2.0-003B57?style=for-the-badge&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Tests](https://img.shields.io/badge/Tests-7%2F7_Passing-2E8B57?style=for-the-badge&logo=pytest&logoColor=white)](#testing-and-validation)

<br/>

**Built for SolveSphere: AI & DS Ideathon 2026**  
Environment Theme · KLH University, Bowrampet Campus · **Team Asgardians**

</div>

---

## The idea

Valuable materials are often treated as waste simply because the businesses that produce them cannot easily connect with the businesses that need them.

EcoConnect turns that missed connection into a local, coordinated exchange. It connects surplus-generating businesses—such as cafés, canteens, woodshops and warehouses—with composters, farms, recyclers and other material users. The platform combines live listings, time-sensitive pricing, proximity-aware matching, pooled collection routes and verified handovers in one workflow.

> **The goal:** keep useful materials in circulation, reduce avoidable disposal, and make local recovery easier to coordinate.

## What makes EcoConnect different

| Capability | What it does | Why it matters |
|---|---|---|
| **Perishability-aware pricing** | Automatically adjusts paid food-scrap listing prices as expiry approaches: full price above 12 hours, 25% off at 6–12 hours, 50% off at 2–6 hours, and free rescue at 2 hours or less. | Gives receivers an incentive to collect time-sensitive materials before they spoil. |
| **Multi-vendor Milk-Run pooling** | Uses Haversine distance and nearest-neighbour routing to group 2–4 vendors within a 3.5 km radius into a consolidated collection route. | Reduces fragmented pickups and unnecessary travel. |
| **Low-friction supplier posting** | Includes Repeat Yesterday templates, browser-based voice-to-post and English/Telugu language switching. | Makes routine surplus posting practical for busy suppliers. |
| **Escrow-style settlement and OTP handover** | Holds paid-request funds in the simulated EcoWallet escrow flow, validates a four-digit pickup OTP, and records the 95% supplier / 5% platform split after verified completion. | Adds a clear handover and settlement trail to the demo workflow. |
| **Explainable matching** | Calculates a 0–100 Match Score using proximity (45%), urgency (35%) and material fit (20%). | Helps receivers understand why a listing is relevant. |
| **Impact and operations visibility** | Provides live diversion analytics, a transaction ledger and ESG CSV export. | Gives administrators a consolidated view of platform activity. |

## Platform experience

EcoConnect provides four role-oriented workspaces, each designed around a distinct part of the recovery workflow.

### 1. Supplier portal
For cafés, canteens, woodshops and warehouses.

- Publish surplus batches with a streamlined posting flow.
- Reuse previous listings through **Repeat Yesterday**.
- Create listings using browser voice input.
- Switch between English and Telugu.
- Review, accept or reject incoming pickup requests.
- Issue pickup OTPs and track EcoWallet payouts.

### 2. Receiver portal
For composters, farms, briquette makers and recyclers.

- Browse available materials on an OpenStreetMap-powered marketplace.
- Review proximity, urgency and material-fit matching scores.
- Preview pooled Milk-Run pickup routes.
- Submit pickup requests through the escrow-style checkout flow.
- Complete handovers using a four-digit OTP.
- Submit 1–5 star quality ratings and generate printable ESG receipts.

### 3. EV delivery agent portal
For local EV dispatch operations.

- View the active pickup queue.
- Progress deliveries through **Accepted → In Transit → OTP Verified & Completed**.
- Validate the pickup OTP at handover.

### 4. Admin operations portal
For operations, finance and compliance workflows.

- Monitor diversion and impact analytics.
- Review escrow activity and the transaction ledger.
- Moderate users and listings with role-aware views.
- Manage platform settings.
- Export ESG activity data as CSV.

## How the workflow fits together

```text
 SUPPLIER                  ECOCONNECT                    RECEIVER
    │                           │                            │
    │  Publish surplus listing  │                            │
    ├──────────────────────────►│                            │
    │                           │  Match by distance,        │
    │                           │  urgency and material fit  │
    │                           ├───────────────────────────►│
    │                           │                            │
    │                           │       Pickup request       │
    │◄──────────────────────────┤◄───────────────────────────┤
    │                           │                            │
    │       Accept request      │       Escrow-style hold    │
    ├──────────────────────────►│                            │
    │                           │                            │
    │       Pickup OTP          │       Collection / transit │
    ├──────────────────────────►│◄───────────────────────────┤
    │                           │                            │
    │                           │       OTP verification     │
    │                           ├───────────────────────────►│
    │                           │                            │
    │       Settlement record   │       Completion           │
    │◄──────────────────────────┤◄───────────────────────────┤
    │                           │                            │
```

## System architecture

The application uses a React frontend, a FastAPI backend and a SQLite persistence layer. REST endpoints handle application operations, while a native WebSocket channel broadcasts live updates to connected clients.

```text
┌──────────────────────────────────────────────────────────────┐
│                    FRONTEND — REACT 18                       │
│                                                              │
│  Role-based portals  ·  Marketplace  ·  Dispatch  ·  Admin   │
│  Leaflet / OpenStreetMap  ·  Recharts  ·  Web Speech API     │
└──────────────────────────────┬───────────────────────────────┘
                               │
                      REST API + WebSocket
                         /ws/live
                               │
┌──────────────────────────────▼───────────────────────────────┐
│                    BACKEND — FASTAPI                         │
│                                                              │
│  Authentication & role guards  ·  API routes                 │
│  WebSocket event manager      ·  Async expiry watchdog       │
└──────────────────────────────┬───────────────────────────────┘
                               │
┌──────────────────────────────▼───────────────────────────────┐
│                     PYTHON SERVICES                          │
│                                                              │
│  matcher.py       Matching score and price decay             │
│  clusterer.py     Multi-vendor pickup clustering             │
│  impact_calc.py   CO₂e impact calculations and CSV export    │
└──────────────────────────────┬───────────────────────────────┘
                               │ SQLAlchemy 2.0
┌──────────────────────────────▼───────────────────────────────┐
│                    SQLITE DATABASE                           │
│                                                              │
│  Users  ·  Waste listings  ·  Material requests               │
│  Pickup OTPs  ·  Transaction logs  ·  Activity records        │
└──────────────────────────────────────────────────────────────┘
```

### Technology stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, Vite 5, Tailwind CSS 3 |
| Maps and routing display | Leaflet, OpenStreetMap |
| Analytics and charts | Recharts |
| Browser interaction | Web Speech API |
| Backend | Python 3.11, FastAPI 0.115 |
| Validation and persistence | Pydantic v2, SQLAlchemy 2.0 |
| Database | SQLite |
| Authentication | PBKDF2-SHA256 password hashing, PyJWT |
| Real-time communication | Native WebSockets |
| Testing | Pytest |

## Engineering highlights

- **Live updates:** the `/ws/live` WebSocket channel supports real-time synchronization between role workspaces.
- **Expiry monitoring:** an asynchronous 15-second watchdog checks time-sensitive listings.
- **Distance-aware grouping:** Haversine calculations support the 3.5 km multi-vendor pooling workflow.
- **Atomic cluster claiming:** the cluster-claim endpoint is designed to claim the stops in a route together.
- **Role-aware access:** JWT authentication and role guards protect the application workflows.
- **Per-tab demo sessions:** authentication tokens and preferences use `sessionStorage`, allowing multiple browser tabs to demonstrate different roles independently.
- **Auditable demo flows:** request status changes, OTP verification and escrow-style settlement are represented in the backend and transaction records.

## Repository structure

```text
2420080016_Solvesphere_Hackathon/
│
├── backend/
│   ├── requirements.txt
│   └── app/
│       ├── main.py                 # FastAPI app, startup seeding, WebSocket
│       ├── database.py             # SQLAlchemy engine and initialization
│       ├── models.py               # Database models
│       ├── schemas.py              # Pydantic request/response schemas
│       ├── auth.py                 # Password hashing, JWT and role guards
│       ├── realtime.py             # WebSocket manager and expiry watchdog
│       ├── routes/                 # Auth, listings, requests and analytics
│       └── services/               # Matching, clustering and impact logic
│
├── frontend/
│   ├── package.json
│   └── src/
│       ├── components/             # Shared UI components
│       ├── pages/                  # Supplier, receiver, agent and admin views
│       ├── hooks/                  # Realtime and preference hooks
│       ├── services/               # API client
│       └── constants/              # Localities and material metadata
│
├── data/
│   └── demo_listings.json          # Seeded Hyderabad demo listings
│
├── tests/
│   └── test_api.py                 # API, escrow, OTP and WebSocket tests
│
├── .env.example
└── .gitignore
```

## Run locally

### Prerequisites

- Python 3.11
- Node.js and npm
- Git

### 1. Clone the repository

```bash
git clone https://github.com/HarshithDevX/2420080016_Solvesphere_Hackathon.git
cd 2420080016_Solvesphere_Hackathon
```

### 2. Set up and start the backend

```bash
python -m venv .venv
```

**Windows PowerShell**

```powershell
.\.venv\Scripts\Activate.ps1
```

**macOS / Linux**

```bash
source .venv/bin/activate
```

Install dependencies and start the API:

```bash
pip install -r backend/requirements.txt
cd backend
uvicorn app.main:app --reload --port 8000
```

The backend initializes the SQLite database and seeds demo data on first startup.

### 3. Set up and start the frontend

Open a second terminal from the project root:

```bash
cd frontend
npm install
npm run dev
```

Open the local application:

```text
http://localhost:5173
```

To demonstrate real-time role synchronization, open separate browser windows or tabs and sign in using different demo personas.

## Demo access

The seeded demo accounts use the shared password `demo123`. You can also use the one-click Hackathon Demo Access option on the sign-in screen.

| Role | Demo email | Demo persona |
|---|---|---|
| Receiver | `buyer@ecoconnect.demo` | GreenGrow Urban Composters — Kukatpally |
| Supplier | `supplier@ecoconnect.demo` | Deccan Kitchen & Woodworks — Madhapur |
| EV Agent | `agent@ecoconnect.demo` | Ravi Kumar, EcoFleet EV Dispatch — Miyapur |
| Admin | `admin@ecoconnect.demo` | Meera Nair, Operations Admin — Hyderabad |

> These credentials are for the seeded demonstration environment only. Do not reuse demo credentials in a production deployment.

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/auth/login` | Authenticate a user |
| `POST` | `/api/auth/demo-login` | Sign in using a demo persona |
| `GET`, `POST` | `/api/listings` | Retrieve or publish surplus listings |
| `GET` | `/api/listings/clusters` | Retrieve pooled pickup clusters |
| `POST` | `/api/listings/clusters/claim` | Claim a multi-vendor cluster |
| `GET` | `/api/listings/quick-templates` | Retrieve previous supplier listing templates |
| `POST` | `/api/requests` | Create a pickup request |
| `PATCH` | `/api/requests/{id}/status` | Update request status and validate handover OTP |
| `POST` | `/api/requests/{id}/rate` | Submit a quality rating |
| `GET` | `/api/analytics/impact` | Retrieve impact metrics |
| `GET` | `/api/analytics/finance` | Retrieve financial ledger information |
| `GET` | `/api/analytics/export-csv` | Export analytics data |
| `WS` | `/ws/live` | Receive real-time application events |

## Testing and validation

Run the backend test suite from the project root:

```bash
pytest tests/test_api.py -v
```

The project README's recorded test status is **7/7 passing**. The suite covers the documented authentication, matching, price-decay, cluster-claim, escrow-style transaction, OTP, CSV export and WebSocket workflows.

Build the frontend production bundle:

```bash
cd frontend
npm run build
```

## Demo assumptions and transparency

EcoConnect is an ideathon prototype. The following implementation details are important when interpreting its demonstration results:

- **Seed data:** vendor names, localities and sample listings in `data/demo_listings.json` are synthetic Hyderabad demonstration records.
- **Environmental estimates:** the demo uses the following configured avoided-emissions multipliers: food scraps `1.9`, packaging `1.2` and sawdust `0.8` kg CO₂e per kg diverted. These are prototype assumptions, not independently verified project impact measurements.
- **Payments:** UPI and EcoWallet escrow flows are simulated and recorded in SQLite. They do not process real payments or connect to an external payment provider.
- **Security and deployment:** the included authentication and role controls support the prototype workflow; a production launch would require a separate security review, operational hardening and real payment integration.

## Project team

**Team Asgardians**  
SolveSphere: AI & DS Ideathon 2026 · Environment Theme  
KLH University, Bowrampet Campus

### Author

**D. Harshith**  
KLH (Deemed to be University), Bowrampet Campus  
GitHub: [@HarshithDevX](https://github.com/HarshithDevX)

---

<div align="center">

**EcoConnect — turning local surplus into shared value.**

<sub>Built to make circular material exchange more accessible, coordinated and transparent.</sub>

</div>
