import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  Activity, ArrowRight, ArrowUpRight, CheckCircle2, ClipboardList, Clock3, FileCheck2, FileText,
  History, LayoutDashboard, LifeBuoy, PackageCheck, PauseCircle, PlayCircle,
  Search, ShieldCheck, X
} from 'lucide-react';
import { TODAY } from './rules';

type Order = {
  id: number;
  reference: string;
  customerName: string;
  email: string;
  service: string;
  receivedOn: string;
  stage: string;
  stageSince: string;
  neededBy: string | null;
  heldFrom: string | null;
  holdReason: string | null;
  dueDate: string;
  late: boolean;
  atRisk: boolean;
  status: string;
  stageLabel: string;
  dataWarning: string | null;
};
type Recommendation = Order & { priorityScore: number; priorityReason: string; remainingWorkingDays: number };
type HistoryRow = {
  id: number;
  actor: string;
  action: string;
  fromValue: string | null;
  toValue: string | null;
  note: string | null;
  createdAt: string;
};

const API = 'http://localhost:4000/api';
const DAILY_CAPACITY = 10;
const stageNames: Record<string, string> = {
  RECEIVED: 'Received', DOCS_CHECKED: 'Documents checked', SUBMITTED: 'Submitted',
  ISSUED: 'Issued', DELIVERED: 'Delivered', ON_HOLD: 'On hold'
};
const serviceNames: Record<string, string> = {
  POLICE_CERT: 'Police certificate', APOSTILLE: 'Apostille', FINGERPRINT: 'Fingerprinting'
};
const fmt = (date: string | null) => date
  ? new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  : '—';
const todayHeadline = new Date(`${TODAY}T00:00:00`).toLocaleDateString('en-GB', {
  weekday: 'long', day: '2-digit', month: 'long', year: 'numeric'
}).toUpperCase();

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, { headers: { 'Content-Type': 'application/json' }, ...init });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Something went wrong');
  return body as T;
}

export default function App() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [selectedRefs, setSelectedRefs] = useState<string[]>([]);
  const selectionInitialized = useRef(false);
  const [stage, setStage] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [actor, setActor] = useState('Operations Team');
  const [tab, setTab] = useState<'orders' | 'tracking'>('orders');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [expanded, setExpanded] = useState<number | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [candidateSearch, setCandidateSearch] = useState('');
  const [trackRef, setTrackRef] = useState('');
  const [trackEmail, setTrackEmail] = useState('');
  const [customerResult, setCustomerResult] = useState<any>(null);
  const [customerError, setCustomerError] = useState('');

  const load = async () => {
    try {
      const [loadedOrders, loadedRecommendations] = await Promise.all([
        request<Order[]>('/orders'),
        request<Recommendation[]>('/recommendations')
      ]);
      setOrders(loadedOrders);
      setRecommendations(loadedRecommendations);
      setSelectedRefs(current => {
        const eligible = new Set(loadedRecommendations.map(order => order.reference));
        const retained = current.filter(reference => eligible.has(reference)).slice(0, DAILY_CAPACITY);
        if (!selectionInitialized.current) {
          selectionInitialized.current = true;
          return loadedRecommendations.slice(0, DAILY_CAPACITY).map(order => order.reference);
        }
        const fill = loadedRecommendations
          .filter(order => !retained.includes(order.reference))
          .slice(0, DAILY_CAPACITY - retained.length)
          .map(order => order.reference);
        return [...retained, ...fill];
      });
    } catch (cause) {
      setError((cause as Error).message);
    }
  };

  useEffect(() => { void load(); }, []);

  const filteredOrders = useMemo(
    () => orders.filter(order =>
      (stage === 'ALL' || order.stage === stage) &&
      (status === 'ALL' || order.status === status)
    ),
    [orders, stage, status]
  );
  const selectedOrders = useMemo(
    () => selectedRefs.map(reference => recommendations.find(order => order.reference === reference))
      .filter((order): order is Recommendation => order !== undefined),
    [selectedRefs, recommendations]
  );
  const alternatives = useMemo(() => {
    const query = candidateSearch.trim().toLowerCase();
    return recommendations.filter(order =>
      !selectedRefs.includes(order.reference) &&
      (!query || `${order.reference} ${order.customerName} ${serviceNames[order.service] ?? order.service}`.toLowerCase().includes(query))
    );
  }, [candidateSearch, recommendations, selectedRefs]);
  const metrics = {
    open: orders.filter(order => order.stage !== 'DELIVERED').length,
    late: orders.filter(order => order.late).length,
    risk: orders.filter(order => order.atRisk).length,
    delivered: orders.filter(order => order.stage === 'DELIVERED').length
  };
  const pickedLate = selectedOrders.filter(order => order.late).length;
  const pickedRisk = selectedOrders.filter(order => order.atRisk).length;

  const togglePick = (reference: string) => {
    setError('');
    setSelectedRefs(current => {
      if (current.includes(reference)) return current.filter(item => item !== reference);
      if (current.length >= DAILY_CAPACITY) {
        setError(`Your daily capacity is ${DAILY_CAPACITY}. Remove a pick before adding another.`);
        return current;
      }
      return [...current, reference];
    });
  };

  const resetPicks = () => {
    setSelectedRefs(recommendations.slice(0, DAILY_CAPACITY).map(order => order.reference));
    setError('');
  };

  const mutate = async (id: number, action: 'advance' | 'hold' | 'resume') => {
    setError('');
    setSuccess('');
    if (!actor.trim()) {
      setError('Enter the name of the person making this change.');
      return;
    }
    const body: { actor: string; reason?: string } = { actor: actor.trim() };
    if (action === 'hold') {
      const reason = window.prompt('Why is this order being put on hold?');
      if (reason === null) return;
      if (!reason.trim()) {
        setError('A hold reason is required.');
        return;
      }
      body.reason = reason.trim();
    }
    setBusy(true);
    try {
      await request(`/orders/${id}/${action}`, { method: 'POST', body: JSON.stringify(body) });
      setSuccess('Order updated and history recorded.');
      await load();
      if (expanded === id) await loadHistory(id, false);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const loadHistory = async (id: number, toggle = true) => {
    if (toggle && expanded === id) {
      setExpanded(null);
      return;
    }
    if (toggle) setExpanded(id);
    try {
      setHistory(await request<HistoryRow[]>(`/orders/${id}/history`));
    } catch (cause) {
      setError((cause as Error).message);
    }
  };

  const track = async (event: FormEvent) => {
    event.preventDefault();
    setCustomerError('');
    setCustomerResult(null);
    try {
      setCustomerResult(await request('/customer/track', {
        method: 'POST',
        body: JSON.stringify({ reference: trackRef, email: trackEmail })
      }));
    } catch (cause) {
      setCustomerError((cause as Error).message);
    }
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><FileCheck2 size={22} /></div>
          <div><b>papertrail</b><span>by globeia</span></div>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <button className={`nav-item ${tab === 'orders' ? 'active' : ''}`} onClick={() => setTab('orders')}>
          <LayoutDashboard size={18} /> Operations overview
        </button>
        <button className={`nav-item ${tab === 'tracking' ? 'active' : ''}`} onClick={() => setTab('tracking')}>
          <Search size={18} /> Customer tracking
        </button>
        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon"><LifeBuoy size={17} /></div>
            <b>Need a hand?</b>
            <p>Keep every application moving, one step at a time.</p>
          </div>
          <div className="profile">
            <div className="avatar">OT</div>
            <div><b>Operations team</b><span>PaperTrail workspace</span></div>
            <span className="online-dot" />
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="crumb">Workspace <span>/</span> {tab === 'orders' ? 'Operations overview' : 'Customer tracking'}</div>
          <div className="top-right">
            <span className="date-pill"><span className="live-dot" /> Demo date · {fmt(TODAY)}</span>
            <div className="avatar small">OT</div>
          </div>
        </header>

        {tab === 'orders' ? (
          <>
            <section className="welcome">
              <div>
                <div className="eyebrow">{todayHeadline}</div>
                <h1>Good morning, team</h1>
                <p>Here’s what’s happening across your document applications today.</p>
              </div>
              <div className="actor-input">
                <label htmlFor="actor">ACTION RECORDED AS</label>
                <input id="actor" value={actor} onChange={event => setActor(event.target.value)} placeholder="Your name" />
              </div>
            </section>

            <section className="metrics">
              <Metric icon={<PackageCheck />} label="Open orders" value={metrics.open} note="Still in progress" tone="blue" />
              <Metric icon={<Clock3 />} label="Late orders" value={metrics.late} note="Past their target date" tone="red" />
              <Metric icon={<Activity />} label="At risk" value={metrics.risk} note="Due within 2 working days" tone="amber" />
              <Metric icon={<CheckCircle2 />} label="Delivered" value={metrics.delivered} note="Successfully completed" tone="green" />
            </section>

            {error && <div className="alert error"><span>{error}</span><button onClick={() => setError('')}><X size={16} /></button></div>}
            {success && <div className="alert success">{success}<button onClick={() => setSuccess('')}><X size={16} /></button></div>}

            <section className="priority-card">
              <div className="priority-heading">
                <div className="worklist-icon"><ClipboardList size={19} /></div>
                <div>
                  <h2>Your 10-order focus list</h2>
                  <p>Start with the urgency ranking, then adjust for what you know on the ground.</p>
                </div>
                <div className="selection-count">{selectedRefs.length} <span>/ {DAILY_CAPACITY} picks</span></div>
              </div>
              <div className="pick-summary">
                <span><i className="summary-dot urgent" /> {pickedLate} late</span>
                <span><i className="summary-dot soon" /> {pickedRisk} due soon</span>
                <span><i className="summary-dot steady" /> {selectedOrders.length - pickedLate - pickedRisk} on track</span>
                <span className="candidate-total">from {recommendations.length} workable orders</span>
              </div>
              <div className="priority-list">
                {selectedOrders.map(order => {
                  const rank = recommendations.findIndex(item => item.reference === order.reference) + 1;
                  return (
                    <div className="priority-row chosen" key={order.reference}>
                      <span className={`rank rank-${order.late ? 'high' : order.atRisk ? 'mid' : 'low'}`}>{String(rank).padStart(2, '0')}</span>
                      <div className="priority-order">
                        <b>{order.reference}</b>
                        <span>{order.customerName} · {serviceNames[order.service]}</span>
                      </div>
                      <div className="priority-reason">{order.priorityReason}</div>
                      <span className={`status-badge ${order.late ? 'late' : order.atRisk ? 'risk' : 'normal'}`}>
                        {order.late ? 'Late' : order.atRisk ? 'At risk' : 'On track'}
                      </span>
                      <span className="priority-due">Due {fmt(order.dueDate)}</span>
                      <button className="pick-remove" aria-label={`Remove ${order.reference} from today's picks`} onClick={() => togglePick(order.reference)}>
                        <X size={15} />
                      </button>
                    </div>
                  );
                })}
                {selectedOrders.length === 0 && <div className="empty">No picks yet. Add an order from the alternatives below.</div>}
              </div>
              <div className="priority-foot">
                <span><ShieldCheck size={15} /> Orders on hold are excluded until the blocker is resolved.</span>
                <span>Rule-based ranking · overdue → near due → customer need-by → quick wins</span>
              </div>
              <details className="alternatives">
                <summary>
                  <span>Review alternatives <b>{recommendations.length - selectedRefs.length}</b></span>
                  <button className="reset-picks" onClick={event => { event.preventDefault(); resetPicks(); }}>Reset to recommended 10</button>
                </summary>
                <div className="alternatives-body">
                  <div className="alternatives-intro">
                    <div><b>Other workable orders</b><span>Swap a recommendation for an order you know needs attention.</span></div>
                    <label className="candidate-search">
                      <Search size={15} />
                      <input value={candidateSearch} onChange={event => setCandidateSearch(event.target.value)} placeholder="Find by name or reference" aria-label="Search alternative orders" />
                    </label>
                  </div>
                  {alternatives.length ? (
                    <div className="alternative-list">
                      {alternatives.map(order => {
                        const rank = recommendations.findIndex(item => item.reference === order.reference) + 1;
                        return (
                          <div className="alternative-row" key={order.reference}>
                            <span className="alternative-rank">#{rank}</span>
                            <div className="priority-order"><b>{order.reference}</b><span>{order.customerName} · {serviceNames[order.service]}</span></div>
                            <span className="priority-reason">{order.priorityReason}</span>
                            <span className={`status-badge ${order.late ? 'late' : order.atRisk ? 'risk' : 'normal'}`}>{order.late ? 'Late' : order.atRisk ? 'At risk' : 'On track'}</span>
                            <button className="add-pick" disabled={selectedRefs.length >= DAILY_CAPACITY} onClick={() => togglePick(order.reference)}>
                              {selectedRefs.length >= DAILY_CAPACITY ? 'Full' : '+ Add'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : <div className="empty">{candidateSearch ? 'No alternatives match your search.' : 'All workable orders are already selected.'}</div>}
                </div>
              </details>
            </section>

            <section className="orders-panel">
              <div className="panel-head">
                <div><h2>All orders <span className="count">{filteredOrders.length}</span></h2><p>Track progress and keep every application on schedule.</p></div>
                <div className="filters">
                  <label><span>STAGE</span><select value={stage} onChange={event => setStage(event.target.value)}>
                    <option value="ALL">All stages</option>{Object.entries(stageNames).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
                  </select></label>
                  <label><span>HEALTH</span><select value={status} onChange={event => setStatus(event.target.value)}>
                    <option value="ALL">All statuses</option><option value="LATE">Late</option><option value="AT_RISK">At risk</option><option value="ON_TRACK">On track</option><option value="DELIVERED">Delivered</option>
                  </select></label>
                </div>
              </div>
              <div className="table-wrap">
                <table><thead><tr><th>ORDER</th><th>SERVICE</th><th>CURRENT STAGE</th><th>DUE DATE</th><th>HEALTH</th><th className="right">ACTIONS</th></tr></thead>
                  <tbody>{filteredOrders.map(order => (
                    <Fragment key={order.id}>
                      <tr>
                        <td><b className="order-ref">{order.reference}</b><small>{order.customerName}</small></td>
                        <td>{serviceNames[order.service]}</td>
                        <td><span className="stage-dot"><i className={order.stage === 'ON_HOLD' ? 'hold-dot' : ''} />{order.stageLabel}</span></td>
                        <td><b>{fmt(order.dueDate)}</b>{order.neededBy && <small>Customer need: {fmt(order.neededBy)}</small>}</td>
                        <td><span className={`status-badge ${order.late ? 'late' : order.atRisk ? 'risk' : order.status === 'DELIVERED' ? 'delivered' : 'normal'}`}>
                          {order.late ? 'Late' : order.atRisk ? 'At risk' : order.status === 'DELIVERED' ? 'Delivered' : 'On track'}
                        </span>{order.dataWarning && <small className="warning-text">Data quality warning</small>}</td>
                        <td className="actions">
                          <button className="icon-btn" title="View history" aria-label={`View history for ${order.reference}`} onClick={() => void loadHistory(order.id)}><History size={16} /></button>
                          {order.stage === 'ON_HOLD'
                            ? <button className="action-btn resume" disabled={busy} onClick={() => void mutate(order.id, 'resume')}><PlayCircle size={14} /> Resume</button>
                            : order.stage !== 'DELIVERED'
                              ? <><button className="action-btn hold" disabled={busy} onClick={() => void mutate(order.id, 'hold')}><PauseCircle size={14} /> Hold</button>
                                <button className="action-btn advance" disabled={busy} onClick={() => void mutate(order.id, 'advance')}>Next <ArrowRight size={14} /></button></>
                              : <span className="done-label"><CheckCircle2 size={15} /> Complete</span>}
                        </td>
                      </tr>
                      {expanded === order.id && <tr className="history-row"><td colSpan={6}>
                        <div className="history-box"><b>Order history · {order.reference}</b>
                          {history.length ? history.map(entry => (
                            <div className="history-entry" key={entry.id}><span className="history-line" /><div>
                              <b>{entry.action.replaceAll('_', ' ')}</b>
                              <span>{entry.fromValue ? `${stageNames[entry.fromValue] ?? entry.fromValue} → ${stageNames[entry.toValue ?? ''] ?? entry.toValue}` : ''}{entry.note ? ` · ${entry.note}` : ''}</span>
                              <small>{entry.actor} · {new Date(entry.createdAt).toLocaleString()}</small>
                            </div></div>
                          )) : <p>No changes have been recorded in this app yet.</p>}
                        </div>
                      </td></tr>}
                    </Fragment>
                  ))}</tbody>
                </table>
                {filteredOrders.length === 0 && <div className="empty">No orders match these filters.</div>}
              </div>
              <div className="table-foot"><span>Showing {filteredOrders.length} of {orders.length} orders</span><span>Due dates use working days (Mon–Fri), public holidays not excluded.</span></div>
            </section>
          </>
        ) : (
          <section className="tracking-page">
            <div className="tracking-hero">
              <div className="tracking-icon"><Search size={24} /></div>
              <div className="eyebrow">YOUR APPLICATION, MADE CLEAR</div>
              <h1>Track your document</h1>
              <p>Enter the order reference and email address used when you applied.</p>
            </div>
            <form className="tracking-form" onSubmit={track}>
              <label>ORDER REFERENCE<input value={trackRef} onChange={event => setTrackRef(event.target.value)} placeholder="e.g. PT-1001" required /></label>
              <label>EMAIL ADDRESS<input type="email" value={trackEmail} onChange={event => setTrackEmail(event.target.value)} placeholder="you@example.com" required /></label>
              <button className="primary-btn" type="submit">Find my order <ArrowUpRight size={17} /></button>
              {customerError && <div className="customer-error">{customerError}</div>}
            </form>
            {customerResult && <div className="customer-card">
              <div className="customer-card-top"><div><span className="eyebrow">APPLICATION STATUS</span><h2>{customerResult.reference}</h2><p>{serviceNames[customerResult.service]}</p></div>
                <span className={`status-badge ${customerResult.late ? 'late' : customerResult.atRisk ? 'risk' : 'normal'}`}>
                  {customerResult.late ? 'Taking longer than planned' : customerResult.atRisk ? 'Due soon' : 'In progress'}
                </span>
              </div>
              <div className="customer-stage"><div className="customer-stage-icon"><FileText size={22} /></div><div>
                <span>CURRENT STAGE</span><h3>{customerResult.stageLabel}</h3><p>{customerResult.customerMessage}</p>
              </div></div>
              <div className="customer-due"><span>Estimated target date</span><b>{fmt(customerResult.dueDate)}</b></div>
              <div className="privacy-note"><ShieldCheck size={16} /> Your tracking view only shows information relevant to your application. Internal notes and staff activity are kept private.</div>
            </div>}
          </section>
        )}
        <footer className="footer"><span>© 2027 PaperTrail · A Globeia concept</span><span>Made to make every document journey clearer.</span></footer>
      </main>
    </div>
  );
}

function Metric({ icon, label, value, note, tone }: { icon: ReactNode; label: string; value: number; note: string; tone: string }) {
  return <div className="metric-card"><div className={`metric-icon ${tone}`}>{icon}</div><div><span>{label}</span><strong>{value}</strong><small>{note}</small></div></div>;
}
