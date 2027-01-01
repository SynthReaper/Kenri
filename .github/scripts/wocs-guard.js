// .github/scripts/wocs-guard.js
// Runs from the BASE branch (pull_request_target / workflow_run). Never checks out or executes PR code.
const fs = require('fs');
const path = require('path');

const WRITE = new Set(['admin', 'maintain', 'write']);
const ONE_OF = ['type/', 'area/', 'difficulty/'];
const LEVEL_BY_DIFFICULTY = {
  'difficulty/beginner': 'level 1',
  'difficulty/intermediate': 'level 2',
  'difficulty/advanced': 'level 3',
};
const SWOC_BY_DIFFICULTY = {
  'difficulty/beginner': 'easy',
  'difficulty/intermediate': 'medium',
  'difficulty/advanced': 'hard',
};

module.exports = async ({ github, context, core, prNumber, coiPath }) => {
  const { owner, repo } = context.repo;
  const { data: pr } = await github.rest.pulls.get({ owner, repo, pull_number: prNumber });
  const author = pr.user.login;
  const failures = [];

  const setStatus = (state, description) =>
    github.rest.repos.createCommitStatus({
      owner,
      repo,
      sha: pr.head.sha,
      context: 'wocs-guard',
      state,
      description: description.slice(0, 140),
    });

  // Bot PRs (release-please, dependabot, renovate) are not scored and have no issue.
  if (pr.user.type === 'Bot') {
    await setStatus('success', 'Bot PR: exempt');
    return [];
  }

  const permCache = new Map();
  const isMaintainer = async (login) => {
    if (!permCache.has(login)) {
      try {
        const { data } = await github.rest.repos.getCollaboratorPermissionLevel({
          owner,
          repo,
          username: login,
        });
        permCache.set(login, WRITE.has(data.permission));
      } catch {
        permCache.set(login, false);
      }
    }
    return permCache.get(login);
  };

  // 1. Human merge only.
  if (pr.auto_merge) {
    failures.push('Auto-merge is enabled; WOCS-scored PRs must be merged by a human maintainer.');
  }

  // 2. Linked issue(s).
  const closing = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)\b/gi;
  const withoutFences = (pr.body || '').replace(/```[\s\S]*?```/g, ' ');
  const visibleBody = withoutFences.replace(/<!--[\s\S]*?(?:-->|$)/g, ' ');
  const issueNumbers = [...new Set([...visibleBody.matchAll(closing)].map((m) => Number(m[1])))];
  if (issueNumbers.length === 0) {
    failures.push('Link the issue this PR resolves with "Closes #N".');
  }
  const prLabels = (pr.labels || []).map((label) => label.name);
  const levels = prLabels.filter((label) => /^(beginner|intermediate|advanced|level[\s_-]*[123])$/i.test(label));
  const swocDiffs = prLabels.filter((label) => /^(easy|medium|hard)$/i.test(label));
  const hasWocs = prLabels.some((label) => /^wocs$/i.test(label)) || levels.length > 0;
  const hasSwoc = prLabels.some((label) => /^swoc27$/i.test(label)) || swocDiffs.length > 0;
  const scoringLabels = hasWocs || hasSwoc;
  if (hasWocs && (!prLabels.includes('wocs') || levels.length !== 1 || !Object.values(LEVEL_BY_DIFFICULTY).includes(levels[0]))) {
    failures.push('For WOCS scoring, apply wocs and exactly one of level 1, level 2 or level 3 to the PR.');
  }
  if (hasSwoc && (!prLabels.includes('SWoC27') || swocDiffs.length !== 1 || !Object.values(SWOC_BY_DIFFICULTY).includes(swocDiffs[0]))) {
    failures.push('For SWoC27 scoring, apply SWoC27 and exactly one of easy, medium or hard to the PR.');
  }
  if (scoringLabels && issueNumbers.length !== 1) {
    failures.push('A scored PR must close exactly one assigned issue.');
  }

  // 3. Honest labels: exactly one type/area/difficulty; difficulty applied by a maintainer who is not the PR author.
  for (const number of issueNumbers) {
    const { data: issue } = await github.rest.issues.get({ owner, repo, issue_number: number });
    if (issue.pull_request) {
      failures.push(`#${number} is a PR, not an issue.`);
      continue;
    }
    if (issue.state && issue.state !== 'open') {
      failures.push(`#${number} is ${issue.state}, not open.`);
      continue;
    }
    const names = issue.labels.map((l) => (typeof l === 'string' ? l : l.name));
    for (const prefix of ONE_OF) {
      const n = names.filter((x) => x.startsWith(prefix)).length;
      if (n !== 1) failures.push(`#${number} needs exactly one "${prefix}*" label (found ${n}).`);
    }
    const difficulty = names.find((x) => x.startsWith('difficulty/'));
    if (scoringLabels && issueNumbers.length === 1) {
      if (hasWocs) {
        const expected = LEVEL_BY_DIFFICULTY[difficulty];
        if (!expected || levels[0] !== expected) {
          failures.push(`PR level must match the linked issue's difficulty (${expected || 'unset'}).`);
        }
      }
      if (hasSwoc) {
        const expectedSwoc = SWOC_BY_DIFFICULTY[difficulty];
        if (!expectedSwoc || swocDiffs[0] !== expectedSwoc) {
          failures.push(`PR SWoC27 difficulty must match the linked issue's difficulty (${expectedSwoc || 'unset'}).`);
        }
      }
      if (!issue.assignees?.some(({ login }) => login.toLowerCase() === author.toLowerCase())) {
        failures.push('The linked issue must be assigned to the scored PR author.');
      }
    }
    if (difficulty) {
      const events = await github.paginate(github.rest.issues.listEvents, {
        owner,
        repo,
        issue_number: number,
        per_page: 100,
      });
      const applied = events.filter((e) => e.event === 'labeled' && e.label && e.label.name === difficulty).pop();
      const actor = applied && applied.actor ? applied.actor.login : null;
      if (!actor || actor === author || !(await isMaintainer(actor))) {
        failures.push(`#${number}: "${difficulty}" must be applied by a maintainer other than the PR author.`);
      }
    }
  }

  // 4. Conflict of interest: two independent approvals on the latest commit.
  const resolvedCoiPath = coiPath || path.join(process.cwd(), '.github', 'coi.json');
  const coi = JSON.parse(fs.readFileSync(resolvedCoiPath, 'utf8')).handles.map((h) => h.toLowerCase());
  const needsTwo = coi.includes(author.toLowerCase());
  if (scoringLabels && (needsTwo || await isMaintainer(author))) {
    failures.push('Maintainer and conflict-of-interest PRs are ineligible for WOCS scoring.');
  }
  const reviews = await github.paginate(github.rest.pulls.listReviews, {
    owner,
    repo,
    pull_number: prNumber,
    per_page: 100,
  });
  const latest = new Map();
  for (const r of reviews) {
    // A later plain comment must not erase an earlier approval.
    if (r.user && ['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(r.state)) {
      latest.set(r.user.login, r);
    }
  }
  let approvals = 0;
  for (const [login, r] of latest) {
    if (r.state === 'APPROVED' && r.commit_id === pr.head.sha && login !== author && (await isMaintainer(login))) {
      approvals += 1;
    }
  }
  if (needsTwo && approvals < 2) {
    failures.push(`Author is on the conflict-of-interest list: 2 independent maintainer approvals needed (have ${approvals}).`);
  }

  // 5. Publish as the single required commit status.
  await setStatus(failures.length ? 'failure' : 'success', failures[0] || 'All WOCS checks passed');
  if (core && core.summary) {
    await core.summary.addHeading('WOCS guard').addList(failures.length ? failures : ['All checks passed']).write();
  }
  return failures;
};
