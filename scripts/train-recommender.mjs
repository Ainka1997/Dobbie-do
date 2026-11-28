// Trains the "reschedule recommender" from the historical task dataset.
//   npm run train            (reads data/todo-dataset.csv → writes src/lib/recommend/model.json)
//
// Two logistic-regression models, using only features the app knows about a task:
//   - priority (Urgent / High / Medium / Low)
//   - repeat type (None / Daily / Weekly / Bi-weekly / Monthly)
//   - lead time (days between creating the task and its due date)
// Targets:
//   - shift: was the task rescheduled? → "how deferrable are tasks like this"
//   - delay: was it finished after its deadline? → "risk of slipping anyway"
// Category, task wording and weekday were checked and carry no signal in this dataset, so they're not used.
import { readFileSync, writeFileSync } from 'node:fs';

const SRC = process.argv[2] ?? 'data/todo-dataset.csv';
const OUT = 'src/lib/recommend/model.json';

// ---------- load ----------
const text = readFileSync(SRC, 'utf8').replace(/^﻿/, '');
const [head, ...lines] = text.trim().split(/\r?\n/);
const H = head.split(',').map((h) => h.trim());
const rows = lines.map((l) => Object.fromEntries(l.split(',').map((v, i) => [H[i], v.trim()])));

const PRIORITIES = ['Urgent', 'High', 'Medium', 'Low'];
const REPEATS = ['None', 'Daily', 'Weekly', 'Bi-weekly', 'Monthly'];
const FEATURES = ['bias', 'urgent', 'high', 'low', 'daily', 'weekly', 'biweekly', 'monthly', 'lead', 'lead2'];

/** Same feature layout as src/lib/recommend/index.ts → features(). */
function features(priority, repeat, leadDays) {
  const lead = Math.min(Math.max(leadDays, 0), 30) / 10;
  return [1, +(priority === 'Urgent'), +(priority === 'High'), +(priority === 'Low'),
    +(repeat === 'Daily'), +(repeat === 'Weekly'), +(repeat === 'Bi-weekly'), +(repeat === 'Monthly'), lead, lead * lead];
}

const data = rows
  .filter((r) => PRIORITIES.includes(r.Priority) && REPEATS.includes(r['Repeated Task']))
  .map((r) => ({
    x: features(r.Priority, r['Repeated Task'], Number(r.allocated_lead_days)),
    shift: Number(r.is_shifted),
    delay: Number(r.is_delayed),
    priority: r.Priority,
    shiftDays: Number(r.shift_days),
  }));
console.log(`Loaded ${data.length} of ${rows.length} rows`);

// ---------- deterministic split ----------
let seed = 42;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const shuffled = data.map((d) => [rand(), d]).sort((a, b) => a[0] - b[0]).map(([, d]) => d);
const cut = Math.floor(shuffled.length * 0.8);
const train = shuffled.slice(0, cut);
const test = shuffled.slice(cut);

// ---------- logistic regression (batch gradient descent + small L2) ----------
const sigmoid = (z) => 1 / (1 + Math.exp(-z));
const dot = (w, x) => w.reduce((s, wi, i) => s + wi * x[i], 0);

function fit(set, target, { lr = 0.5, epochs = 4000, l2 = 1e-3 } = {}) {
  const w = new Array(FEATURES.length).fill(0);
  for (let e = 0; e < epochs; e++) {
    const g = new Array(w.length).fill(0);
    for (const d of set) {
      const err = sigmoid(dot(w, d.x)) - d[target];
      for (let i = 0; i < w.length; i++) g[i] += err * d.x[i];
    }
    for (let i = 0; i < w.length; i++) w[i] -= lr * (g[i] / set.length + (i ? l2 * w[i] : 0));
  }
  return w;
}

function auc(set, target, score) {
  const s = set.map((d) => [score(d), d[target]]).sort((a, b) => a[0] - b[0]);
  let rank = 0, pos = 0, sumRanks = 0;
  for (let i = 0; i < s.length; ) {
    let j = i;
    while (j < s.length && s[j][0] === s[i][0]) j++;
    const avg = (i + j + 1) / 2; // average rank for ties
    for (let k = i; k < j; k++) if (s[k][1]) { pos++; sumRanks += avg; }
    rank = j; i = j;
  }
  const neg = s.length - pos;
  return (sumRanks - (pos * (pos + 1)) / 2) / (pos * neg);
}
const logLoss = (set, target, p) =>
  -set.reduce((s, d) => { const q = Math.min(1 - 1e-9, Math.max(1e-9, p(d))); return s + (d[target] ? Math.log(q) : Math.log(1 - q)); }, 0) / set.length;

const report = {};
const models = {};
for (const target of ['shift', 'delay']) {
  const w = fit(train, target);
  const base = train.reduce((s, d) => s + d[target], 0) / train.length;
  const p = (d) => sigmoid(dot(w, d.x));
  const priorityOnly = (d) => ({ Urgent: 0, High: 1, Medium: 2, Low: 3 })[d.priority];
  report[target] = {
    baseRate: +base.toFixed(3),
    testAUC: +auc(test, target, p).toFixed(3),
    testAUC_priorityOnly: +auc(test, target, priorityOnly).toFixed(3),
    testLogLoss: +logLoss(test, target, p).toFixed(3),
    testLogLoss_baseRate: +logLoss(test, target, () => base).toFixed(3),
  };
  // final model on all data
  models[target] = fit(data, target).map((v) => +v.toFixed(4));
}

// typical reschedule distance per priority (used to pick how far ahead to suggest)
const avgShiftDays = Object.fromEntries(
  PRIORITIES.map((p) => {
    const s = data.filter((d) => d.priority === p && d.shift);
    return [p, +(s.reduce((a, d) => a + d.shiftDays, 0) / Math.max(1, s.length)).toFixed(1)];
  })
);

const model = {
  version: 1,
  trainedOn: { rows: data.length, source: SRC.split(/[\\/]/).pop(), at: new Date().toISOString().slice(0, 10) },
  features: FEATURES,
  shift: models.shift,
  delay: models.delay,
  avgShiftDays,
  metrics: report,
};
writeFileSync(OUT, JSON.stringify(model, null, 2) + '\n');
console.log(JSON.stringify({ metrics: report, avgShiftDays }, null, 2));
console.log(`Wrote ${OUT}`);
