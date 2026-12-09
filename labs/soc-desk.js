'use strict';

const byId = id => document.getElementById(id);
const key = 'archive.soc-desk.v1';
const dispositions = ['New', 'In review', 'Confirmed', 'Benign'];
const checks = ['signal', 'context', 'decision'];
const checkLabels = {
  signal: 'Review the event and detection rule',
  context: 'Compare supporting endpoint activity',
  decision: 'Record the evidence behind the disposition'
};
const incidentHost = 'WIN-IR-08';
const incidentSequence = ['auth', 'normal', 'group', 'service'];
const priorities = { High: 3, Medium: 2, Low: 1 };
const entries = {
  auth: {
    title: 'Repeated failed sign-ins', host: 'WIN-FIN-02', severity: 'High', source: 'Windows Security',
    event: 4625, rule: '100001', mapping: 'T1110.001',
    summary: 'Multiple failed sign-ins occurred for a training account in a short window. Establish whether that activity is expected before classifying it.',
    observed: '8 failed sign-ins in 95 seconds', context: 'No success event in the exercise window'
  },
  registry: {
    title: 'Startup setting modified', host: 'WIN-OPS-07', severity: 'Medium', source: 'Sysmon',
    event: 13, rule: '100007', mapping: 'T1547.001',
    summary: 'A Windows startup setting was modified. Review the deployment schedule and available change records.',
    observed: 'Startup configuration change recorded', context: 'No approved change is recorded in the sample'
  },
  service: {
    title: 'Unexpected service registration', host: 'WIN-LAB-03', severity: 'High', source: 'Windows System',
    event: 7045, rule: '100010', mapping: 'T1569.002',
    summary: 'A new service was registered on a training workstation. Verify it against approved software and service inventory.',
    observed: 'Service name: InventoryAssist', context: 'Service name absent from the sample inventory'
  },
  group: {
    title: 'Local admin membership changed', host: 'WIN-OPS-04', severity: 'Medium', source: 'Windows Security',
    event: 4732, rule: 'LAB-04', mapping: null,
    summary: 'An account was added to a local administrative group. Validate the change ticket and review the intended duration.',
    observed: 'Training account added to Administrators', context: 'Sample ticket describes temporary support access'
  },
  audit: {
    title: 'Audit policy change observed', host: 'WIN-LAB-01', severity: 'Low', source: 'Windows Security',
    event: 4719, rule: 'LAB-05', mapping: null,
    summary: 'An audit policy change was logged near a maintenance window. Compare the new settings with the approved policy.',
    observed: 'Audit policy change recorded', context: 'Maintenance window exists in synthetic change log'
  },
  normal: {
    title: 'Routine process start', host: 'WIN-FIN-02', severity: null, source: 'Sysmon',
    event: 1, rule: null, mapping: null,
    summary: 'A routine process start was observed and did not match an exercise rule.',
    observed: 'Signed example inventory process started', context: 'No detection matched'
  }
};
const initialRecords = [
  ['auth','08:44','New'], ['registry','08:31','In review'], ['normal','08:23','New'],
  ['service','08:19','New'], ['group','08:12','Benign'], ['audit','08:03','Confirmed']
];
const makeSample = () => ({
  next: 7, records: [...initialRecords].reverse().map(([kind, time, status], i) => ({
    id: i + 1, kind, time, status, note: kind === 'group' ? 'Reviewed the synthetic support-access ticket.' :
      kind === 'audit' ? 'Confirmed expected policy change against the synthetic change log.' : ''
  }))
});

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (data && Array.isArray(data.records) && data.records.length <= 150 &&
        Number.isSafeInteger(data.next) && data.next > 0 &&
        data.records.every(r => r && Object.hasOwn(entries, r.kind) &&
          Number.isSafeInteger(r.id) && r.id > 0 && r.id < data.next &&
          typeof r.time === 'string' && /^\d{2}:\d{2}$/.test(r.time) &&
          dispositions.includes(r.status) && typeof r.note === 'string' && r.note.length <= 500 &&
          (r.incident === undefined || (Number.isSafeInteger(r.incident) && r.incident > 0 && r.incident <= r.id)) &&
          (r.checks === undefined || (Array.isArray(r.checks) && r.checks.length <= checks.length &&
            r.checks.every(item => checks.includes(item)))) &&
          (r.history === undefined || (Array.isArray(r.history) && r.history.length <= 30 &&
            r.history.every(change => change && dispositions.includes(change.from) && dispositions.includes(change.to) &&
              typeof change.note === 'string' && change.note.length <= 500 &&
              typeof change.time === 'string' && /^\d{2}:\d{2}$/.test(change.time))))) &&
        new Set(data.records.map(r => r.id)).size === data.records.length) return data;
  } catch { /* An unavailable storage layer does not prevent demo use. */ }
  return makeSample();
}
let data = load();
let selected = data.records.findLast(r => entries[r.kind].rule)?.id ?? null;
let mode = 0;
let toastTimer;
const stations = ['newest first', 'highest severity'];

function persist() {
  try { localStorage.setItem(key, JSON.stringify(data)); return true; }
  catch { return false; }
}
function notify(message) {
  byId('announcement').textContent = message;
  const toast = byId('toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3500);
}
function node(tag, value, className) {
  const item = document.createElement(tag);
  if (value !== undefined) item.textContent = value;
  if (className) item.className = className;
  return item;
}
function caseId(id) { return 'SOC-' + String(id).padStart(3, '0'); }
function signal(r) {
  return r.incident === undefined ? entries[r.kind] : { ...entries[r.kind], host: incidentHost };
}
function readChecks() {
  return [...document.querySelectorAll('.checks input:checked')].map(input => input.value);
}
function relatedRecords(record) {
  const host = signal(record).host;
  return data.records.filter(r => r.id !== record.id && signal(r).host === host &&
    (record.incident === undefined || r.incident === record.incident)).sort((a, b) => a.id - b.id);
}
function selectAlert(id) {
  if (selected === id) { byId('detail-title').focus(); return; }
  if (!discardDraft()) return;
  selected = id;
  renderQueue();
  renderDetail();
  byId('detail-title').focus();
}
function listAlerts() { return data.records.filter(r => signal(r).rule); }
function matches(r) {
  const a = signal(r);
  const query = byId('search').value.trim().toLowerCase();
  return (!byId('severity').value || a.severity === byId('severity').value) &&
    (!byId('status-filter').value || r.status === byId('status-filter').value) &&
    (caseId(r.id) + ' ' + a.title + ' ' + a.host + ' ' + a.rule + ' ' + (a.mapping ?? '')).toLowerCase().includes(query);
}
function renderMetrics() {
  const alerts = listAlerts();
  const open = alerts.filter(r => r.status === 'New' || r.status === 'In review');
  byId('total-open').textContent = open.length;
  byId('total-high').textContent = open.filter(r => signal(r).severity === 'High').length;
  byId('total-events').textContent = data.records.length;
  byId('total-reviewed').textContent = alerts.length - open.length;
}
function renderQueue() {
  const all = listAlerts();
  const visible = all.filter(matches).sort((a,b) =>
    (mode ? priorities[signal(b).severity] - priorities[signal(a).severity] : 0) || b.id - a.id);
  byId('results-count').textContent = visible.length + ' of ' + all.length + ' alerts';
  byId('order').textContent = 'Sort: ' + stations[mode];
  const queue = byId('alerts');
  queue.replaceChildren();
  if (!visible.length) queue.append(node('li', 'No alerts match your filters.', 'empty'));
  visible.forEach(r => {
    const a = signal(r);
    const li = node('li');
    const button = node('button');
    button.type = 'button';
    button.dataset.alert = r.id;
    button.setAttribute('aria-controls', 'detail-content');
    button.setAttribute('aria-pressed', String(selected === r.id));
    const main = node('span', undefined, 'alert-main');
    main.append(node('strong', a.title), node('small', caseId(r.id) + ' · ' + a.host));
    const side = node('span', undefined, 'alert-side');
    const badge = node('span', a.severity, 'severity');
    badge.dataset.severity = a.severity;
    side.append(badge, node('small', r.status));
    button.append(main, side);
    li.append(button);
    queue.append(li);
  });
}
function timeline(target, rows) {
  target.replaceChildren();
  rows.forEach(([timestamp, title, description]) => {
    const item = node('li');
    const time = node('time', timestamp);
    time.dateTime = timestamp;
    item.append(time, node('strong', title), node('p', description));
    target.append(item);
  });
}
function renderDetail() {
  const r = data.records.find(record => record.id === selected);
  byId('detail-content').hidden = !r;
  byId('detail-empty').hidden = !!r;
  const badge = byId('detail-badge');
  badge.hidden = !r;
  const title = byId('detail-title');
  if (!r) { title.textContent = 'Alert details'; return; }
  const a = signal(r);
  title.textContent = a.title;
  badge.textContent = a.severity;
  badge.dataset.severity = a.severity;
  byId('detail-summary').textContent = a.summary;
  const meta = byId('detail-meta');
  meta.replaceChildren();
  [[ 'Alert', caseId(r.id) ], [ 'Endpoint', a.host ], [ 'Status', r.status ],
   [ 'Source', a.source ], [ 'Rule ID', a.rule ], [ 'ATT&CK', a.mapping ?? 'Not mapped' ]].forEach(([label,value]) => {
    const box = node('div'); box.append(node('dt', label),node('dd', value)); meta.append(box);
  });
  timeline(byId('evidence'), [
    [r.time, 'Endpoint signal', a.observed],
    [r.time, 'Context check', a.context],
    [r.time, 'Detection matched', 'Rule ' + a.rule + ' · event ' + a.event]
  ]);
  byId('raw').textContent = JSON.stringify({
    synthetic: true, alert_id: caseId(r.id), time_utc: r.time, endpoint: a.host, provider: a.source,
    event_id: a.event, observation: a.observed, rule_id: a.rule, severity: a.severity
  }, null, 2);
  const related = byId('related-events');
  related.replaceChildren();
  for (const event of relatedRecords(r)) {
    const item = node('li');
    const evidence = signal(event);
    item.append(node('small', event.time + ' UTC · ' + evidence.source));
    if (evidence.rule) {
      const button = node('button', evidence.title + ' · ' + caseId(event.id));
      button.type = 'button';
      button.addEventListener('click', () => selectAlert(event.id));
      item.append(button);
    } else {
      item.append(node('strong', evidence.title));
    }
    related.append(item);
  }
  if (!related.children.length) related.append(node('li', 'No other activity on this endpoint.', 'empty'));
  const history = r.history ?? [];
  timeline(byId('history'), history.toReversed().map(change =>
    [change.time, change.from === change.to ? change.to + ' · evidence updated' : change.from + ' → ' + change.to, change.note]));
  if (!history.length) byId('history').append(node('li', 'No analyst edits recorded yet.', 'empty'));
  document.querySelectorAll('.checks input').forEach(input => {
    input.checked = (r.checks ?? []).includes(input.value);
  });
  byId('decision').value = r.status;
  byId('note').value = r.note;
}
function renderTelemetry() {
  timeline(byId('event-list'), [...data.records].sort((a,b) => b.id-a.id).slice(0,5).map(r => {
    const a = signal(r);
    return [r.time, a.title, a.host + ' · Event ' + a.event + ' · ' + (a.rule ? 'Rule matched' : 'No matching rule')];
  }));
}
function render() { renderMetrics(); renderQueue(); renderDetail(); renderTelemetry(); }

byId('alerts').addEventListener('click', event => {
  const button = event.target.closest('button[data-alert]');
  if (!button) return;
  selectAlert(Number(button.dataset.alert));
});
function discardDraft() {
  const r = data.records.find(record => record.id === selected);
  return !r || (r.note === byId('note').value && r.status === byId('decision').value &&
    JSON.stringify(r.checks ?? []) === JSON.stringify(readChecks())) ||
    window.confirm('Discard the unsaved triage changes?');
}
function clearFilters() {
  ['search','severity','status-filter'].forEach(id => { byId(id).value = ''; });
}
function utcTime(offsetMinutes = 0) {
  return new Date(Date.now() + offsetMinutes * 60000).toISOString().slice(11, 16);
}

['search','severity','status-filter'].forEach(id => byId(id).addEventListener(id === 'search' ? 'input' : 'change', renderQueue));
byId('order').addEventListener('click', () => { mode = 1 - mode; renderQueue(); });
byId('pivot-host').addEventListener('click', () => {
  const record = data.records.find(item => item.id === selected);
  if (!record) return;
  clearFilters();
  byId('search').value = signal(record).host;
  renderQueue();
  byId('search').focus();
});
function replay(kinds, incident = false) {
  if (data.records.length + kinds.length > 150) { notify('Workspace limit reached. Export your data or reset to replay again.'); return; }
  const createsAlert = kinds.some(kind => entries[kind].rule);
  if (createsAlert && !discardDraft()) return;
  const incidentId = data.next;
  const records = kinds.map((kind, index) => ({
    id: data.next++, kind, time: utcTime(index - kinds.length + 1), status: 'New', note: '',
    ...(incident ? { incident: incidentId } : {})
  }));
  data.records.push(...records);
  const saved = persist();
  if (createsAlert) {
    selected = records.findLast(record => signal(record).rule).id;
    clearFilters();
    if (incident) byId('search').value = incidentHost;
    renderDetail();
  }
  renderMetrics(); renderQueue(); renderTelemetry();
  const message = incident ? 'Incident replayed: 3 alerts and 1 supporting event.' :
    createsAlert ? caseId(selected) + ' added to the queue.' : 'Event recorded. No rule matched.';
  notify(message + (saved ? '' : ' Browser storage unavailable; this change is session-only.'));
}
byId('run').addEventListener('click', () => {
  const kind = byId('scenario').value;
  if (Object.hasOwn(entries, kind)) replay([kind]);
});
byId('run-incident').addEventListener('click', () => replay(incidentSequence, true));
byId('save').addEventListener('click', () => {
  const r = data.records.find(record => record.id === selected);
  if (!r || !dispositions.includes(byId('decision').value)) return;
  const nextStatus = byId('decision').value;
  const nextNote = byId('note').value.trim();
  const nextChecks = readChecks();
  if (r.status === nextStatus && r.note === nextNote &&
      JSON.stringify(r.checks ?? []) === JSON.stringify(nextChecks)) {
    notify('No triage changes to save.');
    return;
  }
  r.history = [...(r.history ?? []), { from:r.status, to:nextStatus, note:nextNote, time:utcTime() }].slice(-30);
  r.status = nextStatus;
  r.note = nextNote;
  r.checks = nextChecks;
  const saved = persist();
  render();
  notify((saved ? 'Triage saved for ' : 'Triage updated for this session: ') + caseId(r.id) + '.');
});
byId('export').addEventListener('click', () => {
  const payload = { synthetic: true, exported_at: new Date().toISOString(), alerts: listAlerts().map(r => ({
    id: caseId(r.id), data: signal(r), time_utc: r.time, disposition: r.status, analyst_note: r.note,
    incident_id: r.incident ?? null, completed_checks: r.checks ?? [], decision_history: r.history ?? []
  })), unmatched_events: data.records.filter(r => !signal(r).rule).map(r => ({
    title: signal(r).title, endpoint: signal(r).host, event_id: signal(r).event, time_utc: r.time
  })) };
  download(JSON.stringify(payload, null, 2), 'application/json', 'mini-soc-synthetic-workspace.json');
  notify('Workspace export prepared.');
});
function download(content, type, filename) {
  const object = URL.createObjectURL(new Blob([content], { type }));
  const link = node('a'); link.href = object; link.download = filename;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(object), 1500);
}
byId('export-case').addEventListener('click', () => {
  const record = data.records.find(item => item.id === selected);
  if (!record) return;
  const a = signal(record);
  const activity = relatedRecords(record).map(r =>
    '- ' + r.time + ' UTC · ' + signal(r).title + (signal(r).rule ? ' · ' + caseId(r.id) : ''));
  const report = [
    '# ' + caseId(record.id) + ' · ' + a.title, '', 'Synthetic training case',
    '', '- Endpoint: ' + a.host, '- Severity: ' + a.severity, '- Disposition: ' + record.status,
    '- Event: ' + a.source + ' ' + a.event, '- Rule: ' + a.rule, '- ATT&CK: ' + (a.mapping ?? 'Unmapped'),
    '', '## Evidence', '', a.observed, '', a.context, '', '## Related endpoint activity', '',
    ...(activity.length ? activity : ['No related events in this synthetic workspace.']),
    '', '## Analyst checklist', '', ...checks.map(item =>
      '- [' + ((record.checks ?? []).includes(item) ? 'x' : ' ') + '] ' + checkLabels[item]),
    '', '## Saved analyst note', '', record.note || 'No analyst note yet.', ''
  ].join('\n');
  download(report, 'text/markdown;charset=utf-8', caseId(record.id) + '-handoff.md');
  notify('Handoff prepared from saved triage.');
});
const resetDialog = byId('reset-dialog');
byId('reset').addEventListener('click', () => resetDialog.showModal());
byId('reset-cancel').addEventListener('click', () => resetDialog.close());
byId('reset-confirm').addEventListener('click', () => {
  data = makeSample(); selected = data.records.findLast(r => entries[r.kind].rule)?.id ?? null; mode = 0;
  clearFilters();
  const saved = persist();
  render(); resetDialog.close(); notify(saved ? 'Sample workspace reset.' : 'Sample workspace reset for this session.');
});
render();
