// SLIM-J short form (18 items, one per dimension), 7-point scale as in the main survey.
export const slimItems = [
  ['slim01', 'SLIM-01', 'Perseverance'],
  ['slim05', 'SLIM-05', 'Effort'],
  ['slim11', 'SLIM-11', 'Career Progress'],
  ['slim15', 'SLIM-15', 'Career Contingencies'],
  ['slim19', 'SLIM-19', 'Personal Enrichment'],
  ['slim21', 'SLIM-21', 'Self-Actualization'],
  ['slim26', 'SLIM-26', 'Self-Expression (Abilities)'],
  ['slim30', 'SLIM-30', 'Self-Expression (Individuality)'],
  ['slim34', 'SLIM-34', 'Self-Image'],
  ['slim37', 'SLIM-37', 'Self-Gratification (Satisfaction)'],
  ['slim42', 'SLIM-42', 'Self-Gratification (Enjoyment)'],
  ['slim48', 'SLIM-48', 'Re-creation'],
  ['slim51', 'SLIM-51', 'Financial Return'],
  ['slim54', 'SLIM-54', 'Group Attraction'],
  ['slim59', 'SLIM-59', 'Group Accomplishment'],
  ['slim63', 'SLIM-63', 'Group Maintenance'],
  ['slim65', 'SLIM-65', 'Unique Ethos'],
  ['slim69', 'SLIM-69', 'Identity'],
];
export const slimColumns = slimItems.map(([column]) => column);
const cohortPattern = /^[a-zA-Z0-9_-]{1,64}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validateSlim(data) {
  if (!data || typeof data !== 'object' || data.consent !== true || data.website) throw new Error('invalid');
  if (typeof data.id !== 'string' || !uuidPattern.test(data.id)) throw new Error('invalid');
  if (typeof data.cohort !== 'string' || !cohortPattern.test(data.cohort)) throw new Error('invalid');
  let activity = data.activity ?? null;
  if (activity !== null) {
    if (typeof activity !== 'string') throw new Error('invalid');
    activity = activity.normalize('NFC').trim();
    if ([...activity].length > 40 || /[\u0000-\u001f\u007f-\u009f]/.test(activity)) throw new Error('invalid');
    if (activity === '') activity = null;
  }
  if (!data.answers || typeof data.answers !== 'object') throw new Error('invalid');
  const values = slimItems.map(([, id]) => {
    const v = data.answers[id];
    if (!Number.isInteger(v) || v < 1 || v > 7) throw new Error('invalid');
    return v;
  });
  const total = values.reduce((a, b) => a + b, 0);
  return [data.id, data.cohort, activity, total, ...values];
}

export const slimInsertSql = `INSERT INTO slim_j_responses (id,cohort,activity,total,${slimColumns.join(',')}) VALUES (${Array(4 + slimColumns.length).fill('?').join(',')}) ON CONFLICT(id) DO NOTHING`;

export function slimStats(rows) {
  const scores = rows.map(r => r.total).sort((a, b) => a - b), n = scores.length;
  const mean = n ? scores.reduce((a, b) => a + b, 0) / n : null;
  const sd = n > 1 ? Math.sqrt(scores.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : null;
  // Bins of 9 points: 18-26, 27-35, ..., 117-125, plus 126 folded into the last bin.
  const histogram = Array(12).fill(0);
  for (const s of scores) histogram[Math.min(11, Math.floor((s - 18) / 9))]++;
  const items = slimItems.map(([column, id, factor]) => ({ id, factor, mean: n ? rows.reduce((a, r) => a + r[column], 0) / n : null }));
  const activities = {};
  for (const r of rows) { const key = r.activity || '（未記入）'; activities[key] = (activities[key] || 0) + 1; }
  return {
    n, mean, sd,
    median: n ? (scores[Math.floor((n - 1) / 2)] + scores[Math.floor(n / 2)]) / 2 : null,
    histogram, items,
    activities: Object.entries(activities).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja')).map(([label, count]) => ({ label, count })),
  };
}

// Prevent spreadsheet formula execution from free-text cells.
export const csvCell = v => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
};
