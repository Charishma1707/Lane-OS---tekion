# LaneOS

A service platform for automobile service centres. A customer describes a problem by text, voice or photo; LaneOS asks a few short questions, suggests the likely cause, books a slot and keeps the customer informed until the car is ready.

## Why it matters

**The problem.** In a typical dealership service lane, diagnosis, parts, technicians and bays are planned separately. When one part is late, an advisor phones suppliers, checks other stores, reassigns the technician, moves the bay, updates the ETA and calls the customer: six manual steps for a single disruption. Meanwhile customers repeat their problem on every call and ring in for status updates, and paid bay time sits idle. Industry estimates put the loss at about 45 minutes of billable time per maintenance service (vendor-reported, Auto Success Online), and parts delays are the top operational frustration dealers report (58%, Cox Automotive Service Industry Study, 2021).

**What LaneOS changes.** One connected loop instead of separate tools:

| Today | With LaneOS |
|---|---|
| The customer explains the problem again on every call | One chat by voice, text or photo, in the customer's language, kept with the car's history |
| The advisor guesses the fault | A likely fault with a confidence level, checked by a technician before the visit is confirmed |
| A missing part is found after the slot is promised | Parts are reserved at booking from the shelf or the warehouse that can deliver soonest |
| A late part, a closed bay or a technician on leave means phone calls and manual re-planning | The visit is re-planned automatically; the customer accepts the new time in one tap; a person decides only when nothing is free |
| Customers call to ask "is my car ready?" | Every change reaches the customer in-app and by email, in their language, with the reason |
| Decisions are hard to explain or audit | Every step is recorded and each visit says in plain words why that technician and time were picked |

**Measured so far** (offline evaluation on synthetic service days, see [Evaluation](#evaluation)): compared with first-come-first-served booking, the OR-Tools scheduler cut jobs finishing late by **60%**, total late minutes by **64%** and customer waiting before work starts by **30%**. Diagnosis reached **100%** on 36 hand-written complaints by combining Gemini with keyword rules.

**Where the money comes from.** The value for a dealership is:

> recovered bay hours × labour rate + customers kept × their lifetime value − running cost

As an illustration only: recovering one idle hour a day in each of 16 bays at ₹500 an hour over 26 working days is about **₹2.1 lakh a month**. On top of that, fewer status calls free advisors for customers at the desk, and service reminders bring cars back for work that is due.

**Who it is for.** Dealer service centres and multi-brand workshops in India, where customers speak many languages, parts often come from another city, and a single delay ripples through the day. It runs alongside existing systems: dealer management systems, parts marketplaces and SMS or WhatsApp plug in through small adapters (see [Other tools LaneOS works with](#other-tools-laneos-works-with)).

**What makes it different.**
- It plans the whole lane together (fault, parts, technician, bay and time), not only the booking slot.
- It reacts to disruptions on its own and asks a person only for decisions that need one: spend over the limit, safety-critical parts, or no free time for a week.
- Schedules come from an optimiser, not a language model, so every time is feasible and explainable.
- It speaks the customer's language, by voice and text, across 11 languages.
- It is honest about uncertainty: a low-confidence diagnosis asks another question or goes to a technician instead of guessing.

## What it does

| Who | What they can do |
|---|---|
| Customer | Report a problem, answer follow-up questions, book, track the repair, receive alerts and email. English and ten Indian languages. Sign in with email or Google. |
| Technician | See assigned jobs with a one-page brief, update progress, request parts, message the customer, record the actual fault. |
| Admin | Manage appointments, technicians, service bays, inventory, warehouses, approvals and analytics. |

When a part is not in the service centre's store, it is reserved from the warehouse that can deliver it soonest, using road travel time.

## Two-minute tour

1. **See it run:** https://laneos-tekion.vercel.app. Sample accounts are listed in [the setup guide](docs/SETUP_GUIDE.md).
2. **Main flow:** sign in as the customer, open **Report a problem**, describe a fault ("my brakes squeak"), answer the questions and book. Then sign in as the admin to see the booking waiting for review. The visit page says in plain words why that technician and time were picked.
3. **See what the AI did:** the developer view (`/developer`, admins and developers only) shows every step of each chat, booking and re-plan: intent, questions, confidence, documents retrieved, each day the scheduler tried, the disruption behind a re-plan, the approvals it raised and what the customer was told.
4. **Measured results:** see [Evaluation](#evaluation), reproducible offline with one command.

## Architecture

LaneOS has three parts. The **website** (Next.js) only shows screens. The **backend** (Express + Prisma) owns the data, the rules and every decision that changes a booking. The **AI service** (FastAPI + LangGraph) reads, understands and plans. The backend calls the AI service over HTTP with a shared key; the website never talks to it directly.

Three rules hold everywhere:

1. **The model reads and phrases; code decides.** Times, technicians, bays, prices and stock come from the database and the OR-Tools solver, never from a language model.
2. **Every AI step has a fallback.** No key, no quota or a timeout means keyword rules, templates or a backup model answer instead, so the app keeps working.
3. **Everything is recorded.** Each chat turn, booking, re-plan and parts decision is saved step by step and can be replayed in the developer view.

### Diagram 1: the system and its AI building blocks

```mermaid
flowchart TB
  subgraph Web["Website: Next.js on Vercel"]
    C[Customer portal]
    T[Technician portal]
    A[Admin portal and approval queue]
    D[Developer view: every run, step by step]
  end
  subgraph API["Backend: Express + Prisma on EC2"]
    S["Services: booking, review and re-plan, parts and warehouses, documents, reminders, notifications, analytics"]
    J[Daily timer: service reminders]
  end
  subgraph AI["AI service: FastAPI + LangGraph on EC2"]
    G["Graphs: problem chat, booking"]
    AG["Agents: router, diagnosis, interview, planning, inventory, scheduling, supervisor, customer, analytics, document reader and checker, reminder writer"]
    TL["Tools: keyword rules, TF-IDF part model, calibrated confidence, safety red flags, part source scoring, OR-Tools CP-SAT + validator, RAG hybrid search"]
    PV["Providers, each with a fallback: Gemini main then 2 backup models then rules; Sarvam speech and translation then Gemini; OCR by PaddleOCR or Gemini vision"]
    G --> AG --> TL
    AG --> PV
  end
  DB[(PostgreSQL on Supabase)]
  FS[(File storage: links only in the database)]
  Web -->|HTTPS + JWT| S
  J --> S
  S --> DB
  S --> FS
  S -->|HTTPS + service key| G
  PV --> EXT1[Google Gemini]
  PV --> EXT2[Sarvam]
  S --> EXT3[OpenRouteService: road time]
  S --> EXT4[Gmail SMTP: email]
```

When the main Gemini model is out of quota it rests and the next model answers. A model that times out or is overloaded also hands over to the next one. If no model answers, the agents use their rules.

### Diagram 2: understanding the customer (chat, voice, documents, assistant)

```mermaid
flowchart TB
  IN[Customer types, speaks or sends a photo] --> V{Voice?}
  V -->|yes| STT["Speech to text: Sarvam, Gemini backup"] --> WH
  V -->|no| WH
  WH{Which screen}
  WH -->|Report a problem| L
  WH -->|Assistant| TR1[Translate to English]
  WH -->|Upload a paper| OCR

  subgraph Chat["Problem chat graph, run once per message"]
    L["look: describe photos, vision"] --> U["understand: model call 1"] --> AS["assess: likely fault from database services; Gemini 0.6 + keyword rules 0.4, calibrated"] --> DE["decide: model call 2, ask or finish"] --> GU["guard: only real services and prices, on-topic questions, safety warning first"]
  end
  GU -->|ask| Q[One short question about this problem] --> IN
  GU -->|finish| F["Likely fault, service, labour price; Confident, Likely or Needs more detail"] --> BOOK[Book: see Diagram 3]

  subgraph Assist["Assistant"]
    TR1 --> RT{Router agent}
    RT -->|problem| HB[Button to the problem chat]
    RT -->|booking or status| OWN[Answer from the customer's own bookings]
    RT -->|question| RAG["RAG: meaning + keyword search, Reciprocal Rank Fusion, rerank, cite"]
    RAG --> ANS["Answer from cited passages, else 'ask a service advisor'"] --> TR2[Translate back] --> VO["Voice: Sarvam, then Gemini, then the browser"]
  end

  subgraph Docs["Documents"]
    OCR["OCR: PaddleOCR or Gemini vision"] --> CHK["Read fields: registration, invoice, service report, warranty"] --> VAL[Keep only values written on the paper] --> CONF[Customer confirms; compared with the car in the database]
  end
  CONF -.->|car history| AS
```

- **Problem chat.** The model is called at most twice per message; the other steps are code. The guard decides what is allowed whatever the model said: only services, times and prices from the database; questions only about the problem described, and never a photo twice; the safety warning first for words like a red oil light; insults and small talk never become a booking. When Gemini and the keyword rules disagree, the confidence drops and the chat asks one more question instead of guessing. Customers never see a percentage, and a low score never blocks booking, because a technician checks the finding first.
- **Assistant.** It answers general questions by voice or text in 11 languages. It never diagnoses or books; it hands those to the right screen. Knowledge is chunked at headings (about 700 characters). The embedder (BGE-small, Gemini or offline word hashing) and the store (memory or Postgres with pgvector) are chosen in settings; the live demo uses word hashing in memory. Passages below 80% of the best score are dropped, other customers' records are never used, and answers are cached.
- **Documents.** Registration certificates, invoices, service reports and warranty papers are read, but the model may only add or confirm a value that is actually written on the paper. What is read feeds the problem chat (car history) and the reminders (work done at another garage, quoted from the invoice).

### Diagram 3: booking, parts, re-planning and follow-up

```mermaid
flowchart TB
  BK[Booking from the chat] --> SNAP[Backend builds the day's snapshot: shifts, leave, skills, bays, jobs, parts]
  subgraph BG["Booking graph"]
    RO[route] --> PL["planning: urgency, duration, parts"] --> INV["inventory: score sources, 55% speed, 20% price, 25% reliability"] --> SCH["scheduling: OR-Tools CP-SAT, re-checked in plain Python"] --> GT{"supervisor gate: rule broken, safety-critical part, or spend over 15,000 rupees?"}
  end
  SNAP --> RO
  GT -->|no| HOLD[Booked: waiting for a check]
  GT -->|yes| AQ
  HOLD --> REV[Technician or admin reviews the fault, parts, time and price]
  REV --> MP{Exactly one matching part for this car?}
  MP -->|no| PP[Left for a person to choose]
  MP -->|yes| SH{On our own shelf?}
  SH -->|yes| RES[Reserve now]
  SH -->|no| WH["3 nearest warehouses, road time from OpenRouteService, reserve the soonest arrival"] --> RES
  RES --> ONT{Arrives before the job needs it?}
  ONT -->|yes| OK[Confirmed]
  ONT -->|no| RP

  EV["Events: part late or delayed, bay maintenance, technician leave, customer asks another day, extra service accepted"] --> RP["Re-plan: try the next 7 days with the booking graph"]
  RP -->|same time, other technician or bay| SAVE[Saved; everyone told]
  RP -->|new time| ASKC[Customer accepts it or picks another day] --> OK
  RP -->|nothing free in 7 days| AQ[Approval queue: admin decides, each card explains approve and reject]

  OK --> NT
  SAVE --> NT
  subgraph Later["After and between visits"]
    RM["Daily reminders: due check is plain arithmetic, writer checked for invented prices"] --> NT
    FU[Check-in reply after a visit: TF-IDF part model gives the desk a hint] --> NT
  end
  NT["Notify: translate with Sarvam, Gemini backup, all or nothing; in-app + email"]
  BG -.-> LOG[(Every run and step recorded: developer view and analytics)]
  RP -.-> LOG
```

- **Scheduler.** OR-Tools CP-SAT picks a technician, bay and start minute for each job. *Hard rules:* the right skill, on shift for the whole job, the right bay kind, no double booking, no start before the parts are ready, and jobs under way stay locked. *It minimises* minutes finishing after the promised time first, then moving jobs already placed, then late starts. For a job without a technician it also prefers one who speaks the customer's language, has better ratings and has a lighter day. The language model never produces a time. On 16 synthetic service days the solver cut late jobs by 60% and late minutes by 64% compared with first-come-first-served (see [Evaluation](#evaluation)).
- **Parts.** Stock is reserved the moment a source is chosen, so two jobs cannot take the same item. Only the three nearest warehouses go to the map service, to keep calls cheap; without a key a labelled distance estimate is used. When the admin marks a part *delayed by N days*, its arrival moves by exactly that, and the visit is re-planned only if it now needs the part earlier. The parts agent (available through the API) can also switch to a faster source for a part that is hours late: within ₹15,000 it acts on its own, and above that it asks in the approval queue.
- **Re-planning.** The customer sees the reason in their own language. When they accept the new time, the disruption is closed. Each attempt is saved, including every day tried and what each person was told.
- **Reminders and follow-ups.** The due check gives the same answer for the same car every time, and never calls a service overdue by time without a record. The reminder writer may quote the customer's own invoices; a message with an invented price or a missing due service is replaced by a template. Messages are either fully translated or all in English, and a translation failure never blocks a message.
- **People in the loop and records.** The approval queue gets items only from real events. Every booking from the chat is checked by a technician or admin before it is confirmed. The developer view shows each run's path and, for each step, its input, the state before and after, and the AI instructions and answer, with contact details, secrets and file contents removed. Analytics are computed from these recorded runs, with no assumed figures.

## What is automatic and what a person decides

| Step | Automatic | A person decides |
|---|---|---|
| Understanding a message (question, problem, booking, status, off-topic) | ✅ | |
| Follow-up questions and the likely problem, with a confidence score | ✅ | |
| Technician, bay and time for a booking | ✅ OR-Tools | |
| Confirming a new booking | | Technician or admin reviews the fault, parts, time and price |
| Setting aside parts, from the store or the fastest warehouse | ✅ | |
| Extra part found during a repair | | Customer approves the part and price |
| Suggesting more services when booking (due on the car, or same kind as the main one) | ✅ rules, from the database | Customer picks any services from the full list |
| Extra service found during a visit | | Technician adds it with a reason; customer accepts or declines; accepted ones lengthen the visit and are re-planned |
| Approval queue items | ✅ raised only by real events: a faster part source above the spending limit, no free time for a week, a late part that needs a new day | Admin; each card says why it is there and what approve and reject do |
| Re-planning after a late part, technician leave, bay maintenance or a day change | ✅ new technician, bay and time; every re-plan and disruption is recorded step by step | Customer accepts a new time; the admin records the delay or leave |
| Analytics | ✅ computed from recorded visits, runs, disruptions and approvals (no sample or assumed figures) | |
| Updates to the customer (in-app and email, in their language) | ✅ | |
| Service due reminders | ✅ daily run where it is switched on (`REMINDERS_AUTO_RUN`) | Admin can also press Run now |

Booking is never blocked by a low confidence score: the diagnosis is shown as an estimate and a person checks it before the visit is confirmed.

## External services

| Service | What we use it for | Notes |
|---|---|---|
| Supabase | PostgreSQL database, file storage (photos, documents), Google sign-in | Storage is optional for local use; local disk is the default in development |
| Google Gemini | Diagnosis and chat replies, reading uploaded documents, vision on photos, spoken replies (fallback) | Needs `GEMINI_API_KEY` |
| Sarvam | Speech to text and text to speech in Indian languages | Needs `SARVAM_API_KEY`; Gemini is the backup for voice input |
| OpenRouteService | Road travel time when a part comes from a warehouse | Free key; without it a labelled distance estimate is used |
| Gmail SMTP | Email: sign-in codes, invitations, updates and reminders | Optional; without it emails are logged and skipped |
| Vercel | Hosts the website | Deployment only |
| AWS EC2 | Hosts the backend and AI service | Deployment only |

Notifications go out in-app and by email today. SMS and WhatsApp are already defined as channels in the database and plug into the same dispatcher (see below).

## Other tools LaneOS works with

Every outside service sits behind a small interface, so a different tool can take its place by configuration or by adding one class, without changing the agents, workflows or screens.

**Included: switch on in settings**

| Tool | What it adds | How to switch it on |
|---|---|---|
| Redis (for example Upstash) | For scaling out: when the AI service runs on several servers, they share one cache of knowledge answers instead of each keeping its own. The demo runs on one server, so it uses the built-in in-memory cache | Set `REDIS_URL`; without it the in-memory cache is used |
| PostgreSQL + pgvector | Knowledge base stored in the database instead of memory | `RAG_STORE=pgvector` and `RAG_DATABASE_URL`, then `python ingest_knowledge.py` |
| BGE-small or Gemini embeddings | Meaning-based knowledge search instead of word matching | `EMBEDDING_PROVIDER=local` (with `requirements-rag.txt`) or `gemini` |
| PaddleOCR | Reads documents on the server instead of with Gemini vision | `OCR_ENGINE=paddle` (with `requirements-ocr.txt`) |
| Supabase Storage | Photos and documents in private cloud storage | `STORAGE_DRIVER=supabase` |
| Any Docker host (AWS, Azure, Google Cloud) | Same deployment on another cloud | `docker-compose.prod.yml` runs unchanged |

**Ready to add: one new class at the place shown**

| Tool | What it adds | Where it plugs in |
|---|---|---|
| GPT-4o Vision or another model | A different model for chat, diagnosis and photos | Implement `AIProvider` and register it in [`ai-agents/providers/registry.py`](ai-agents/providers/registry.py), then set `AI_PROVIDER` |
| SMS and WhatsApp (for example Twilio, WhatsApp Business) | Updates on the customer's phone | Add a `NotificationProvider` in [`backend/src/services/notification/`](backend/src/services/notification/); the `SMS` and `WHATSAPP` channels already exist, and messages are already translated before they are sent |
| Dealer management systems (Tekion ARC, CDK, Reynolds) and parts marketplaces | Live stock and orders instead of sample data | One adapter per source in [`ai-agents/tools/parts_sources.py`](ai-agents/tools/parts_sources.py); own store, sister dealer, vendor, marketplace and refurbished sources already share this interface |
| Google Maps or another map service | Road travel time for parts | Implement `RoutingProvider` in [`backend/src/services/routing.ts`](backend/src/services/routing.ts) |
| Amazon S3 or Azure Blob Storage | Another place for files | Implement `FileStorage` ([`backend/src/interfaces/fileStorage.ts`](backend/src/interfaces/fileStorage.ts)) |
| Another email service (for example SendGrid) | Email without Gmail | Add a `NotificationProvider` for the `EMAIL` channel |

## Folders

| Folder | Contents | Start reading at |
|---|---|---|
| `frontend/` | Web application: pages in `app/`, screens in `components/`, API calls in `services/` | `frontend/app/page.tsx` |
| `backend/` | API: `routes/` call `controllers/`, which call `services/`, which use `repositories/` for the database | `backend/src/routes/index.ts` |
| `ai-agents/` | Diagnosis, interview, scheduling and assistant logic | `ai-agents/main.py` |
| `database/` | Database schema, migrations and sample data | `database/prisma/schema.prisma` |
| `rag/` | Knowledge base documents (synthetic sample content) | `rag/knowledge/` |
| `scripts/` | Translation and sample-document tools | |
| `docker/` | Container images | `docker-compose.yml` |
| `docs/` | Setup guide | `docs/SETUP_GUIDE.md` |

## Run it locally

You need Node 22 or later, Python 3.12 or later and a PostgreSQL database.

1. Copy `.env.example` to `backend/.env` and `ai-agents/.env`, then fill in the values.
2. Create `frontend/.env.local` containing `NEXT_PUBLIC_API_URL=http://localhost:4000`.
3. Set up the database. The seed command **deletes existing data**, so use it only on an empty or test database.

```powershell
cd backend; npm ci; npm run db:deploy; npm run db:seed
```

4. Start the three services, each in its own terminal.

```powershell
cd ai-agents; python -m venv .venv; .venv\Scripts\pip install -r requirements.txt; .venv\Scripts\uvicorn main:app --port 8000
```

```powershell
cd backend; npm run dev
```

```powershell
cd frontend; npm ci; npm run dev
```

Then open http://localhost:3000. The seed creates sample accounts for local use, listed in [the setup guide](docs/SETUP_GUIDE.md). Remove them before any public deployment.

## Evaluation

```powershell
cd ai-agents; .venv\Scripts\python -m evals.run_evals
```

Runs offline with no API keys and prints the report, including every miss. Add `--gemini` to also score the Gemini path (needs `GEMINI_API_KEY`; about 60 calls).

| Check | Offline rules | Gemini alone | What the app uses |
|---|---|---|---|
| Diagnosis, 36 hand-written complaints | 91.7% | 97.2% | 100% (60% Gemini + 40% rules) |
| Message routing, 25 messages | 100% | 100% | Gemini, rules if it gives no answer |

Gemini's one miss was a call that returned no answer, which the app covers with the rules. Median Gemini call: 4.6 s (`gemini-3.5-flash-lite`).

| Scheduling, 16 synthetic service days | First-come-first-served | OR-Tools | Change |
|---|---|---|---|
| Jobs finishing late | 20 | 8 | 60% fewer |
| Total minutes late | 575 | 205 | 64% fewer |
| Customer wait before start (min) | 3,280 | 2,290 | 30% less |

| Knowledge search, 28 hand-written customer questions (top 3 passages) | Before tuning | Now |
|---|---|---|
| Right guide first | 23 of 30 | 25 of 28 |
| Right guide in the top 3 | 26 of 30 | 28 of 28 |
| Passages from unrelated guides | 38% | 25% |

Search blends meaning-based and keyword ranking (Reciprocal Rank Fusion), never answers customers from other cars' invoices, inspection reports or repair history, and drops passages scoring below 80% of the best one. A fixed similarity cutoff was measured and rejected: with the offline embedder, correct answers and unanswerable questions overlap in score. Two questions the knowledge base cannot answer (opening hours, pickup) were moved to a separate list. Those must get an honest "ask a service advisor", not invented details.

**Live agent pipeline** (`.venv\Scripts\python -m evals.run_agent_evals`, needs `GEMINI_API_KEY`, about 7 minutes; add `--multi-turn` for the last row only). It runs the real LangGraph graphs end to end:

| Check | Passed |
|---|---|
| Routing: first message read as the right kind (fault, accident, routine, question, off-topic), with safety warnings | 13 of 13 |
| End to end: whole problem chat to the right fault, the customer's paper read correctly, booking checked against every scheduling rule | 3 of 3 |
| Groundedness: knowledge answers judged supported by their own passages by a second Gemini call | 7 of 7 |
| Multi-turn: 5 chats (red oil light, squealing brakes, battery light, overheating, warm AC), each followed by "what may be the problem", "can I still drive", "how long is the fix"; fails on any source or suggestion from another car system, a follow-up searched without its subject, or missing or repeated safety advice | 20 of 20 turns |

The first run of the multi-turn chats found three bugs, now fixed: a third follow-up in a row lost the subject (the message naming it had left the recent turns), the default suggestions offered a brake question under an AC chat, and Gemini once suggested a battery question in an overheating chat.

The first run of the live agent check found a real bug: an invoice number such as "SM-20931" was read as the car's number plate. It is fixed.

These use hand-written scenarios and synthetic days, not data from a real dealership. A language model can answer differently from run to run, so the Gemini figures may move by a case or two. Each run prints its misses.

## Documentation

- [Setup guide](docs/SETUP_GUIDE.md)
