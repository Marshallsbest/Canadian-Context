# 🍁 Canadian Context

> **Political Accountability & Media Analysis Platform**  
> Track the full lifecycle of Canadian legislation — from campaign promises to hidden omnibus clauses to real-world outcomes.

---

## Features

| Engine | What it does |
|--------|-------------|
| 🔍 **Before & After Context** | Compares pre-passage media coverage to post-passage outcomes |
| ⚖️ **Omission & Hypocrisy Engine** | Detects what Hansard debated vs. what media reported |
| 🚨 **Bait-and-Switch Detector** | Flags contradictions between campaign promises and actual bill text |
| 🤖 **AI Analysis (Ollama / HuggingFace)** | Local-first LLM analysis with free-tier cloud fallback |
| 🗺️ **D3.js Political Timeline** | Interactive chronological graph with cursor-based Z-axis magnification |
| ✍️ **Record of Truth** | Community-vetted fact submissions with reputation scoring |
| 💳 **Pro Researcher Tier** | Stripe-backed subscription for advanced access |

---

## Political Alignment Colour Scale

```
🟠 Orange  (#F79C1D) → Left         (NDP)
🔴 Red     (#E1261C) → Centre       (Liberal)
🔵 Blue    (#0D5CA6) → Right        (Conservative)
🟢 Green   (#3D9B35) → Non-partisan (Environmental / Green Party)
```

---

## Tech Stack

- **Frontend**: Vanilla HTML/CSS/JS + D3.js v7
- **Backend**: Node.js + Express
- **Database**: Neo4j (with local JSON MockStore fallback)
- **AI**: Ollama (local) → Hugging Face (free cloud) → Rule-based NLP
- **Payments**: Stripe (test mode)
- **Design**: Canadiana red & white — `#C8102E` + `#FFFFFF`

---

## Getting Started

### Prerequisites
- Node.js 18+
- (Optional) [Ollama](https://ollama.com) for local AI: `ollama pull llama3`
- (Optional) Neo4j Desktop or AuraDB free tier

### Installation

```bash
git clone https://github.com/marshallsbest/Canadian-Context.git
cd Canadian-Context

# Install server dependencies
cd server && npm install && cd ..

# Configure environment
cp .env.example .env
# Edit .env with your credentials
```

### Running Locally

```bash
npm start
# Open http://localhost:5000
```

### Optional: Enable Ollama AI

```bash
# Install Ollama from https://ollama.com
ollama serve
ollama pull llama3

# Set in .env:
# OLLAMA_HOST=http://localhost:11434
# OLLAMA_MODEL=llama3
```

---

## Project Structure

```
Canadian-Context/
├── client/                  # Static frontend
│   ├── index.html           # Main UI (dashboard grid)
│   ├── style.css            # Canadiana design system
│   ├── timeline.js          # D3.js timeline visualization
│   └── app.js               # API data layer & UI controller
│
├── server/                  # Express backend
│   ├── server.js            # Entry point
│   ├── routes/api.js        # All REST endpoints
│   ├── services/ai.js       # Ollama → HuggingFace → Rule fallback
│   ├── db/
│   │   ├── neo4j.js         # DB driver + JSON MockStore fallback
│   │   ├── mockStore.json   # Pre-seeded Canadian policy data
│   │   └── init_db.js       # DB initializer / seeder
│   └── scripts/
│       └── discrepancy.js   # Standalone discrepancy test runner
│
├── .env.example             # Environment variable template
├── .gitignore
└── package.json             # Root npm scripts
```

---

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/policies` | All policy timeline nodes |
| GET | `/api/policy/:id/context` | Full lifecycle analysis for a bill |
| GET | `/api/discrepancies` | All detected bait-and-switch conflicts |
| GET | `/api/omissions` | Hansard vs. media coverage gaps |
| POST | `/api/reputation/vote` | Upvote/downvote a contributor |
| POST | `/api/stripe/checkout` | Initiate Pro upgrade session |

---

## Production Deployment

The app is designed for zero-cost self-hosting:

- **Hosting**: Railway, Render, Fly.io (all have free tiers)
- **Database**: Neo4j AuraDB Free (1 free instance)
- **AI**: Hugging Face Serverless Inference API (free tier)
- **Payments**: Stripe (test mode until you go live)

---

## Contributing

Contributions welcome via pull request. Please submit factual edits with cited sources — the Record of Truth system is designed for exactly this.

---

*Built for Canadian civic accountability. Not affiliated with any political party.*
