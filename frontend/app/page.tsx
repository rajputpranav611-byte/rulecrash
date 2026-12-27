'use client'

import { useEffect, useState } from 'react'
import { ArrowDown, ArrowRight, Check, CheckCircle2, ClipboardCheck, Crosshair, FileText, Info, Play, RotateCcw, ShieldCheck, SlidersHorizontal, Sparkles, TriangleAlert, X } from 'lucide-react'

type Verdict = 'accepted' | 'rejected' | 'unclear'
type ConditionValue = number | boolean
type ApiCondition = {
  id: string
  field: string
  operator: string
  value: ConditionValue
  unit: string
  enabled: boolean
}
type Condition = ApiCondition & { label: string }
type Sample = {
  name: string
  rule_text: string
  conditions: ApiCondition[]
  ambiguities: string[]
}
type Person = {
  id: number
  name: string
  status: Verdict
  reason: string
  income: number
  attendance: number
  hospital_days: number
  context_note: string
}
type Summary = { total: number; accepted: number; rejected: number; unclear: number }
type CrowdResponse = { results: Person[]; summary: Summary }
type Notice = { text: string; error: boolean }

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:8000'
const OPERATORS = ['<', '<=', '>', '>=', '==', '!=']
const FIELD_LABELS: Record<string, string> = {
  income: 'Family income',
  attendance: 'Attendance',
  curfew_hour: 'Return by',
  late_entry_permission: 'Late entry permission',
  days_since_purchase: 'Days since purchase',
  receipt_available: 'Receipt available',
  product_unused: 'Product condition',
  original_packaging: 'Original packaging',
  hospital_days: 'Hospital days',
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init)
  const responseText = await response.text()
  let payload: unknown
  try {
    payload = JSON.parse(responseText)
  } catch {
    if (!response.ok) {
      throw new Error(responseText || `Request failed with status ${response.status}.`)
    }
    throw new Error('The API returned an invalid response.')
  }

  if (!response.ok) {
    const detail = payload && typeof payload === 'object' && 'detail' in payload
      ? payload.detail
      : undefined
    throw new Error(typeof detail === 'string' ? detail : `Request failed with status ${response.status}.`)
  }
  return payload as T
}

function toEditableCondition(condition: ApiCondition): Condition {
  const label = FIELD_LABELS[condition.field]
    ?? condition.field.replace(/[_-]/g, ' ').replace(/\b\w/g, character => character.toUpperCase())
  return { ...condition, label }
}

function ruleTypeForSample(sampleName: string): string {
  if (sampleName.toLowerCase().includes('hostel')) return 'hostel_curfew'
  if (sampleName.toLowerCase().includes('refund')) return 'refund_policy'
  return 'scholarship'
}

function requestCrowd(
  ruleType: string,
  ruleText: string,
  isPatch: boolean,
  conditions: ApiCondition[],
  ambiguities: string[],
): Promise<CrowdResponse> {
  return requestJson<CrowdResponse>(`${API_BASE_URL}/api/crash-test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      rule_type: ruleType,
      rule_text: ruleText,
      conditions,
      ambiguities,
      is_patch: isPatch,
    }),
  })
}

const formatMoney = (value: number) => `₹${value.toLocaleString('en-IN')}`

export default function Page() {
  const [samples, setSamples] = useState<Sample[]>([])
  const [selectedSample, setSelectedSample] = useState<Sample | null>(null)
  const [rule, setRule] = useState('')
  const [conditions, setConditions] = useState<Condition[]>([])
  const [ambiguities, setAmbiguities] = useState<string[]>([])
  const [results, setResults] = useState<Person[]>([])
  const [summary, setSummary] = useState<Summary>({ total: 0, accepted: 0, rejected: 0, unclear: 0 })
  const [selectedId, setSelectedId] = useState(0)
  const [run, setRun] = useState(0)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(null), 4200)
    return () => window.clearTimeout(timeout)
  }, [notice])

  useEffect(() => {
    let cancelled = false
    async function initialize() {
      setBusy(true)
      try {
        const data = await requestJson<{ samples: Sample[] }>(`${API_BASE_URL}/api/samples`)
        if (cancelled) return
        if (data.samples.length === 0) throw new Error('The API returned no sample policies.')

        const firstSample = data.samples[0]
        setSamples(data.samples)
        setSelectedSample(firstSample)
        setRule(firstSample.rule_text)
        setConditions(firstSample.conditions.map(toEditableCondition))
        setAmbiguities(firstSample.ambiguities)

        const crowd = await requestCrowd(
          ruleTypeForSample(firstSample.name),
          firstSample.rule_text,
          false,
          firstSample.conditions,
          firstSample.ambiguities,
        )
        if (cancelled) return
        setResults(crowd.results)
        setSummary(crowd.summary)
        setSelectedId(crowd.results[0]?.id ?? 0)
        setRun(1)
      } catch (error) {
        if (!cancelled) {
          setNotice({
            text: error instanceof Error ? error.message : 'Could not connect to the RuleCrash API.',
            error: true,
          })
        }
      } finally {
        if (!cancelled) setBusy(false)
      }
    }
    void initialize()
    return () => { cancelled = true }
  }, [])

  const current = results.find(person => person.id === selectedId) ?? results[0]
  const selectedIndex = current ? results.findIndex(person => person.id === current.id) : -1

  const updateCondition = (index: number, patch: Partial<Condition>) => {
    setConditions(currentConditions => currentConditions.map((condition, conditionIndex) =>
      conditionIndex === index ? { ...condition, ...patch } : condition,
    ))
  }

  const applyCrowd = (crowd: CrowdResponse) => {
    setResults(crowd.results)
    setSummary(crowd.summary)
    setSelectedId(crowd.results[0]?.id ?? 0)
    setRun(version => version + 1)
  }

  const loadSample = async (nextSample: Sample) => {
    setBusy(true)
    setNotice(null)
    setSelectedSample(nextSample)
    setRule(nextSample.rule_text)
    setConditions(nextSample.conditions.map(toEditableCondition))
    setAmbiguities(nextSample.ambiguities)
    try {
      const crowd = await requestCrowd(
        ruleTypeForSample(nextSample.name),
        nextSample.rule_text,
        false,
        nextSample.conditions,
        nextSample.ambiguities,
      )
      applyCrowd(crowd)
    } catch (error) {
      setNotice({
        text: error instanceof Error ? error.message : 'Could not run the sample policy.',
        error: true,
      })
    } finally {
      setBusy(false)
    }
  }

  const runTest = async () => {
    if (!rule.trim()) {
      setNotice({ text: 'Enter policy text before running the test.', error: true })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      const parsed = await requestJson<{ conditions: ApiCondition[]; ambiguities: string[] }>(
        `${API_BASE_URL}/api/parse`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rule_text: rule }),
        },
      )
      const parsedConditions = parsed.conditions.map(toEditableCondition)
      setConditions(parsedConditions)
      setAmbiguities(parsed.ambiguities)
      const crowd = await requestCrowd(
        selectedSample ? ruleTypeForSample(selectedSample.name) : 'scholarship',
        rule,
        false,
        parsed.conditions,
        parsed.ambiguities,
      )
      applyCrowd(crowd)
      setNotice({ text: 'Rule parsed and crash test complete.', error: false })
    } catch (error) {
      setNotice({
        text: error instanceof Error ? error.message : 'Could not parse or test this policy.',
        error: true,
      })
    } finally {
      setBusy(false)
    }
  }

  const patchAndRerun = async () => {
    setBusy(true)
    setNotice(null)
    try {
      const crowd = await requestCrowd(
        selectedSample ? ruleTypeForSample(selectedSample.name) : 'scholarship',
        rule,
        true,
        conditions.map(({ id, field, operator, value, unit, enabled }) => ({
          id, field, operator, value, unit, enabled,
        })),
        ambiguities,
      )
      applyCrowd(crowd)
      setNotice({ text: 'Updated conditions tested against 1,000 people.', error: false })
    } catch (error) {
      setNotice({
        text: error instanceof Error ? error.message : 'Could not re-run the edited conditions.',
        error: true,
      })
    } finally {
      setBusy(false)
    }
  }

  const nextCase = () => {
    if (results.length === 0) return
    setSelectedId(results[(selectedIndex + 1) % results.length].id)
  }

  const percent = (count: number) => summary.total ? Math.round(count / summary.total * 100) : 0

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="RuleCrash home">
          <span className="brand-mark"><Crosshair size={21} strokeWidth={2.3} /></span>
          <span>RuleCrash</span><span className="brand-tag">BETA</span>
        </a>
        <div className="top-actions">
          <span className="samples-label">TRY A SAMPLE</span>
          <div className="sample-pills">
            {samples.map(item => (
              <button
                key={item.name}
                onClick={() => void loadSample(item)}
                className={`sample-pill ${selectedSample?.name === item.name ? 'is-active' : ''}`}
                disabled={busy}
              >
                {item.name}
              </button>
            ))}
          </div>
          <button className="run-button" onClick={() => void runTest()} disabled={busy}>
            <Play size={15} fill="currentColor" />
            {busy ? 'Testing…' : 'Run crash test'}
            <span className="run-count">{summary.total ? summary.total.toLocaleString() : '1,000'}</span>
            <ArrowRight size={16} />
          </button>
        </div>
      </header>

      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" /> POLICY SIMULATOR
            <span className="eyebrow-sep">/</span> {selectedSample?.name.toUpperCase() ?? 'CONNECTING'}
          </div>
          <h1>Does your rule hold up?</h1>
          <p>Run it against a thousand real-world edge cases before it runs against a person.</p>
        </div>
        <div className="run-meta">
          <span className="live-dot" /> {busy ? 'TESTING' : results.length ? 'READY TO TEST' : 'WAITING FOR API'}
          <span className="meta-divider" /><span>v{run + 1}.0</span>
        </div>
      </div>

      {notice && (
        <div role={notice.error ? 'alert' : 'status'} className={`toast ${notice.error ? 'toast-error' : ''}`}>
          {notice.error ? <TriangleAlert size={16} /> : <CheckCircle2 size={16} />}
          {notice.text}
        </div>
      )}

      <div className="workspace-grid">
        <section className="panel rule-panel">
          <div className="panel-head">
            <div className="panel-title">
              <span className="step-icon"><FileText size={17} /></span>
              <div><h2>The rule</h2><p>Start with the policy as it&apos;s written.</p></div>
            </div>
            <span className="section-number">01</span>
          </div>
          <label className="field-label" htmlFor="policy-rule">
            POLICY TEXT <span className="optional-label">EDITABLE</span>
          </label>
          <textarea
            id="policy-rule"
            className="rule-textarea"
            value={rule}
            onChange={event => setRule(event.target.value)}
            rows={4}
            placeholder="Paste a policy or eligibility rule..."
          />
          <div className="textarea-footer">
            <span><span className="green-dot" /> Completed runs are saved to Supabase history</span>
            <span>{rule.length} chars</span>
          </div>

          <div className="condition-head">
            <div>
              <div className="condition-title">
                <SlidersHorizontal size={16} /><h3>Rule to code</h3>
                <span className="confirm-tag"><Check size={11} /> CONFIRM CONDITIONS</span>
              </div>
              <p>Edit operators and values before testing.</p>
            </div>
          </div>
          <div className="conditions-list">
            {conditions.length === 0 && <p className="empty-conditions">Run the rule to extract editable conditions.</p>}
            {conditions.map((condition, index) => (
              <div className={`condition-card ${condition.enabled ? '' : 'disabled'}`} key={`${condition.id}-${index}`}>
                <button
                  className={`condition-check ${condition.enabled ? 'checked' : ''}`}
                  onClick={() => updateCondition(index, { enabled: !condition.enabled })}
                  aria-label={`${condition.enabled ? 'Disable' : 'Enable'} ${condition.label}`}
                  aria-pressed={condition.enabled}
                  type="button"
                >
                  {condition.enabled && <Check size={13} />}
                </button>
                <span className="condition-label">{condition.label}</span>
                <select
                  className="condition-op-input"
                  aria-label={`${condition.label} operator`}
                  value={condition.operator}
                  onChange={event => updateCondition(index, { operator: event.target.value })}
                >
                  {OPERATORS.map(operator => <option key={operator} value={operator}>{operator}</option>)}
                </select>
                {typeof condition.value === 'boolean' ? (
                  <label className="condition-boolean">
                    <input
                      type="checkbox"
                      checked={condition.value}
                      onChange={event => updateCondition(index, { value: event.target.checked })}
                    />
                    <span>{condition.value ? 'Yes' : 'No'}</span>
                  </label>
                ) : (
                  <div className="condition-number-wrap">
                    {condition.unit === '₹' && <span className="condition-unit">₹</span>}
                    <input
                      className="condition-value-input"
                      type="number"
                      step={condition.unit === '%' ? '0.1' : 'any'}
                      aria-label={`${condition.label} value`}
                      value={condition.value}
                      onChange={event => updateCondition(index, { value: Number(event.target.value) })}
                    />
                    {condition.unit && condition.unit !== '₹' && <span className="condition-unit">{condition.unit}</span>}
                  </div>
                )}
              </div>
            ))}
          </div>
          <button className="patch-button" onClick={() => void patchAndRerun()} disabled={busy}>
            <RotateCcw size={15} /> Patch &amp; re-run <span>1,000 people</span>
          </button>
          <div className="privacy-note">
            <ShieldCheck size={15} />
            <span><strong>Built for fairness.</strong> Simulated profiles are synthetic — no real student data is used.</span>
          </div>
        </section>

        <section className="panel crowd-panel">
          <div className="panel-head crowd-panel-head">
            <div className="panel-title">
              <span className="step-icon crowd-icon"><Crosshair size={17} /></span>
              <div><h2>The crowd crash test</h2><p>{summary.total.toLocaleString()} synthetic people. Your rule. Every edge case.</p></div>
            </div>
            <span className="sim-badge"><span className="green-dot" /> API SIMULATED</span>
          </div>

          <div className="stats-row">
            <div className="stat-card accepted-stat">
              <span className="stat-icon"><Check size={15} /></span>
              <div><span className="stat-label">ACCEPTED</span><div className="stat-value">{summary.accepted.toLocaleString()}<span className="stat-percent">{percent(summary.accepted)}%</span></div></div>
            </div>
            <div className="stat-card rejected-stat">
              <span className="stat-icon"><X size={15} /></span>
              <div><span className="stat-label">UNFAIRLY REJECTED</span><div className="stat-value">{summary.rejected.toLocaleString()}<span className="stat-percent">{percent(summary.rejected)}%</span></div></div>
            </div>
            <div className="stat-card unclear-stat">
              <span className="stat-icon"><TriangleAlert size={15} /></span>
              <div><span className="stat-label">LOOPHOLE / UNCLEAR</span><div className="stat-value">{summary.unclear.toLocaleString()}<span className="stat-percent">{percent(summary.unclear)}%</span></div></div>
            </div>
          </div>

          <div className="crowd-box">
            <div className="crowd-topline">
              <div><span className="crowd-title">The crowd</span><span className="crowd-subtitle"> {summary.total.toLocaleString()} people tested</span></div>
              <span className="click-hint"><span className="hint-dot" /> Click a person to inspect</span>
            </div>
            <div className="dot-grid" role="group" aria-label="Crowd simulation outcomes">
              {results.map(person => (
                <button
                  key={person.id}
                  className={`person-dot ${person.status} ${selectedId === person.id ? 'selected' : ''}`}
                  aria-label={`Person ${person.id + 1}: ${person.status}`}
                  aria-pressed={selectedId === person.id}
                  onClick={() => setSelectedId(person.id)}
                  title={`Person ${person.id + 1} · ${person.status}`}
                />
              ))}
            </div>
            <div className="grid-footer">
              <span>{summary.total.toLocaleString()} individual outcomes</span>
              <span className="legend">
                <span><i className="legend-dot accepted" />Accepted</span>
                <span><i className="legend-dot rejected" />Rejected</span>
                <span><i className="legend-dot unclear" />Unclear</span>
              </span>
            </div>
          </div>

          <div className="proof-head">
            <div><div className="proof-label"><ClipboardCheck size={15} /> PROOF CARD <span className="proof-divider">/</span> REPLAYABLE PERSON</div><p>Inspect one outcome. Understand exactly why.</p></div>
            <button className="proof-action" onClick={nextCase} disabled={results.length === 0}>
              <RotateCcw size={13} /> Next case
            </button>
          </div>
          {current ? (
            <article className={`proof-card ${current.status}`}>
              <div className="proof-person">
                <div className="avatar">{current.name.slice(0, 1)}</div>
                <div className="person-info">
                  <strong>{current.name}</strong>
                  <span>Person #{String(current.id + 1).padStart(4, '0')} <span className="person-sep">·</span> Synthetic profile</span>
                </div>
                <span className={`verdict-pill ${current.status}`}>
                  {current.status === 'accepted' ? <Check size={12} /> : current.status === 'rejected' ? <X size={12} /> : <TriangleAlert size={12} />}
                  {current.status.toUpperCase()}
                </span>
              </div>
              <div className="profile-data">
                <div><span>FAMILY INCOME</span><strong>{formatMoney(current.income)}</strong></div>
                <div><span>ATTENDANCE</span><strong>{current.attendance}% <small>of classes</small></strong></div>
                <div><span>OUTCOME</span><strong className={`outcome-text ${current.status}`}>{current.status === 'accepted' ? 'Eligible' : current.status === 'rejected' ? 'Rejected' : 'Needs clarity'}</strong></div>
              </div>
              <div className="proof-reason">
                <Info size={14} /><p>{current.reason}{current.context_note && <span className="reason-detail">{current.context_note}</span>}</p>
              </div>
              <button className="fix-button" onClick={() => document.getElementById('policy-rule')?.focus()}>
                <Sparkles size={14} /> Fix this line <ArrowDown size={13} />
              </button>
            </article>
          ) : (
            <div className="proof-card empty-results">Connect to the backend or run a test to inspect an outcome.</div>
          )}
          <div className="results-foot">
            <span><span className="green-dot" /> {results.length ? 'Simulation complete' : 'Waiting for first test'}</span>
            <span>Modelled against {summary.total.toLocaleString()} unique profiles</span>
          </div>
        </section>
      </div>
      <footer className="page-footer">
        <span>RULECRASH <span className="footer-dot">·</span> BETTER RULES, BEFORE THEY BREAK PEOPLE</span>
        <span>SIMULATED DATA <span className="footer-dot">·</span> NOT LEGAL ADVICE</span>
      </footer>
    </main>
  )
}
