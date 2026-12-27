# RuleCrash

**Crash-testing everyday rules before real people get hurt.**

**Hackathon:** Dev Winter of Creativity  
**Domain:** Artificial Intelligence & Machine Learning / Software Development & Technology

## The Problem

Institutional policies, such as scholarship criteria, hostel curfews and refund terms, are usually written in plain English and launched without testing. Small wording flaws create silent failures:

- A student with **74.9% attendance** after a week in the hospital is automatically rejected.
- A family earning **exactly ₹2,50,000** is excluded because the rule says *"below"* (`< 250000`) instead of *"up to"* (`<= 250000`).
- Vague phrasing, such as not saying which financial year's income counts, leaves loopholes open.

## Key Features

RuleCrash lets policy writers paste a rule and test it against **1,000 synthetic people** before anyone is affected.

1. **Rule to Code (Human-in-the-Loop):** AI translates each sentence into editable conditions that the user reviews and confirms.
2. **Crowd Crash Test:** Synthetic profiles run through the confirmed conditions as live dots: green (accepted), red (rejected) and amber (unclear or loophole).
3. **Proof, Not AI Opinion:** Clicking a dot opens a Proof Card with a replayable profile and the exact rule check behind the outcome.
4. **Patch & Re-Run:** Edit a condition (for example, `<` to `<=`) and re-run to see who moves from rejected to accepted, and whether new loopholes appear.

## How RuleCrash Differs

Many policy tools summarize text with an LLM or check single applications after rejection. RuleCrash separates **parsing** from **proof**: AI only converts text into editable conditions, while a deterministic Python engine tests all 1,000 profiles.

## Architecture

```text
Plain-English Policy
        |
        v
Gemini API Parser (/api/parse)
        |
        v
Human-in-the-Loop Condition Editor
        |
        v
FastAPI + Python Engine (/api/crash-test)
        |
        +--> 1,000-Dot Grid and Proof Card
        |
        +--> Supabase (crash_tests)
```

## Tech Stack

- **Frontend:** Next.js, React, TypeScript, Tailwind CSS
- **Backend:** FastAPI, Python, Pydantic
- **AI Parsing:** Google Gemini API (`google-genai`)
- **Database:** Supabase (PostgreSQL)

## Local Setup

### Prerequisites

- Node.js and npm
- Python 3
- A Gemini API key
- A Supabase project with the `crash_tests` table

### 1. Clone the repository

```bash
git clone https://github.com/rajputpranav611-byte/<repo-name>.git
cd <repo-name>
```

### 2. Start the backend

```bash
cd backend
python -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

Create `backend/.env`:

```env
GEMINI_API_KEY=your_key
SUPABASE_URL=your_project_url
SUPABASE_KEY=your_key
```

```bash
uvicorn main:app --reload
```

### 3. Start the frontend

In a new terminal, from the project root:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`.

## Roadmap

- Z3 SMT solver for multi-clause contradictions
- CSV upload of anonymized applicant data
- PDF policy-audit reports

## AI Disclosure

The frontend was initially scaffolded with v0 by Vercel and refined in code. Google Gemini API is used at runtime to parse rules into JSON.
