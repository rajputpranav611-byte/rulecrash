# rulecrash

## Backend

Install the Python dependencies from the repository root:

```powershell
python -m pip install -r backend/requirements.txt
```

Set `GEMINI_API_KEY`, `SUPABASE_URL`, and `SUPABASE_ANON_KEY` in a root-level `.env` file. Run or re-run `backend/schema.sql` in the Supabase SQL editor to create or update the history table and its access policies, then start the API:

```powershell
uvicorn backend.main:app --reload
```

You can also run it from the `backend` directory:

```powershell
uvicorn main:app --reload --port 8000
```

The API allows requests from `http://localhost:3000` and provides:

- `POST /api/parse` with `{"rule_text":"..."}` to return reviewed conditions and ambiguities.
- `POST /api/crash-test` with `{"rule_type":"scholarship","conditions":[],"ambiguities":[],"rule_text":"...","is_patch":false}` to return synthetic profile outcomes and summary counts, and save the run.
- `GET /api/samples` to retrieve Scholarship Policy, Hostel Curfew, and Refund Policy examples.
- `GET /api/history?limit=5` to retrieve recent runs.

The included demo policies allow anonymous inserts and history reads. Do not store confidential policy text or deploy this configuration without adding authentication and stricter row-level security.