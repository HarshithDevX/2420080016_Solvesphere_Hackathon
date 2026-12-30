<div align="center">

# 🌱 EcoConnect

### Turning Local Surplus into Shared Value

**A circular raw-material exchange platform with intelligent matching, perishability-aware pricing, pooled collection and verified handovers.**

<br/>

[![Python](https://img.shields.io/badge/Python-3.11-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-5-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-2.0-D71F00?style=for-the-badge&logo=sqlalchemy&logoColor=white)](https://www.sqlalchemy.org/)
[![Pytest](https://img.shields.io/badge/Pytest-7%2F7_Passing-0A9EDC?style=for-the-badge&logo=pytest&logoColor=white)](https://pytest.org/)

<br/>

**SolveSphere: AI & DS Ideathon 2026**  
Environment Theme · KLH University, Bowrampet Campus · **Team Asgardians**

<br/>

[Overview](#-the-big-picture) · [Methodology](#-project-methodology) · [Architecture](#-system-architecture) · [Workflows](#-end-to-end-workflows) · [Setup](#-run-locally) · [Testing](#-testing-and-validation)

</div>

---

## The big picture

A café may have food scraps that could be composted. A woodshop may have sawdust that could become a useful input. A warehouse may have cardboard that a recycler can recover.

The problem is not always a lack of resources. It is often a lack of **visibility, coordination, timing and trust** between the business generating a surplus and the business that can use it.

**EcoConnect creates that connection.** It brings suppliers, receivers, EV delivery agents and administrators into one coordinated platform. Suppliers publish available materials; receivers discover relevant listings; the system helps prioritize nearby and time-sensitive opportunities; collections can be grouped into multi-vendor routes; and pickup completion is recorded through OTP verification.

> **Product vision:** make local material recovery easier to discover, easier to collect and more transparent to coordinate.

## At a glance

| Dimension | EcoConnect implementation |
|---|---|
| Primary domain | Circular economy and local resource recovery |
| Core users | Suppliers, receivers, EV delivery agents and administrators |
| Material examples | Food scraps, sawdust and cardboard packaging |
| Discovery | Live marketplace with explainable matching |
| Time sensitivity | Expiry-aware price adjustment |
| Collection | 3.5 km multi-vendor pooling |
| Handover | Four-digit pickup OTP |
| Live experience | REST APIs and WebSocket updates |
| Operational visibility | Impact analytics, transaction ledger and CSV export |
| Demonstration geography | Hyderabad, using synthetic seed records |

## Contents

- [Why EcoConnect](#-why-ecoconnect)
- [Project methodology](#-project-methodology)
- [Solution mind map](#-solution-mind-map)
- [End-to-end workflows](#-end-to-end-workflows)
- [Core modules and innovation](#-core-modules-and-innovation)
- [Matching and decision logic](#-matching-and-decision-logic)
- [System architecture](#-system-architecture)
- [Data and entity view](#-data-and-entity-view)
- [API reference](#-api-reference)
- [Technology stack](#-technology-stack)
- [Repository structure](#-repository-structure)
- [Run locally](#-run-locally)
- [Demo accounts](#-demo-accounts)
- [Testing and validation](#-testing-and-validation)
- [Impact methodology and assumptions](#-impact-methodology-and-assumptions)
- [Limitations and future roadmap](#-limitations-and-future-roadmap)
- [Team](#-team)

---

## ♻️ Why EcoConnect

### The problem

Traditional surplus handling can be fragmented:

- Suppliers may not know which nearby organizations can use their surplus.
- Receivers may struggle to discover suitable materials at the right time.
- Small, separate pickups can create avoidable travel.
- Perishable materials lose value as time passes.
- Participants need a clear process for requests, collection and handover.
- Administrators need visibility into transactions and diversion activity.

### The proposed solution

EcoConnect combines these activities in one platform:

| Challenge | Platform response |
|---|---|
| Surplus is difficult to discover | Live, location-aware marketplace |
| Listings become less useful over time | Perishability-aware price decay |
| Single-vendor pickups can be inefficient | Multi-vendor Milk-Run clustering |
| Posting takes too much effort | Quick templates and voice-to-post |
| Users need confidence in handover | Pickup OTP validation |
| Operations are difficult to monitor | Admin analytics and transaction ledger |

### Who uses the platform?

```mermaid
flowchart TB
    E([EcoConnect Platform])

    S[Supplier<br/>Publishes surplus]
    R[Receiver<br/>Finds useful materials]
    A[EV Delivery Agent<br/>Coordinates collection]
    O[Administrator<br/>Monitors operations]

    S -->|Listings and availability| E
    E -->|Matched opportunities| R
    R -->|Pickup request| E
    E -->|Dispatch task| A
    A -->|Pickup and OTP status| E
    E -->|Analytics and records| O
    O -->|Moderation and oversight| E
```

---

## 🧭 Project methodology

EcoConnect follows a workflow-oriented engineering approach: identify the coordination problem, define user roles, design the platform modules, implement the service logic, connect the interfaces and validate the core workflows.

### Methodology stages

```mermaid
flowchart TD
    P([Problem identification])
    U[Identify stakeholders<br/>Suppliers, receivers, agents, admins]
    R[Define requirements<br/>Discovery, pricing, routing, handover]
    D[Design the solution<br/>Role portals, APIs, data model]
    B[Build backend services<br/>Auth, listings, matching, requests]
    F[Build frontend experience<br/>Role-based React interfaces]
    I[Integrate platform<br/>REST, WebSockets, database]
    T[Test key workflows<br/>API, OTP, escrow, routing, realtime]
    V[Validate demo behaviour<br/>Review results and assumptions]
    X([Working prototype])

    P --> U --> R --> D --> B --> F --> I --> T --> V --> X
    V -. Feedback and refinement .-> R
```

### 1. Problem and stakeholder analysis

The project starts by identifying the participants and the material exchange between them.

- **Suppliers** need a quick way to publish available surplus.
- **Receivers** need to find suitable materials nearby.
- **Delivery agents** need a clear collection and handover sequence.
- **Administrators** need operational and financial visibility.

### 2. Requirement decomposition

The requirements are organized into platform capabilities:

1. Identity and role-aware access.
2. Surplus listing creation and discovery.
3. Proximity, urgency and material-fit matching.
4. Expiry-aware pricing.
5. Multi-vendor pickup grouping.
6. Pickup requests and escrow-style transaction records.
7. Dispatch status and OTP handover.
8. Ratings, impact analytics and administrative exports.
9. Live event updates across open sessions.

### 3. Modular implementation

The backend separates API routes from reusable Python services. The frontend separates shared components, role pages, hooks and API communication. SQLAlchemy manages persistence through SQLite.

### 4. Integration

The React application communicates with FastAPI using REST endpoints. The WebSocket endpoint `/ws/live` broadcasts updates to connected clients. The backend services perform matching, clustering and impact calculations.

### 5. Validation

The backend test suite covers the core documented API and workflow behaviour, including authentication, matching, price decay, cluster claims, escrow-style transactions, OTP validation, CSV export and WebSockets.

---

## 🧠 Solution mind map

This mind map summarizes the major functional areas and how they contribute to the platform.

```mermaid
mindmap
  root((EcoConnect))
    Users and roles
      Supplier
      Receiver
      EV agent
      Administrator
    Material exchange
      Food scraps
      Sawdust
      Cardboard packaging
      Listings
      Requests
    Intelligence
      Proximity score
      Urgency score
      Material fit
      Price decay
    Collection
      Haversine distance
      3.5 km pooling
      Nearest-neighbour route
      Cluster claim
    Trust and settlement
      Escrow-style hold
      Pickup OTP
      Completion
      Refund path
      Rating
    Live operations
      WebSocket events
      Dispatch queue
      Admin analytics
      Transaction ledger
      ESG CSV export
```

---

## 🔄 End-to-end workflows

### Workflow 1 — Surplus listing to completed exchange

This is the main business journey through EcoConnect.

```mermaid
flowchart TD
    START([Start])
    LOGIN[User signs in]
    ROLE{Identify user role}
    SUP[Supplier creates a listing]
    VALID{Listing details valid?}
    SAVE[Save listing]
    DISC[Publish to marketplace]
    MATCH[Calculate match score]
    VIEW[Receiver reviews listing]
    REQ[Receiver submits pickup request]
    ACCEPT{Supplier accepts?}
    REJECT[Reject request / refund applicable paid amount]
    HOLD[Create escrow-style hold for paid request]
    OTP[Generate pickup OTP]
    DISPATCH[Agent progresses pickup]
    VERIFY{OTP valid?}
    RETRY[Reject invalid OTP]
    COMPLETE[Mark handover completed]
    SETTLE[Record 95% supplier / 5% platform split]
    RATE[Receiver submits rating]
    END([Exchange recorded])

    START --> LOGIN --> ROLE
    ROLE -->|Supplier| SUP --> VALID
    VALID -->|No| SUP
    VALID -->|Yes| SAVE --> DISC --> MATCH
    MATCH --> VIEW --> REQ --> ACCEPT
    ACCEPT -->|No| REJECT --> END
    ACCEPT -->|Yes| HOLD --> OTP --> DISPATCH --> VERIFY
    VERIFY -->|No| RETRY --> VERIFY
    VERIFY -->|Yes| COMPLETE --> SETTLE --> RATE --> END
```

**Workflow explanation**

1. A supplier signs in and creates a material listing.
2. The listing becomes discoverable in the marketplace.
3. EcoConnect evaluates proximity, urgency and material fit.
4. A receiver reviews the opportunity and submits a request.
5. The supplier accepts or rejects the request.
6. For paid requests, the demo flow records an escrow-style hold.
7. Acceptance generates a four-digit pickup OTP.
8. The delivery workflow progresses through dispatch states.
9. The OTP is validated at handover.
10. Successful completion records the settlement split and allows a receiver rating.

### Workflow 2 — Perishability-aware price adjustment

As the expiry time approaches, the demo pricing policy reduces the price of paid food-scrap listings.

```mermaid
flowchart TD
    A([Read listing expiry])
    B[Calculate remaining time]
    C{Remaining time?}
    D[Above 12 hours<br/>Full price]
    E[6 to 12 hours<br/>25% discount]
    F[2 to 6 hours<br/>50% discount]
    G[2 hours or less<br/>Free rescue: ₹0]
    H[Update effective listing price]
    I([Display updated opportunity])

    A --> B --> C
    C -->|More than 12h| D
    C -->|6–12h| E
    C -->|2–6h| F
    C -->|2h or less| G
    D --> H
    E --> H
    F --> H
    G --> H
    H --> I
```

| Time remaining | Demo pricing rule |
|---|---:|
| More than 12 hours | Full price |
| 6–12 hours | 25% discount |
| 2–6 hours | 50% discount |
| 2 hours or less | ₹0 free rescue |

### Workflow 3 — Multi-vendor Milk-Run pooling

Instead of treating every nearby supplier as an isolated pickup, EcoConnect can group eligible vendors into a consolidated route.

```mermaid
flowchart TD
    A([Receiver requests route options])
    B[Retrieve eligible nearby listings]
    C[Calculate vendor-to-vendor distance<br/>using Haversine formula]
    D[Find vendors within 3.5 km radius]
    E[Form candidate groups<br/>of 2–4 vendors]
    F[Order stops using nearest-neighbour logic]
    G[Present pooled route preview]
    H{Receiver claims cluster?}
    I[Keep route available]
    J[Atomically claim cluster stops]
    K([Return claimed route])

    A --> B --> C --> D --> E --> F --> G --> H
    H -->|No| I
    H -->|Yes| J --> K
```

**Route-planning concept**

- Haversine distance estimates geographic distance between coordinates.
- The 3.5 km threshold is used to identify nearby vendor candidates.
- Candidate groups contain 2–4 vendors.
- A nearest-neighbour approach orders the pickup stops.
- The cluster-claim endpoint is used to claim the grouped stops together.

### Workflow 4 — Request, dispatch and OTP lifecycle

```mermaid
stateDiagram-v2
    [*] --> Requested
    Requested --> Accepted: Supplier accepts
    Requested --> Rejected: Supplier rejects
    Accepted --> InTransit: Agent starts dispatch
    InTransit --> Completed: Valid pickup OTP
    InTransit --> InTransit: Invalid OTP
    Rejected --> Refunded: Refund path for paid request
    Completed --> [*]
    Refunded --> [*]
```

The documented dispatch progression is:

**Accepted → In Transit → OTP Verified & Completed**

An invalid OTP is rejected by the API rather than being accepted as a successful handover.

---

## ✨ Core modules and innovation

### 1. Intelligent material matching

The receiver marketplace uses an explainable score:

| Matching factor | Weight | Purpose |
|---|---:|---|
| Proximity | 45% | Prioritize nearby opportunities |
| Urgency | 35% | Prioritize time-sensitive listings |
| Material fit | 20% | Reflect suitability for the receiver |
| **Total** | **100%** | **Final score out of 100** |

```mermaid
flowchart LR
    L[Available listing]
    P[Proximity<br/>45%]
    U[Urgency<br/>35%]
    F[Material fit<br/>20%]
    S[Weighted score]
    R[Ranked marketplace result]

    L --> P
    L --> U
    L --> F
    P --> S
    U --> S
    F --> S
    S --> R
```

The score makes the marketplace ranking more explainable than a simple unfiltered listing feed.

### 2. Supplier quick-post experience

Supplier posting includes:

- Repeat Yesterday templates based on previous supplier listings.
- Browser Web Speech API voice-to-post support.
- English and Telugu language switching.
- A streamlined listing workflow designed for frequent use.

### 3. Escrow-style transaction and pickup verification

The prototype models a transaction lifecycle:

- Paid-request funds are placed in the simulated EcoWallet escrow flow.
- Supplier acceptance triggers pickup OTP generation.
- The delivery handover requires OTP validation.
- A successful paid completion records the 95% supplier / 5% platform split.
- The rejection path records a full refund for paid requests.

### 4. Live platform synchronization

The WebSocket endpoint `/ws/live` broadcasts application events to connected sessions. Per-tab `sessionStorage` is used for authentication tokens and preferences, supporting split-screen demonstrations with different roles in separate tabs.

### 5. Administrative and impact workspace

The administrator portal brings together:

- Diversion analytics and charts.
- Escrow and transaction ledger views.
- User and listing moderation.
- Platform settings.
- ESG CSV export.

---

## 🧮 Matching and decision logic

### Weighted match score

The documented matching model uses three weighted factors:

\[
\text{Match Score} =
0.45P + 0.35U + 0.20F
\]

Where:

- \(P\) = proximity component
- \(U\) = urgency component
- \(F\) = material-fit component

Each component contributes to a final score on a 0–100 scale.

### Haversine distance

For two geographic coordinates, the Haversine formula estimates the great-circle distance:

\[
a = \sin^2\left(\frac{\Delta \phi}{2}\right)
+ \cos(\phi_1)\cos(\phi_2)
\sin^2\left(\frac{\Delta \lambda}{2}\right)
\]

\[
d = 2R \arctan2(\sqrt{a}, \sqrt{1-a})
\]

Where:

- \(\phi_1,\phi_2\) are latitudes in radians.
- \(\Delta\phi\) is the latitude difference.
- \(\Delta\lambda\) is the longitude difference.
- \(R\) is the Earth's mean radius.
- \(d\) is the estimated distance.

EcoConnect uses geographic distance to support its 3.5 km candidate grouping.

### Price decay

The prototype applies a time-bucket pricing policy to paid food-scrap listings. It is intended to make time-sensitive surplus more attractive as the expiry window approaches.

---

## 🏗️ System architecture

### High-level architecture

```mermaid
flowchart TB
    subgraph CLIENT["CLIENT LAYER"]
        UI[React 18 + Vite]
        PORTALS[Supplier · Receiver<br/>EV Agent · Admin]
        MAP[Leaflet / OpenStreetMap]
        CHARTS[Recharts]
        SPEECH[Web Speech API]
        UI --> PORTALS
        UI --> MAP
        UI --> CHARTS
        UI --> SPEECH
    end

    subgraph API["APPLICATION LAYER"]
        FAST[FastAPI application]
        AUTH[Authentication<br/>PBKDF2-SHA256 + PyJWT]
        ROUTES[REST route modules]
        WS[WebSocket manager<br/>/ws/live]
        WATCH[15-second async expiry watchdog]
        FAST --> AUTH
        FAST --> ROUTES
        FAST --> WS
        FAST --> WATCH
    end

    subgraph SERVICES["BUSINESS LOGIC LAYER"]
        MATCH[matcher.py<br/>Score and price decay]
        CLUSTER[clusterer.py<br/>Distance and route grouping]
        IMPACT[impact_calc.py<br/>CO₂e and CSV]
    end

    subgraph DATA["PERSISTENCE LAYER"]
        ORM[SQLAlchemy 2.0]
        DB[(SQLite<br/>ecoconnect.db)]
        ORM --> DB
    end

    PORTALS <-->|HTTP / REST| FAST
    PORTALS <-->|Live events| WS
    ROUTES --> MATCH
    ROUTES --> CLUSTER
    ROUTES --> IMPACT
    ROUTES --> ORM
    WATCH --> ORM
    MATCH --> ORM
    CLUSTER --> ORM
    IMPACT --> ORM
```

### Architectural responsibilities

| Layer | Responsibility |
|---|---|
| Client | Role-specific user experience, maps, charts and browser interaction |
| API | Request handling, authentication, validation and real-time event access |
| Business logic | Matching, price decay, route grouping and impact calculations |
| Persistence | Store users, listings, requests, OTPs and transaction activity |

### Communication model

```mermaid
sequenceDiagram
    participant User as React Client
    participant API as FastAPI
    participant Logic as Python Services
    participant DB as SQLite
    participant Live as WebSocket Manager

    User->>API: Submit listing / request
    API->>API: Authenticate and validate
    API->>Logic: Execute business operation
    Logic->>DB: Read or update records
    DB-->>Logic: Persisted result
    Logic-->>API: Operation result
    API->>Live: Publish application event
    Live-->>User: Broadcast live update
    API-->>User: REST response
```

---

## 🗃️ Data and entity view

The project uses SQLAlchemy 2.0 with SQLite. The documented database model includes five normalized tables.

The following is a **conceptual relationship view** of the main records, not a substitute for the exact SQLAlchemy model definitions.

```mermaid
erDiagram
    USERS ||--o{ WASTE_LISTINGS : publishes
    USERS ||--o{ MATERIAL_REQUESTS : creates
    WASTE_LISTINGS ||--o{ MATERIAL_REQUESTS : receives
    MATERIAL_REQUESTS ||--o{ TRANSACTION_LOGS : records
    USERS ||--o{ ACTIVITY : generates

    USERS {
        int id
        string email
        string role
    }

    WASTE_LISTINGS {
        int id
        int supplier_id
        string material_type
        float quantity
        float price
        datetime expiry
    }

    MATERIAL_REQUESTS {
        int id
        int listing_id
        int receiver_id
        string status
        string pickup_otp
    }

    TRANSACTION_LOGS {
        int id
        int request_id
        string transaction_type
        float amount
    }

    ACTIVITY {
        int id
        int user_id
        string activity_type
        datetime created_at
    }
```

---

## 🔌 API reference

The following endpoints form the documented backend interface.

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/auth/login` | Authenticate a user |
| `POST` | `/api/auth/demo-login` | Authenticate a demo persona |
| `GET` / `POST` | `/api/listings` | Retrieve or publish surplus listings |
| `GET` | `/api/listings/clusters` | Retrieve multi-vendor pickup clusters |
| `POST` | `/api/listings/clusters/claim` | Claim a pickup cluster |
| `GET` | `/api/listings/quick-templates` | Retrieve supplier quick-post templates |
| `POST` | `/api/requests` | Create a pickup request |
| `PATCH` | `/api/requests/{id}/status` | Update request status and process OTP validation |
| `POST` | `/api/requests/{id}/rate` | Submit a quality rating |
| `GET` | `/api/analytics/impact` | Retrieve impact metrics |
| `GET` | `/api/analytics/finance` | Retrieve financial ledger information |
| `GET` | `/api/analytics/export-csv` | Export analytics data |
| `WS` | `/ws/live` | Real-time event stream |

Interactive API documentation is available through FastAPI's standard documentation interface when the backend is running:

```text
http://localhost:8000/docs
```

---

## 🧰 Technology stack

| Area | Technology | Role |
|---|---|---|
| Frontend framework | React 18 | Component-based user interface |
| Frontend tooling | Vite 5 | Development server and build tooling |
| Styling | Tailwind CSS 3 | UI styling |
| Mapping | Leaflet + OpenStreetMap | Marketplace map and route visualization |
| Charts | Recharts | Analytics visualization |
| Voice input | Web Speech API | Browser voice-to-post |
| Backend | Python 3.11 + FastAPI 0.115 | API and application services |
| Data validation | Pydantic v2 | Request and response schemas |
| ORM | SQLAlchemy 2.0 | Database access |
| Database | SQLite | Prototype persistence |
| Authentication | PBKDF2-SHA256 + PyJWT | Password hashing and token-based authentication |
| Real-time | Native WebSockets | Live event updates |
| Testing | Pytest | Backend test suite |

---

## 📁 Repository structure

```text
2420080016_Solvesphere_Hackathon/
│
├── backend/
│   ├── requirements.txt
│   └── app/
│       ├── main.py
│       ├── database.py
│       ├── models.py
│       ├── schemas.py
│       ├── auth.py
│       ├── realtime.py
│       ├── routes/
│       │   ├── auth and listing routes
│       │   ├── request routes
│       │   └── analytics routes
│       └── services/
│           ├── matcher.py
│           ├── clusterer.py
│           └── impact_calc.py
│
├── frontend/
│   ├── package.json
│   └── src/
│       ├── components/
│       ├── pages/
│       ├── hooks/
│       ├── services/
│       └── constants/
│
├── data/
│   └── demo_listings.json
│
├── tests/
│   └── test_api.py
│
├── .env.example
└── .gitignore
```

---

## 🚀 Run locally

### Prerequisites

Install the following before starting:

- Python 3.11
- Node.js and npm
- Git

### 1. Clone the repository

```bash
git clone https://github.com/HarshithDevX/2420080016_Solvesphere_Hackathon.git
cd 2420080016_Solvesphere_Hackathon
```

### 2. Create and activate a Python environment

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

### 3. Install backend dependencies

```bash
pip install -r backend/requirements.txt
```

### 4. Start the backend

```bash
cd backend
uvicorn app.main:app --reload --port 8000
```

The backend initializes the SQLite database and seeds demo data on first startup.

### 5. Start the frontend

Open a second terminal from the repository root:

```bash
cd frontend
npm install
npm run dev
```

Open the application:

```text
http://localhost:5173
```

### 6. Try the real-time multi-role demonstration

1. Open the application in multiple browser tabs or windows.
2. Sign in using different demo roles.
3. Publish or discover a listing.
4. Submit and process a pickup request.
5. Observe the dispatch and OTP workflow.
6. Review the administrative workspace.

Per-tab `sessionStorage` is used for authentication tokens and preferences so separate tabs can demonstrate different roles.

---

## 🔐 Demo accounts

All seeded demo personas share the password:

```text
demo123
```

| Role | Email | Demo persona |
|---|---|---|
| Receiver | `buyer@ecoconnect.demo` | GreenGrow Urban Composters — Kukatpally |
| Supplier | `supplier@ecoconnect.demo` | Deccan Kitchen & Woodworks — Madhapur |
| EV Agent | `agent@ecoconnect.demo` | Ravi Kumar, EcoFleet EV Dispatch — Miyapur |
| Admin | `admin@ecoconnect.demo` | Meera Nair, Operations Admin — Hyderabad |

You can also use the one-click Hackathon Demo Access option on the sign-in screen.

> **Security note:** These are demonstration credentials. Never use them for a production deployment.

---

## 🧪 Testing and validation

Run the backend test suite from the repository root:

```bash
pytest tests/test_api.py -v
```

**Recorded project test status: 7/7 passing.**

The documented suite covers:

- Four-role authentication.
- Matching calculations.
- Perishability-aware price discounts.
- Multi-vendor cluster claims.
- Escrow-style hold, payout and refund flows.
- Pickup OTP validation, including invalid OTP rejection.
- CSV export.
- WebSocket behaviour.

Build the frontend production bundle:

```bash
cd frontend
npm run build
```

The README records the existing test status; rerun the commands after code changes to verify the current checkout.

---

## 🌍 Impact methodology and assumptions

EcoConnect includes an impact calculation service to estimate the environmental impact associated with diverted materials.

### Configured demo multipliers

| Material category | Demo multiplier |
|---|---:|
| Food scraps | 1.9 kg CO₂e per kg diverted |
| Packaging | 1.2 kg CO₂e per kg diverted |
| Sawdust | 0.8 kg CO₂e per kg diverted |

At a conceptual level, the calculation is:

\[
\text{Estimated avoided CO₂e}
=
\text{Diverted mass}
\times
\text{Configured material factor}
\]

These multipliers are **prototype assumptions** used by the demonstration. They are not independently verified measurements or a certified lifecycle assessment. A production deployment should replace or validate them against suitable, documented environmental datasets and clearly state the system boundary.

---

## 🔭 Limitations and future roadmap

EcoConnect is an ideathon prototype. Its current implementation demonstrates the core exchange and coordination workflows, while several capabilities would need further engineering before production use.

### Current prototype boundaries

- Hyderabad vendor names, localities and sample listings are synthetic seed data.
- UPI and EcoWallet escrow operations are simulated in SQLite; no real payment provider is connected.
- Environmental multipliers are demo assumptions.
- The current database is SQLite, intended for the prototype.
- Authentication and role controls would require a dedicated production security review and hardening.

### Potential next steps

```mermaid
flowchart LR
    NOW[Current prototype]
    PAY[Integrate a real payment gateway]
    GEO[Improve route optimization<br/>and live vehicle tracking]
    DATA[Connect verified suppliers<br/>and real material inventory]
    IMPACT[Adopt validated impact factors<br/>and reporting methodology]
    SCALE[Production database,<br/>monitoring and deployment]
    NEXT([Production-ready platform])

    NOW --> PAY --> GEO --> DATA --> IMPACT --> SCALE --> NEXT
```

| Area | Potential enhancement |
|---|---|
| Payments | Integrate a real payment gateway and secure settlement reconciliation |
| Routing | Add road-network-aware route optimization and live vehicle tracking |
| Marketplace | Onboard verified suppliers and receivers |
| Environmental reporting | Use validated emission factors and transparent calculation boundaries |
| Scalability | Evaluate a production database, deployment architecture and observability |
| Security | Add production-grade secrets management, rate limiting and security testing |

---

## 👥 Team and project

**Team Asgardians**  
SolveSphere: AI & DS Ideathon 2026 · Environment Theme  
KLH University, Bowrampet Campus

### Author

**D. Harshith**  
KLH (Deemed to be University), Bowrampet Campus

[GitHub — @HarshithDevX](https://github.com/HarshithDevX)

---

<div align="center">

### 🌱 EcoConnect

**Less waste. Better connections. More circular value.**

Built as a technology prototype to make local surplus exchange more accessible, coordinated and transparent.

<br/>

[Back to top](#-ecoconnect)

</div>
