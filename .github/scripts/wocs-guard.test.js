const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const guard = require('./wocs-guard.js');

const COI_PATH = path.join(__dirname, '..', 'coi.json');

function makeMock({
  author = 'contributor1',
  userType = 'User',
  autoMerge = null,
  body = 'Closes #12',
  labels = [],
  headSha = 'sha-latest',
  issues = {},
  events = {},
  reviews = [],
  perms = { maintainer1: 'write', maintainer2: 'admin', SynthReaper: 'admin', contributor1: 'read' },
} = {}) {
  const statuses = [];
  const github = {
    rest: {
      pulls: {
        get: async () => ({
          data: {
            user: { login: author, type: userType },
            auto_merge: autoMerge,
            body,
            labels: labels.map((name) => ({ name })),
            head: { sha: headSha },
          },
        }),
        listReviews: { _type: 'reviews' },
      },
      issues: {
        get: async ({ issue_number }) => ({ data: issues[issue_number] }),
        listEvents: { _type: 'events' },
      },
      repos: {
        getCollaboratorPermissionLevel: async ({ username }) => ({
          data: { permission: perms[username] || 'none' },
        }),
        createCommitStatus: async (payload) => {
          statuses.push(payload);
        },
      },
    },
    paginate: async (fn, params) => {
      if (fn._type === 'events') return events[params.issue_number] || [];
      if (fn._type === 'reviews') return reviews;
      return [];
    },
  };
  const core = {
    summary: {
      addHeading() { return this; },
      addList() { return this; },
      write: async () => {},
    },
  };
  const context = { repo: { owner: 'SynthReaper', repo: 'Kenri' } };
  return { github, context, core, statuses };
}

const validIssue = {
  labels: [{ name: 'type/feature' }, { name: 'area/engine' }, { name: 'difficulty/intermediate' }],
  assignees: [{ login: 'contributor1' }],
};
const validEvents = [
  { event: 'labeled', label: { name: 'difficulty/intermediate' }, actor: { login: 'maintainer1' } },
];

test('1. Bot PR is exempt and succeeds', async () => {
  const m = makeMock({ author: 'dependabot[bot]', userType: 'Bot' });
  const failures = await guard({ ...m, prNumber: 1, coiPath: COI_PATH });
  assert.equal(failures.length, 0);
  assert.equal(m.statuses[0].state, 'success');
});

test('2. Valid contributor PR passes', async () => {
  const m = makeMock({ issues: { 12: validIssue }, events: { 12: validEvents } });
  const failures = await guard({ ...m, prNumber: 2, coiPath: COI_PATH });
  assert.deepEqual(failures, []);
  assert.equal(m.statuses[0].state, 'success');
});

test('3. Auto-merge enabled fails', async () => {
  const m = makeMock({ autoMerge: { enabled_by: {} }, issues: { 12: validIssue }, events: { 12: validEvents } });
  const failures = await guard({ ...m, prNumber: 3, coiPath: COI_PATH });
  assert.ok(failures.some((f) => f.includes('Auto-merge')));
  assert.equal(m.statuses[0].state, 'failure');
});

test('4. Missing Closes #N fails', async () => {
  const m = makeMock({ body: 'Fixes nothing' });
  const failures = await guard({ ...m, prNumber: 4, coiPath: COI_PATH });
  assert.ok(failures.some((f) => f.includes('Closes #N')));
});

test('a scored PR ignores closing references inside the template comment', async () => {
  const m = makeMock({
    body: 'Closes #12\n<!--\nExample: Closes #123\n-->',
    labels: ['wocs', 'level 2'],
    issues: { 12: validIssue },
    events: { 12: validEvents },
  });
  assert.deepEqual(await guard({ ...m, prNumber: 4, coiPath: COI_PATH }), []);
});

test('5. Linking a PR instead of an issue fails', async () => {
  const m = makeMock({ issues: { 12: { ...validIssue, pull_request: {} } } });
  const failures = await guard({ ...m, prNumber: 5, coiPath: COI_PATH });
  assert.ok(failures.some((f) => f.includes('is a PR')));
});

test('6. Missing difficulty label fails', async () => {
  const m = makeMock({
    issues: { 12: { labels: [{ name: 'type/bug' }, { name: 'area/web' }] } },
  });
  const failures = await guard({ ...m, prNumber: 6, coiPath: COI_PATH });
  assert.ok(failures.some((f) => f.includes('difficulty/*')));
});

test('7. Difficulty label applied by PR author fails', async () => {
  const m = makeMock({
    author: 'maintainer1',
    issues: { 12: validIssue },
    events: { 12: validEvents },
    reviews: [
      { user: { login: 'SynthReaper' }, state: 'APPROVED', commit_id: 'sha-latest' },
      { user: { login: 'maintainer2' }, state: 'APPROVED', commit_id: 'sha-latest' },
    ],
  });
  const failures = await guard({ ...m, prNumber: 7, coiPath: COI_PATH });
  assert.ok(failures.some((f) => f.includes('maintainer other than the PR author')));
});

test('8. COI author with only 1 approval fails', async () => {
  const m = makeMock({
    author: 'SynthReaper',
    issues: { 12: validIssue },
    events: { 12: validEvents },
    reviews: [{ user: { login: 'maintainer1' }, state: 'APPROVED', commit_id: 'sha-latest' }],
  });
  const failures = await guard({ ...m, prNumber: 8, coiPath: COI_PATH });
  assert.ok(failures.some((f) => f.includes('2 independent maintainer approvals')));
});

test('9. COI author with 2 approvals on latest commit passes even after plain comment', async () => {
  const m = makeMock({
    author: 'SynthReaper',
    issues: { 12: validIssue },
    events: { 12: validEvents },
    reviews: [
      { user: { login: 'maintainer1' }, state: 'APPROVED', commit_id: 'sha-latest' },
      { user: { login: 'maintainer1' }, state: 'COMMENTED', commit_id: 'sha-latest' },
      { user: { login: 'maintainer2' }, state: 'APPROVED', commit_id: 'sha-latest' },
    ],
  });
  const failures = await guard({ ...m, prNumber: 9, coiPath: COI_PATH });
  assert.deepEqual(failures, []);
});

test('10. Stale commit approval does not count for COI author', async () => {
  const m = makeMock({
    author: 'SynthReaper',
    issues: { 12: validIssue },
    events: { 12: validEvents },
    reviews: [
      { user: { login: 'maintainer1' }, state: 'APPROVED', commit_id: 'sha-old' },
      { user: { login: 'maintainer2' }, state: 'APPROVED', commit_id: 'sha-latest' },
    ],
  });
  const failures = await guard({ ...m, prNumber: 10, coiPath: COI_PATH });
  assert.ok(failures.some((f) => f.includes('2 independent maintainer approvals')));
});

for (const [labels, issue, expected] of [
  [['wocs', 'level 2'], validIssue, undefined],
  [['wocs', 'Intermediate'], validIssue, 'exactly one'],
  [['WOCS', 'level 2'], validIssue, 'exactly one'],
  [['wocs', 'level 2', 'level 3'], validIssue, 'exactly one'],
  [['wocs', 'level 1'], validIssue, 'must match'],
  [['wocs', 'level 2'], { ...validIssue, assignees: [] }, 'must be assigned'],
]) {
  test(`WOCS scoring: ${labels.join(', ')} (${expected || 'valid'})`, async () => {
    const m = makeMock({ labels, issues: { 12: issue }, events: { 12: validEvents } });
    const failures = await guard({ ...m, prNumber: 11, coiPath: COI_PATH });
    if (expected) assert.ok(failures.some((failure) => failure.includes(expected)));
    else assert.deepEqual(failures, []);
  });
}
