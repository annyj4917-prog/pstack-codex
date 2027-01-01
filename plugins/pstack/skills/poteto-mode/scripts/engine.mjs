// watch-pr/cli.ts
import { setTimeout as delay } from "node:timers/promises";

// bootstrap.ts
import { createRequire } from "node:module";
var require2 = createRequire(import.meta.url);
function ensureDependenciesInstalled() {
  return require2("./commander.cjs");
}
async function loadCommander() {
  return ensureDependenciesInstalled();
}

// watch-pr/deadline.ts
var DeadlineExceeded = class extends Error {
  constructor() {
    super("watch deadline reached");
    this.name = "DeadlineExceeded";
  }
};
var WatchDeadline = class {
  constructor(timeout, now) {
    this.now = now;
    this.expiresAt = timeout > 0 ? now() + timeout : Infinity;
  }
  expiresAt;
  remaining() {
    return Math.max(0, this.expiresAt - this.now());
  }
};

// watch-pr/query-error.ts
var GRAPHQL_REFUSAL = "GitHub GraphQL is not available from Claude Code sessions";
var WatcherQueryError = class extends Error {
  failure;
  constructor(failure) {
    super(failure.detail);
    this.name = "WatcherQueryError";
    this.failure = failure;
  }
};
function raw(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
function missing(path, value) {
  throw new WatcherQueryError({
    kind: "missing-field",
    retryable: true,
    detail: value === void 0 ? `missing ${path}` : `invalid ${path}: ${raw(value)}`,
    ...value === void 0 ? {} : { rawValue: raw(value) }
  });
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function record(value, path) {
  if (!isRecord(value)) missing(path, value);
  return value;
}
function list(value, path) {
  if (!Array.isArray(value)) missing(path, value);
  return value;
}
function string(value, path) {
  if (typeof value !== "string") missing(path, value);
  return value;
}
function optionalString(value, path) {
  return value === null ? null : string(value, path);
}

// watch-pr/types.ts
function nonEmpty(items) {
  return items.length === 0 ? null : [items[0], ...items.slice(1)];
}
function parsePrNumber(value, label = "PR number") {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0)
    throw new Error(`${label} must be a positive integer`);
  return value;
}

// watch-pr/landing.ts
function invalid(detail) {
  throw new WatcherQueryError({
    kind: "missing-field",
    retryable: true,
    detail
  });
}
function object(value, label) {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    invalid(`${label} must be an object`);
  return value;
}
function nonEmptyText(value, label) {
  if (typeof value !== "string" || value.length === 0)
    invalid(`${label} must be a non-empty string`);
  return value;
}
var nullableText = (value, label) => value === null ? null : nonEmptyText(value, label);
function baseRefTargetOid(value) {
  if (value === null) return null;
  const baseRef = object(value, "baseRef");
  if (baseRef.target === null) return null;
  const target = object(baseRef.target, "baseRef.target");
  return nullableText(target.oid, "baseRef.target.oid");
}
function oneOf(value, values, label) {
  for (const candidate of values) if (candidate === value) return candidate;
  return invalid(`missing or invalid ${label}`);
}
function flag(value, label) {
  if (typeof value !== "boolean") invalid(`missing ${label}`);
  return value;
}
function parseContext(value) {
  const fields = object(value, "PR context");
  const owner = nonEmptyText(fields.owner, "owner");
  const repo = nonEmptyText(fields.repo, "repo");
  if (!/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo))
    invalid("owner and repo must be individual repository names");
  return { owner, repo, number: parsePrNumber(fields.number) };
}
function parseLandingRevision(value) {
  const fields = object(value, "landing revision");
  return {
    context: parseContext(fields.context),
    headRefOid: nonEmptyText(fields.headRefOid, "headRefOid"),
    baseRefName: nonEmptyText(fields.baseRefName, "baseRefName"),
    baseRefOid: nonEmptyText(fields.baseRefOid, "baseRefOid")
  };
}
function landingRevision(source) {
  const { context, headRefOid, baseRefName, baseRefOid } = source;
  return { context, headRefOid, baseRefName, baseRefOid };
}
function sameLandingRevision(a, b) {
  return a.context.owner.toLowerCase() === b.context.owner.toLowerCase() && a.context.repo.toLowerCase() === b.context.repo.toLowerCase() && a.context.number === b.context.number && a.headRefOid === b.headRefOid && a.baseRefName === b.baseRefName && a.baseRefOid === b.baseRefOid;
}

// watch-pr/workflow-runs.ts
var STARTUP_FAILURE = "startup_failure";
var KNOWN_COMPLETED_CONCLUSIONS = /* @__PURE__ */ new Set([
  "success",
  "neutral",
  "skipped",
  "action_required",
  "failure",
  STARTUP_FAILURE,
  "timed_out",
  "cancelled",
  "stale"
]);
function positiveInteger(value, path) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0)
    return missing(path, value);
  return value;
}
function optionalPositiveInteger(value, path, fallback) {
  return value === void 0 ? fallback : positiveInteger(value, path);
}
function isoDate(value, path) {
  const text = string(value, path);
  if (!Number.isFinite(Date.parse(text))) missing(path, text);
  return text;
}
function optionalIsoDate(value, path) {
  return value === void 0 || value === null ? null : isoDate(value, path);
}
function workflowDisplayName(run2) {
  for (const candidate of [run2.name, run2.display_title, run2.path])
    if (typeof candidate === "string" && candidate.trim() !== "")
      return candidate.trim();
  return missing("workflow run.name", run2.name);
}
function parseWorkflowRun(run2) {
  const createdAt = isoDate(run2.created_at, "workflow run.created_at");
  const status = string(run2.status, "workflow run.status").toLowerCase();
  const conclusion = optionalString(run2.conclusion, "workflow run.conclusion")?.toLowerCase() ?? null;
  return {
    id: positiveInteger(run2.id, "workflow run.id"),
    workflowId: positiveInteger(run2.workflow_id, "workflow run.workflow_id"),
    checkSuiteId: positiveInteger(
      run2.check_suite_id,
      "workflow run.check_suite_id"
    ),
    event: string(run2.event, "workflow run.event").toLowerCase(),
    headSha: string(run2.head_sha, "workflow run.head_sha"),
    status,
    conclusion,
    createdAt,
    runAttempt: optionalPositiveInteger(
      run2.run_attempt,
      "workflow run.run_attempt",
      1
    ),
    runStartedAt: optionalIsoDate(
      run2.run_started_at,
      "workflow run.run_started_at"
    ),
    updatedAt: optionalIsoDate(run2.updated_at, "workflow run.updated_at"),
    name: workflowDisplayName(run2),
    path: typeof run2.path === "string" ? run2.path : "",
    link: typeof run2.html_url === "string" ? run2.html_url : typeof run2.url === "string" ? run2.url : ""
  };
}
function runOrderTime(run2) {
  const created = Date.parse(run2.createdAt);
  if (run2.runAttempt <= 1) return created;
  if (run2.runStartedAt !== null)
    return Math.max(created, Date.parse(run2.runStartedAt));
  if (run2.updatedAt !== null)
    return Math.max(created, Date.parse(run2.updatedAt));
  return created;
}
var sameSecondBucket = (run2) => run2.runAttempt > 1 && !(run2.status === "completed" && run2.conclusion === "cancelled") ? 1 : 0;
function compareRuns(left, right) {
  const timeDiff = runOrderTime(left) - runOrderTime(right);
  if (timeDiff !== 0) return timeDiff;
  const bucketDiff = sameSecondBucket(left) - sameSecondBucket(right);
  return bucketDiff !== 0 ? bucketDiff : left.id - right.id;
}
function runIdentity(run2) {
  return `${run2.workflowId}:${run2.event}:${run2.headSha}`;
}
function canSupersede(candidate) {
  return candidate.status !== "completed" || candidate.conclusion === "success" || candidate.conclusion === STARTUP_FAILURE;
}
function ownCorrelatedSuites(ownedSuiteIds, runs, target) {
  const identity = runIdentity(target);
  for (const run2 of runs)
    if (runIdentity(run2) === identity) ownedSuiteIds.add(run2.checkSuiteId);
}
function parseWorkflowRunPages(pages, head) {
  if (!Array.isArray(pages) || pages.length === 0)
    missing("workflow run pages", pages);
  const runs = [];
  for (const page of pages) {
    const rows = record(page, "workflow_runs").workflow_runs;
    for (const value of list(rows, "workflow_runs")) {
      const run2 = parseWorkflowRun(record(value, "workflow run"));
      if (run2.headSha !== head)
        missing(
          "workflow run.head_sha must match the queried head",
          run2.headSha
        );
      runs.push(run2);
    }
  }
  return runs;
}
function headRunStates(headRuns) {
  const runs = headRuns.toSorted(compareRuns);
  const replaced = /* @__PURE__ */ new Set();
  const unfinished = /* @__PURE__ */ new Set();
  const attempts = /* @__PURE__ */ new Map();
  runs.forEach((run2, index) => {
    attempts.set(run2.id, run2.runAttempt);
    const later = runs.slice(index + 1).filter((candidate) => runIdentity(candidate) === runIdentity(run2));
    if (later.some(
      (candidate) => candidate.status === "completed" && canSupersede(candidate)
    ))
      replaced.add(run2.id);
    else if ([run2, ...later].some((candidate) => candidate.status !== "completed"))
      unfinished.add(run2.id);
  });
  return { replaced, unfinished, attempts };
}
function agentSuiteIds(headRuns) {
  return new Set(
    headRuns.filter((run2) => run2.path.startsWith("dynamic/agents/")).map((run2) => run2.checkSuiteId)
  );
}
var UNLISTED_RUN_GRACE_MS = 12e4;
function resolveWorkflowRunChecks(headRuns, suites, now) {
  const startupSuites = /* @__PURE__ */ new Map();
  for (const suite of suites.startupFailureSuites) {
    if (suite.latestCheckRunsCount === null)
      missing("check suite.latest_check_runs_count", suite.rawRunsCount);
    if (suite.id === null) missing("check suite.id", suite.rawId);
    startupSuites.set(suite.id, suite.rawUpdatedAt);
  }
  const runs = [];
  for (const run2 of headRuns) {
    if (!suites.actionsSuites.has(run2.checkSuiteId)) continue;
    if (run2.status === "completed") {
      if (run2.conclusion === null)
        missing("workflow run.conclusion of a completed run", run2.conclusion);
      if (!KNOWN_COMPLETED_CONCLUSIONS.has(run2.conclusion))
        missing("workflow run.conclusion", run2.conclusion);
    }
    runs.push(run2);
  }
  const checks = [];
  const ownedSuiteIds = /* @__PURE__ */ new Set();
  const matchedSuiteIds = new Set(runs.map((run2) => run2.checkSuiteId));
  for (const [suiteId, rawUpdatedAt] of startupSuites) {
    if (matchedSuiteIds.has(suiteId)) continue;
    const updatedAt = isoDate(rawUpdatedAt, "check suite.updated_at");
    if (now - Date.parse(updatedAt) <= UNLISTED_RUN_GRACE_MS)
      missing("workflow runs for failed check suite", suiteId);
    ownedSuiteIds.add(suiteId);
    checks.push({
      source: "check-suites",
      name: "GitHub Actions check suite",
      kind: "failed",
      reportedState: STARTUP_FAILURE.toUpperCase(),
      description: "failed to start; GitHub does not list its workflow run, so a later run may have replaced it",
      link: "",
      workflow: ""
    });
  }
  runs.sort(compareRuns);
  const latest = /* @__PURE__ */ new Map();
  for (const run2 of runs) {
    const identity = runIdentity(run2);
    if (!latest.has(identity) || canSupersede(run2)) latest.set(identity, run2);
  }
  for (const run2 of latest.values()) {
    const details = {
      source: "check-suites",
      name: `${run2.name} workflow`,
      description: "",
      link: run2.link,
      workflow: run2.name
    };
    if (canSupersede(run2)) ownCorrelatedSuites(ownedSuiteIds, runs, run2);
    if (run2.status !== "completed") {
      checks.push({
        ...details,
        kind: "pending",
        reportedState: run2.status.toUpperCase(),
        description: "has not finished"
      });
      continue;
    }
    if (run2.conclusion !== STARTUP_FAILURE) continue;
    checks.push({
      ...details,
      kind: "failed",
      reportedState: run2.conclusion.toUpperCase(),
      description: `concluded ${run2.conclusion}`
    });
  }
  return { checks, ownedSuiteIds };
}
function mergeWorkflowRunChecks(suites, workflowResolution) {
  return {
    checks: [
      ...suites.entries.filter(
        (entry) => entry.suiteId === null || !workflowResolution.ownedSuiteIds.has(entry.suiteId)
      ).map((entry) => entry.check),
      ...workflowResolution.checks
    ],
    queuedWithoutRuns: suites.queuedWithoutRuns
  };
}

// watch-pr/check-suites.ts
var BETWEEN_JOBS_MS = 12e4;
function betweenJobsCheck(suite, pages, now) {
  if (!Array.isArray(pages)) missing("check run pages", pages);
  let finished = false;
  let unstarted = false;
  let newest = -Infinity;
  for (const page of pages) {
    if (!isRecord(page) || !Array.isArray(page.check_runs))
      missing("check_runs", page);
    for (const run2 of page.check_runs) {
      if (!isRecord(run2)) missing("check run", run2);
      const status = nonEmptyText(run2.status, "check run.status").toLowerCase();
      const done = status === "completed";
      finished ||= done;
      unstarted ||= !done && status !== "in_progress";
      const field = done ? "completed_at" : "started_at";
      const at2 = nonEmptyText(
        run2[field],
        `check run.${field} of ${done ? "a completed" : "an unfinished"} run`
      );
      const time = Date.parse(at2);
      if (!Number.isFinite(time)) missing(`check run.${field}`, at2);
      newest = Math.max(newest, time);
    }
  }
  if (!finished && !unstarted || now - newest > BETWEEN_JOBS_MS) return null;
  return {
    kind: "pending",
    source: "check-suites",
    name: "GitHub Actions check suite",
    reportedState: suite.status.toUpperCase(),
    description: "has not finished",
    link: "",
    workflow: ""
  };
}
function positiveInteger2(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
}
function nonNegativeInteger(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}
function classifySuite(state, app, zeroRuns, checksRead, expected) {
  const actions = app.slug === "github-actions";
  const details = {
    source: "check-suites",
    name: `${app.name} check suite`,
    link: "",
    workflow: ""
  };
  if ("status" in state) {
    if (!actions && !expected && (checksRead === "reported" || zeroRuns && app.slug !== null && state.status === "queued"))
      return "uncounted";
    return {
      ...details,
      kind: "pending",
      reportedState: state.status.toUpperCase(),
      description: "has not finished"
    };
  }
  const { conclusion } = state;
  if (["success", "neutral", "skipped"].includes(conclusion)) return null;
  if (checksRead === "reported" && conclusion !== "action_required")
    return null;
  const description = conclusion !== "action_required" ? `concluded ${conclusion}` : actions && zeroRuns ? "waits for maintainer approval to run; approve the workflows on the pull request" : `requires action; review the check details for ${app.name} on the pull request`;
  return {
    ...details,
    kind: "failed",
    reportedState: conclusion.toUpperCase(),
    description
  };
}
function parseSuiteRead(pages, head, checksRead, expectedApps = []) {
  if (!Array.isArray(pages)) missing("check suite pages", pages);
  if (pages.length === 0) missing("check suite pages", pages);
  const entries = [];
  const queuedWithoutRuns = [];
  const actionsSuites = /* @__PURE__ */ new Map();
  const startupFailureSuites = [];
  const runningActionsSuites = [];
  for (const page of pages) {
    if (!isRecord(page)) missing("check_suites", page);
    if (!("check_suites" in page)) missing("check_suites");
    const suites = page.check_suites;
    if (!Array.isArray(suites)) missing("check_suites", suites);
    for (const value of suites) {
      if (!isRecord(value)) missing("check suite", value);
      if (typeof value.head_sha !== "string")
        missing("check suite.head_sha", value.head_sha);
      if (value.head_sha !== head)
        missing(
          "check suite.head_sha must match the queried head",
          value.head_sha
        );
      const runs = nonNegativeInteger(value.latest_check_runs_count);
      const app = isRecord(value.app) ? value.app : {};
      const suiteApp = {
        name: typeof app.name === "string" ? app.name : "Unknown app",
        slug: typeof app.slug === "string" ? app.slug.toLowerCase() : null
      };
      const isActions = suiteApp.slug === "github-actions";
      const suiteId = positiveInteger2(value.id);
      if (checksRead === "reported") {
        if (runs === null)
          missing(
            "check suite.latest_check_runs_count",
            value.latest_check_runs_count
          );
        if (runs > 0) {
          if (isActions && suiteId !== null)
            actionsSuites.set(suiteId, {
              id: suiteId,
              latestCheckRunsCount: runs,
              conclusion: typeof value.conclusion === "string" ? value.conclusion.toLowerCase() : null
            });
          if (isActions && suiteId !== null && typeof value.status === "string" && value.status.toLowerCase() !== "completed")
            runningActionsSuites.push({
              id: suiteId,
              status: value.status.toLowerCase()
            });
          continue;
        }
      }
      const status = nonEmptyText(
        value.status,
        "check suite.status"
      ).toLowerCase();
      const conclusion = status === "completed" ? nonEmptyText(
        value.conclusion,
        "check suite.conclusion of a completed suite"
      ).toLowerCase() : null;
      const state = conclusion !== null ? { conclusion } : { status };
      if (isActions) {
        if (suiteId !== null && runs !== null)
          actionsSuites.set(suiteId, {
            id: suiteId,
            latestCheckRunsCount: runs,
            conclusion
          });
        if (conclusion === "startup_failure" && (runs === 0 || runs === null))
          startupFailureSuites.push({
            id: suiteId,
            rawId: value.id,
            latestCheckRunsCount: runs,
            rawRunsCount: value.latest_check_runs_count,
            rawUpdatedAt: value.updated_at
          });
      }
      const check = classifySuite(
        state,
        suiteApp,
        runs === 0,
        checksRead,
        suiteApp.slug !== null && expectedApps.includes(suiteApp.slug)
      );
      if (check === "uncounted") queuedWithoutRuns.push(suiteApp);
      else if (check !== null) entries.push({ suiteId, check });
    }
  }
  return {
    entries,
    queuedWithoutRuns,
    actionsSuites,
    startupFailureSuites,
    runningActionsSuites
  };
}
function suiteReadOf(parsed) {
  return {
    checks: parsed.entries.map((entry) => entry.check),
    queuedWithoutRuns: parsed.queuedWithoutRuns
  };
}
async function readUnsettledSuites(args) {
  const { slurp, workflowRunPages, head } = args;
  const repo = `repos/${args.context.owner}/${args.context.repo}`;
  const read = parseSuiteRead(
    await slurp(
      `${repo}/commits/${head}/check-suites?per_page=100`,
      "gh api check-suites"
    ),
    head,
    args.checksRead,
    args.expectedApps
  );
  const betweenJobs = [];
  for (const suite of read.runningActionsSuites) {
    const check = betweenJobsCheck(
      suite,
      await slurp(
        `${repo}/check-suites/${suite.id}/check-runs?filter=latest&per_page=100`
      ),
      args.now()
    );
    if (check !== null) betweenJobs.push({ suiteId: suite.id, check });
  }
  let headRuns = betweenJobs.length > 0 ? await workflowRunPages() : null;
  const agents = headRuns === null ? /* @__PURE__ */ new Set() : agentSuiteIds(headRuns);
  const parsed = {
    ...read,
    entries: [
      ...read.entries,
      ...betweenJobs.filter((entry) => !agents.has(entry.suiteId))
    ]
  };
  if (parsed.startupFailureSuites.length === 0) return suiteReadOf(parsed);
  headRuns ??= await workflowRunPages();
  return mergeWorkflowRunChecks(
    parsed,
    resolveWorkflowRunChecks(headRuns, parsed, args.now())
  );
}

// watch-pr/github.ts
import { spawn } from "node:child_process";
var REVIEW_THREADS_QUERY = "\nquery ReviewThreads($owner: String!, $repo: String!, $pr: Int!, $after: String) {\n  repository(owner: $owner, name: $repo) {\n    pullRequest(number: $pr) {\n      reviewThreads(first: 100, after: $after) {\n        pageInfo {\n          hasNextPage\n          endCursor\n        }\n        nodes {\n          id\n          isResolved\n          comments(first: 10) {\n            nodes {\n              body\n              createdAt\n              path\n              line\n              author { login }\n            }\n          }\n        }\n      }\n    }\n  }\n}\n";
var PR_COMMIT_STATUS_QUERY = "\nquery PrCommitStatuses($owner: String!, $repo: String!, $pr: Int!) {\n  repository(owner: $owner, name: $repo) {\n    pullRequest(number: $pr) {\n      commits(last: 50) {\n        nodes {\n          commit {\n            oid\n            statusCheckRollup {\n              state\n            }\n          }\n        }\n      }\n    }\n  }\n}\n";
var PR_FACTS_QUERY = `query PullRequestFacts($owner: String!, $repo: String!, $pr: Int!) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $pr) {
      mergeable
      mergeStateStatus
      reviewDecision
      headRefOid
      headRefName
      baseRefName
      baseRef { target { oid } }
      state
      mergedAt
      isDraft
    }
  }
}`;
var PR_CHECK_ROLLUP_QUERY = "\nquery PrCheckRollup($owner: String!, $repo: String!, $pr: Int!, $after: String) {\n  repository(owner: $owner, name: $repo) {\n    pullRequest(number: $pr) {\n      commits(last: 1) {\n        nodes {\n          commit {\n            statusCheckRollup {\n              contexts(first: 100, after: $after) {\n                pageInfo {\n                  hasNextPage\n                  endCursor\n                }\n                nodes {\n                  __typename\n                  ... on CheckRun {\n                    name\n                    status\n                    conclusion\n                    detailsUrl\n                    checkSuite {\n                      app {\n                        slug\n                      }\n                    }\n                  }\n                  ... on StatusContext {\n                    context\n                    state\n                    targetUrl\n                  }\n                }\n              }\n            }\n          }\n        }\n      }\n    }\n  }\n}\n";
var ChecksUnavailable = class extends WatcherQueryError {
  constructor(detail) {
    super({ kind: "checks-unavailable", retryable: true, detail });
    this.name = "ChecksUnavailable";
  }
};
var firstLine = (value) => value.trim().split(/\r?\n/, 1)[0]?.slice(0, 240) ?? "";
function run(argv, deadline) {
  if (deadline.remaining() === 0) return Promise.reject(new DeadlineExceeded());
  return new Promise((resolve, reject) => {
    const child = spawn(argv[0], argv.slice(1), {
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    let expired = false;
    let timer;
    const scheduleDeadline = () => {
      const seconds = deadline.remaining();
      if (!Number.isFinite(seconds)) return;
      if (seconds === 0) {
        expired = true;
        child.kill("SIGKILL");
      } else {
        timer = setTimeout(
          scheduleDeadline,
          Math.min(seconds * 1e3, 2147483647)
        );
      }
    };
    scheduleDeadline();
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(
        new WatcherQueryError({
          kind: "spawn-failed",
          retryable: false,
          detail: `could not run ${argv[0]}: ${error.message}`
        })
      );
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (expired) reject(new DeadlineExceeded());
      else resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}
function parseJson(text, label) {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new WatcherQueryError({
      kind: "json-parse",
      retryable: true,
      detail: `${label}: ${error instanceof Error ? error.message : String(error)}`
    });
  }
}
async function runJson(argv, deadline) {
  return commandJson(await run(argv, deadline), argv.join(" "));
}
function commandJson(result, label) {
  const refusal = result.stderr.split(/\r?\n/).find((line) => line.includes(GRAPHQL_REFUSAL));
  if (result.code !== 0 && refusal !== void 0)
    throw new WatcherQueryError({
      kind: "graphql-refused",
      retryable: false,
      detail: `This Claude Code session refuses GitHub GraphQL, which watch-pr and ship-pr read the PR through. ${refusal.trim().slice(0, 240)}`
    });
  if (result.code !== 0)
    throw new WatcherQueryError({
      kind: "command-exit",
      retryable: true,
      code: result.code,
      detail: firstLine(result.stderr) || `${label} exited ${result.code}`
    });
  return parseJson(result.stdout, label);
}
function raw2(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
function missing2(path, value) {
  throw new WatcherQueryError({
    kind: "missing-field",
    retryable: true,
    detail: value === void 0 ? `missing ${path}` : `invalid ${path}: ${raw2(value)}`,
    ...value === void 0 ? {} : { rawValue: raw2(value) }
  });
}
function advanceCursor(cursors, after, label) {
  if (cursors.has(after))
    missing2(`${label}.pageInfo.endCursor must advance`, after);
  cursors.add(after);
}
function isRecord2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function record2(value, path) {
  if (!isRecord2(value)) missing2(path, value);
  return value;
}
function list2(value, path) {
  if (!Array.isArray(value)) missing2(path, value);
  return value;
}
function at(value, path) {
  let current = value;
  for (const key of path) {
    const object2 = record2(current, path.join("."));
    if (!(key in object2)) missing2(path.join("."));
    current = object2[key];
  }
  return current;
}
function string2(value, path) {
  if (typeof value !== "string") missing2(path, value);
  return value;
}
var optionalString2 = (value, path) => value === null ? null : string2(value, path);
function enumValue(value, values, path) {
  if (typeof value === "string") {
    for (const candidate of values) if (candidate === value) return candidate;
  }
  return missing2(path, value);
}
var nullableEnum = (value, values, path) => value === null ? null : enumValue(value, values, path);
var MERGE_STATES = [
  "BEHIND",
  "BLOCKED",
  "CLEAN",
  "CONFLICTING",
  "DIRTY",
  "DRAFT",
  "HAS_HOOKS",
  "UNKNOWN",
  "UNSTABLE"
];
var ROLLUP_STATES = [
  "ERROR",
  "EXPECTED",
  "FAILURE",
  "PENDING",
  "SUCCESS"
];
var OPEN_PR_LIMIT = 300;
var REVIEW_DECISIONS = [
  "APPROVED",
  "CHANGES_REQUESTED",
  "REVIEW_REQUIRED"
];
var reviewDecision = (value) => nullableEnum(value, REVIEW_DECISIONS, "pull request.reviewDecision");
function parseRemote(value) {
  let normalized = value.trim();
  if (normalized.startsWith("git@github.com:"))
    normalized = `https://github.com/${normalized.slice(15)}`;
  if (normalized.startsWith("ssh://git@github.com/"))
    normalized = `https://github.com/${normalized.slice(21)}`;
  try {
    const url = new URL(normalized);
    const parts = url.pathname.replace(/\.git$/, "").split("/").filter(Boolean);
    if (url.protocol !== "https:" || url.hostname !== "github.com" || url.port || url.username || url.password || url.search || url.hash || parts.length !== 2)
      return null;
    return { owner: parts[0], repo: parts[1] };
  } catch {
    return null;
  }
}
function parsePrUrl(value) {
  try {
    const url = new URL(value);
    const parts = url.pathname.split("/").filter(Boolean);
    if (url.protocol !== "https:" || url.hostname !== "github.com" || url.port || url.username || url.password || url.search || url.hash || parts.length !== 4 || parts[2] !== "pull")
      throw new Error("not a canonical GitHub pull URL");
    return {
      owner: parts[0],
      repo: parts[1],
      number: parsePrNumber(Number(parts[3]))
    };
  } catch (error) {
    throw new WatcherQueryError({
      kind: "invalid-context-url",
      retryable: false,
      rawValue: value,
      detail: `could not infer owner/repo from PR URL: ${value} (${error instanceof Error ? error.message : String(error)})`
    });
  }
}
function checkDetails(value, nameKey) {
  return {
    name: string2(value[nameKey], nameKey),
    description: typeof value.description === "string" ? value.description : "",
    link: typeof value.link === "string" ? value.link : typeof value.detailsUrl === "string" ? value.detailsUrl : "",
    workflow: typeof value.workflow === "string" ? value.workflow : ""
  };
}
var IN_FLIGHT_STATES = /* @__PURE__ */ new Set([
  "EXPECTED",
  "REQUESTED",
  "WAITING",
  "QUEUED",
  "PENDING",
  "IN_PROGRESS"
]);
function parseFastCheck(value) {
  const object2 = record2(value, "check");
  const details = checkDetails(object2, "name");
  const state = string2(object2.state, "check.state").toUpperCase();
  const bucket = string2(object2.bucket, "check.bucket");
  if (state === "ACTION_REQUIRED") return gateOr("failed", details, state);
  if (bucket === "fail" || ["FAILURE", "ERROR"].includes(state))
    return { ...details, kind: "failed", reportedState: state };
  if (bucket === "pending" && IN_FLIGHT_STATES.has(state))
    return gateOr("pending", details, state);
  if (bucket === "pass")
    return { ...details, kind: "passed", reportedState: state };
  if (bucket === "skipping")
    return { ...details, kind: "skipped", reportedState: state };
  return { ...details, kind: "failed", reportedState: state };
}
function gateOr(kind, details, reportedState) {
  return details.name === "Code Review Gate" ? {
    ...details,
    kind: "code-review-gate",
    name: "Code Review Gate",
    reportedState
  } : { ...details, kind, reportedState };
}
function mapRollupNode(value) {
  const object2 = record2(value, "rollup node");
  const typename = object2.__typename;
  if (typename !== "CheckRun" && typename !== "StatusContext") return null;
  const details = checkDetails(
    object2,
    typename === "CheckRun" ? "name" : "context"
  );
  const link = typeof object2.targetUrl === "string" ? object2.targetUrl : details.link;
  if (typename === "CheckRun") {
    const status = typeof object2.status === "string" ? object2.status.toUpperCase() : "";
    const conclusion = typeof object2.conclusion === "string" ? object2.conclusion.toUpperCase() : "";
    if (status !== "COMPLETED")
      return gateOr("pending", { ...details, link }, "PENDING");
    if (conclusion === "SUCCESS")
      return { ...details, link, kind: "passed", reportedState: "SUCCESS" };
    if (conclusion === "NEUTRAL" || conclusion === "SKIPPED")
      return { ...details, link, kind: "skipped", reportedState: conclusion };
    if (conclusion === "ACTION_REQUIRED")
      return gateOr("failed", { ...details, link }, conclusion);
    const suite = typeof object2.checkSuite === "object" && object2.checkSuite !== null ? object2.checkSuite : null;
    const app = suite !== null && typeof suite.app === "object" && suite.app !== null ? suite.app : null;
    if (conclusion === "CANCELLED" && app?.slug === "github-actions")
      return { ...details, link, kind: "failed", reportedState: "CANCELLED" };
    return { ...details, link, kind: "failed", reportedState: "FAILURE" };
  }
  const state = typeof object2.state === "string" ? object2.state.toUpperCase() : "";
  if (state === "PENDING" || state === "EXPECTED")
    return gateOr("pending", { ...details, link }, "PENDING");
  return state === "SUCCESS" ? { ...details, link, kind: "passed", reportedState: state } : { ...details, link, kind: "failed", reportedState: state || "FAILURE" };
}
function parseComment(value) {
  const object2 = record2(value, "review comment");
  const author = object2.author === null ? null : record2(object2.author, "review comment.author");
  return {
    authorLogin: author === null ? null : optionalString2(author.login, "review comment.author.login"),
    body: string2(object2.body, "review comment.body"),
    path: optionalString2(object2.path, "review comment.path"),
    line: object2.line === null ? null : Number.isInteger(object2.line) ? Number(object2.line) : missing2("review comment.line", object2.line),
    createdAt: string2(object2.createdAt, "review comment.createdAt")
  };
}
function isBugbot(comment) {
  if (comment === null) return false;
  const author = (comment.authorLogin ?? "").toLowerCase();
  const body = comment.body.toLowerCase();
  return author.includes("bugbot") || author === "cursor" && [
    "bugbot",
    "cursor_automation_id",
    "agentic security review",
    "description start",
    "severity"
  ].some((token) => body.includes(token));
}
function passKey(comment) {
  if (comment === null) return null;
  for (const pattern of [
    /RUN_ID:\s*([a-zA-Z0-9_.:-]+)/,
    /CURSOR_AUTOMATION_ID:\s*([a-zA-Z0-9_.:-]+)/
  ]) {
    const match = pattern.exec(comment.body);
    if (match?.[1]) return match[1];
  }
  return null;
}
function parseReviewThreadPage(value) {
  const reviewThreads = record2(
    at(value, ["data", "repository", "pullRequest", "reviewThreads"]),
    "reviewThreads"
  );
  const nodes = list2(reviewThreads.nodes, "reviewThreads.nodes");
  const threads = [];
  for (const node of nodes) {
    const thread = record2(node, "review thread");
    if (typeof thread.isResolved !== "boolean")
      missing2("review thread.isResolved", thread.isResolved);
    const comments = list2(
      at(thread, ["comments", "nodes"]),
      "review thread.comments.nodes"
    );
    threads.push({
      id: string2(thread.id, "review thread.id"),
      firstComment: comments.length === 0 ? null : parseComment(comments[0]),
      resolved: thread.isResolved
    });
  }
  const page = record2(reviewThreads.pageInfo, "reviewThreads.pageInfo");
  if (typeof page.hasNextPage !== "boolean")
    missing2("reviewThreads.pageInfo.hasNextPage", page.hasNextPage);
  const cursor = optionalString2(
    page.endCursor,
    "reviewThreads.pageInfo.endCursor"
  );
  if (page.hasNextPage && !cursor)
    missing2("reviewThreads.pageInfo.endCursor", cursor);
  return { threads, endCursor: page.hasNextPage && cursor ? cursor : null };
}
function buildReviewThreads(threads) {
  const keys = /* @__PURE__ */ new Set();
  let keyless = false;
  for (const thread of threads) {
    if (!isBugbot(thread.firstComment)) continue;
    const key = passKey(thread.firstComment);
    if (key === null) keyless = true;
    else keys.add(key);
  }
  const passes = keys.size > 0 ? keys.size : keyless ? 1 : 0;
  return threads.filter((thread) => !thread.resolved).map(({ id, firstComment }) => ({
    id,
    firstComment,
    isBugbot: isBugbot(firstComment),
    bugbotReviewPasses: passes
  }));
}
function parsePullRequest(value, context) {
  const object2 = record2(value, "pull request");
  if (typeof object2.isDraft !== "boolean")
    missing2("pull request.isDraft", object2.isDraft);
  const facts = {
    context,
    mergeable: enumValue(
      object2.mergeable,
      ["MERGEABLE", "CONFLICTING", "UNKNOWN"],
      "pull request.mergeable"
    ),
    mergeStateStatus: enumValue(
      object2.mergeStateStatus,
      MERGE_STATES,
      "pull request.mergeStateStatus"
    ),
    reviewDecision: reviewDecision(object2.reviewDecision),
    headRefOid: optionalString2(object2.headRefOid, "pull request.headRefOid"),
    baseRefOid: baseRefTargetOid(object2.baseRef),
    headRefName: string2(object2.headRefName, "pull request.headRefName"),
    baseRefName: string2(object2.baseRefName, "pull request.baseRefName"),
    state: enumValue(
      object2.state,
      ["OPEN", "CLOSED", "MERGED"],
      "pull request.state"
    ),
    mergedAt: optionalString2(object2.mergedAt, "pull request.mergedAt"),
    isDraft: object2.isDraft
  };
  return facts.state === "OPEN" ? {
    ...facts,
    state: facts.state,
    headRefOid: nonEmptyText(facts.headRefOid, "headRefOid"),
    baseRefName: nonEmptyText(facts.baseRefName, "baseRefName"),
    baseRefOid: nonEmptyText(facts.baseRefOid, "baseRefOid")
  } : { ...facts, state: facts.state };
}
function graphqlArgs(query, context) {
  return [
    "gh",
    "api",
    "graphql",
    "-f",
    `query=${query}`,
    "-f",
    `owner=${context.owner}`,
    "-f",
    `repo=${context.repo}`,
    "-F",
    `pr=${context.number}`
  ];
}
var GhGitHubReader = class {
  constructor(deadline, now = Date.now) {
    this.deadline = deadline;
    this.now = now;
  }
  run(argv) {
    return run(argv, this.deadline);
  }
  runJson(argv) {
    return runJson(argv, this.deadline);
  }
  async originRepo() {
    const result = await this.run(["git", "remote", "get-url", "origin"]);
    return result.code === 0 ? parseRemote(result.stdout) : null;
  }
  async currentPr(pr) {
    const argv = ["gh", "pr", "view"];
    if (pr !== null) argv.push(String(pr));
    argv.push("--json", "number,url");
    const object2 = record2(await this.runJson(argv), "current PR");
    const parsed = parsePrUrl(string2(object2.url, "current PR.url"));
    return {
      ...parsed,
      number: pr ?? parsePrNumber(object2.number, "current PR.number")
    };
  }
  async graphql(query, context, after = null) {
    const argv = graphqlArgs(query, context);
    if (after !== null) argv.push("-f", `after=${after}`);
    const response = record2(await this.runJson(argv), "GraphQL response");
    if (response.errors !== void 0)
      missing2("GraphQL errors", response.errors);
    return record2(
      at(response, ["data", "repository", "pullRequest"]),
      "data.repository.pullRequest"
    );
  }
  async pullRequest(context) {
    return parsePullRequest(
      await this.graphql(PR_FACTS_QUERY, context),
      context
    );
  }
  async openPullRequests(repository) {
    const value = await this.runJson([
      "gh",
      "pr",
      "list",
      "--repo",
      `${repository.owner}/${repository.repo}`,
      "--state",
      "open",
      "--limit",
      String(OPEN_PR_LIMIT),
      "--json",
      "number,headRefName,baseRefName,headRepository,headRepositoryOwner"
    ]);
    return list2(value, "open PRs").map((item, index) => {
      const object2 = record2(item, `open PRs[${index}]`);
      const headRepository = object2.headRepository === null ? null : record2(object2.headRepository, "headRepository");
      const headOwner = object2.headRepositoryOwner === null ? null : record2(object2.headRepositoryOwner, "headRepositoryOwner");
      return {
        number: parsePrNumber(object2.number, `open PRs[${index}].number`),
        headRepository: headRepository === null || headOwner === null ? null : {
          owner: string2(headOwner.login, "headRepositoryOwner.login"),
          repo: string2(headRepository.name, "headRepository.name")
        },
        headRefName: string2(
          object2.headRefName,
          `open PRs[${index}].headRefName`
        ),
        baseRefName: string2(
          object2.baseRefName,
          `open PRs[${index}].baseRefName`
        )
      };
    });
  }
  async defaultBranch(repository) {
    const value = await this.runJson([
      "gh",
      "repo",
      "view",
      `${repository.owner}/${repository.repo}`,
      "--json",
      "defaultBranchRef"
    ]);
    return string2(
      at(value, ["defaultBranchRef", "name"]),
      "defaultBranchRef.name"
    );
  }
  async checksFastPath(context) {
    const result = await this.run([
      "gh",
      "pr",
      "checks",
      String(context.number),
      "--repo",
      `${context.owner}/${context.repo}`,
      "--json",
      "name,state,description,link,workflow,bucket"
    ]);
    if ([0, 1, 8].includes(result.code) && result.stdout.trim()) {
      try {
        const value = parseJson(result.stdout, "gh pr checks");
        if (Array.isArray(value))
          return { kind: "checks", checks: value.map(parseFastCheck) };
      } catch (error) {
        if (!(error instanceof WatcherQueryError)) throw error;
      }
    }
    if (result.code === 1 && firstLine(result.stderr).startsWith("no checks reported on the "))
      return { kind: "none-reported" };
    return { kind: "unusable", exitCode: result.code, stderr: result.stderr };
  }
  async checkRollupPage(context, after) {
    const pullRequest = await this.graphql(
      PR_CHECK_ROLLUP_QUERY,
      context,
      after
    );
    const commits = list2(
      at(pullRequest, ["commits", "nodes"]),
      "commits.nodes"
    );
    if (commits.length === 0)
      return { kind: "contexts", checks: [], endCursor: null };
    const commit = record2(
      at(commits[commits.length - 1], ["commit"]),
      "commit"
    );
    if (commit.statusCheckRollup === null) return { kind: "no-rollup" };
    const contexts = record2(
      at(commit, ["statusCheckRollup", "contexts"]),
      "contexts"
    );
    const checks = list2(contexts.nodes, "contexts.nodes").map(mapRollupNode).filter((check) => check !== null);
    const page = record2(contexts.pageInfo, "contexts.pageInfo");
    if (typeof page.hasNextPage !== "boolean")
      missing2("contexts.pageInfo.hasNextPage", page.hasNextPage);
    const cursor = optionalString2(
      page.endCursor,
      "contexts.pageInfo.endCursor"
    );
    return {
      kind: "contexts",
      checks,
      endCursor: page.hasNextPage && cursor ? cursor : null
    };
  }
  async reviewThreadPage(context, after) {
    const argv = graphqlArgs(REVIEW_THREADS_QUERY, context);
    if (after !== null) argv.push("-f", `after=${after}`);
    return parseReviewThreadPage(await this.runJson(argv));
  }
  async commitRollups(context) {
    const pullRequest = await this.graphql(PR_COMMIT_STATUS_QUERY, context);
    const commits = list2(
      at(pullRequest, ["commits", "nodes"]),
      "commits.nodes"
    );
    return commits.map((item, index) => {
      const commit = record2(at(item, ["commit"]), `commits[${index}].commit`);
      const rollup = commit.statusCheckRollup;
      return {
        oid: string2(commit.oid, `commits[${index}].oid`),
        state: rollup === null ? null : nullableEnum(
          at(rollup, ["state"]),
          ROLLUP_STATES,
          `commits[${index}].statusCheckRollup.state`
        )
      };
    });
  }
  unsettledSuites(context, head, checksRead, expectedApps) {
    return readUnsettledSuites({
      slurp: (path, label) => this.slurp(path, label),
      workflowRunPages: () => this.workflowRunPages(context, head),
      now: this.now,
      context,
      head,
      checksRead,
      expectedApps
    });
  }
  async workflowRunPages(context, head) {
    const path = `repos/${context.owner}/${context.repo}/actions/runs?head_sha=${head}&per_page=100`;
    return parseWorkflowRunPages(await this.slurp(path), head);
  }
  // gh before 2.48 has no --slurp, which every paginated REST read here uses.
  async slurp(path, label = `gh api --paginate --slurp ${path}`) {
    const result = await this.run(["gh", "api", "--paginate", "--slurp", path]);
    if (result.code !== 0 && firstLine(result.stderr) === "unknown flag: --slurp")
      throw new WatcherQueryError({
        kind: "unsupported-gh",
        retryable: false,
        detail: "gh api rejected --slurp. Upgrade GitHub CLI to 2.48 or later."
      });
    return commandJson(result, label);
  }
};
async function resolveChecks(reader, context) {
  const fast = await reader.checksFastPath(context);
  const direct = fast.kind === "checks" ? nonEmpty(fast.checks) : null;
  if (direct !== null)
    return { kind: "reported", source: "gh-pr-checks", checks: direct };
  const checks = [];
  const cursors = /* @__PURE__ */ new Set();
  let after = null;
  let headHasRollup = true;
  do {
    const page = await reader.checkRollupPage(context, after);
    if (page.kind === "no-rollup") {
      headHasRollup = false;
      break;
    }
    checks.push(...page.checks);
    after = page.endCursor;
    if (after !== null) advanceCursor(cursors, after, "contexts");
  } while (after !== null);
  const fallback = nonEmpty(checks);
  if (fallback !== null)
    return { kind: "reported", source: "graphql-rollup", checks: fallback };
  if (fast.kind === "none-reported" && !headHasRollup)
    return { kind: "no-checks", checks: [] };
  const suffix = fast.kind === "unusable" ? `fast path exit=${fast.exitCode}; GraphQL rollup was empty${firstLine(fast.stderr) ? `; ${firstLine(fast.stderr)}` : ""}` : fast.kind === "none-reported" ? "fast path reported no checks; GraphQL rollup exists but listed no readable check" : "fast path and GraphQL rollup were empty";
  throw new ChecksUnavailable(`could not read PR checks: ${suffix}`);
}
async function resolveReviewThreads(reader, context) {
  const threads = [];
  const cursors = /* @__PURE__ */ new Set();
  let after = null;
  do {
    const page = await reader.reviewThreadPage(context, after);
    threads.push(...page.threads);
    after = page.endCursor;
    if (after !== null) advanceCursor(cursors, after, "reviewThreads");
  } while (after !== null);
  return buildReviewThreads(threads);
}
async function resolveContext(args) {
  if (args.pr !== null && args.owner !== null && args.repo !== null)
    return { owner: args.owner, repo: args.repo, number: args.pr };
  if (args.pr !== null) {
    const origin = await args.reader.originRepo();
    if (origin !== null)
      return {
        owner: args.owner ?? origin.owner,
        repo: args.repo ?? origin.repo,
        number: args.pr
      };
  }
  const inferred = await args.reader.currentPr(args.pr);
  if (args.pr === null) {
    const found = `${inferred.owner}/${inferred.repo}`;
    const requested = `${args.owner ?? inferred.owner}/${args.repo ?? inferred.repo}`;
    if (requested.toLowerCase() !== found.toLowerCase()) {
      const url = `https://github.com/${found}/pull/${inferred.number}`;
      throw new WatcherQueryError({
        kind: "invalid-context-url",
        retryable: false,
        rawValue: url,
        detail: `the current branch's PR ${url} is not in ${requested}; pass --pr`
      });
    }
  }
  return {
    owner: args.owner ?? inferred.owner,
    repo: args.repo ?? inferred.repo,
    number: args.pr ?? inferred.number
  };
}
function orderStack(context, trunk, everyOpen) {
  const localHead = (pr) => pr.headRepository !== null && pr.headRepository.owner.toLowerCase() === context.owner.toLowerCase() && pr.headRepository.repo.toLowerCase() === context.repo.toLowerCase();
  const open = everyOpen.filter(
    (pr) => !(localHead(pr) && pr.headRefName === trunk)
  );
  const byNumber = new Map(open.map((pr) => [pr.number, pr]));
  const byHead = /* @__PURE__ */ new Map();
  const invalid2 = (detail) => {
    throw new WatcherQueryError({
      kind: "invalid-stack",
      retryable: true,
      detail
    });
  };
  for (const pr of open.filter(localHead)) {
    byHead.set(pr.headRefName, [...byHead.get(pr.headRefName) ?? [], pr]);
  }
  const parentFor = (branch) => {
    const candidates = byHead.get(branch) ?? [];
    if (candidates.length > 1)
      invalid2(`multiple PRs have the same repository branch: ${branch}`);
    return candidates[0];
  };
  const children = /* @__PURE__ */ new Map();
  for (const pr of open)
    children.set(pr.baseRefName, [...children.get(pr.baseRefName) ?? [], pr]);
  for (const values of children.values())
    values.sort((a, b) => a.number - b.number);
  const start = byNumber.get(context.number);
  if (start === void 0) return [context];
  const down = [];
  const ancestors = /* @__PURE__ */ new Set([start.number]);
  let current = start;
  while (byHead.has(current.baseRefName)) {
    const parent = parentFor(current.baseRefName);
    if (parent === void 0) break;
    if (ancestors.has(parent.number))
      invalid2(`cycle in PR stack at #${parent.number}`);
    ancestors.add(parent.number);
    down.push(parent);
    current = parent;
  }
  const seen = /* @__PURE__ */ new Set([
    ...down.map((pr) => pr.number),
    start.number
  ]);
  const up = [];
  const visit = (parent) => {
    if (!localHead(parent)) return;
    const descendants = children.get(parent.headRefName) ?? [];
    if (descendants.length > 0) parentFor(parent.headRefName);
    for (const child of descendants) {
      if (seen.has(child.number)) continue;
      seen.add(child.number);
      up.push(child);
      visit(child);
    }
  };
  visit(start);
  return nonEmpty(
    [...down.reverse(), start, ...up].map((pr) => ({
      ...context,
      number: pr.number
    }))
  ) ?? [context];
}
async function discoverStack(reader, context) {
  const open = await reader.openPullRequests(context);
  if (open.length >= OPEN_PR_LIMIT)
    throw new WatcherQueryError({
      kind: "invalid-stack",
      retryable: true,
      detail: `open PR list reached the ${OPEN_PR_LIMIT}-PR limit, so the stack may be incomplete`
    });
  return orderStack(context, await reader.defaultBranch(context), open);
}

// watch-pr/cloud-reader.ts
var refused = (error) => error instanceof WatcherQueryError && error.failure.kind === "graphql-refused";
var FallbackGitHubReader = class {
  constructor(graphql, cloud) {
    this.graphql = graphql;
    this.cloud = cloud;
  }
  cloudSession = false;
  async read(call) {
    if (this.cloudSession) return call(this.cloud);
    try {
      return await call(this.graphql);
    } catch (error) {
      if (!refused(error)) throw error;
      this.cloudSession = true;
      return call(this.cloud);
    }
  }
  originRepo() {
    return this.read((reader) => reader.originRepo());
  }
  currentPr(pr) {
    return this.read((reader) => reader.currentPr(pr));
  }
  pullRequest(context) {
    return this.read((reader) => reader.pullRequest(context));
  }
  openPullRequests(repository) {
    return this.read((reader) => reader.openPullRequests(repository));
  }
  defaultBranch(repository) {
    return this.read((reader) => reader.defaultBranch(repository));
  }
  // gh pr checks reports a refusal in its output instead of throwing.
  checksFastPath(context) {
    return this.read(async (reader) => {
      const fast = await reader.checksFastPath(context);
      if (fast.kind === "unusable" && fast.stderr.includes(GRAPHQL_REFUSAL))
        throw new WatcherQueryError({
          kind: "graphql-refused",
          retryable: false,
          detail: GRAPHQL_REFUSAL
        });
      return fast;
    });
  }
  checkRollupPage(context, after) {
    return this.read((reader) => reader.checkRollupPage(context, after));
  }
  reviewThreadPage(context, after) {
    return this.read((reader) => reader.reviewThreadPage(context, after));
  }
  commitRollups(context) {
    return this.read((reader) => reader.commitRollups(context));
  }
  unsettledSuites(context, head, checksRead, expectedApps) {
    return this.read(
      (reader) => reader.unsettledSuites(context, head, checksRead, expectedApps)
    );
  }
  workflowRunPages(context, head) {
    return this.read((reader) => reader.workflowRunPages(context, head));
  }
};
var BUCKETS = {
  SUCCESS: "pass",
  SKIPPED: "skipping",
  NEUTRAL: "skipping",
  ERROR: "fail",
  FAILURE: "fail",
  TIMED_OUT: "fail",
  ACTION_REQUIRED: "fail",
  CANCELLED: "cancel"
};
var bucketOf = (state) => BUCKETS[state] ?? "pending";
function fastChecks(runs, statuses, workflowRuns) {
  const workflows = new Map(
    workflowRuns.map((run2) => [run2.check_suite_id, run2])
  );
  const unfinished = (run2) => run2.status === "completed" ? 0 : 1;
  const newest = [...runs].sort(
    (a, b) => String(b.started_at ?? "").localeCompare(String(a.started_at ?? "")) || unfinished(b) - unfinished(a) || String(b.completed_at ?? "").localeCompare(
      String(a.completed_at ?? "")
    ) || Number(b.id) - Number(a.id)
  );
  const seen = /* @__PURE__ */ new Set();
  const checks = [];
  for (const run2 of newest) {
    const name = string(run2.name, "check run.name");
    const suite = record(run2.check_suite, "check run.check_suite").id;
    const workflow = workflows.get(suite);
    if (String(workflow?.path ?? "").startsWith("dynamic/agents/")) continue;
    const workflowName = workflow === void 0 ? "" : String(workflow.name);
    if (workflow) {
      const producer = workflow.workflow_id ?? workflow.path;
      if (producer !== void 0 && producer !== null) {
        const key = JSON.stringify([producer, workflow.event, name]);
        if (seen.has(key)) continue;
        seen.add(key);
      }
    }
    const state = string(
      run2.status === "completed" ? run2.conclusion : run2.status,
      "check run.conclusion"
    ).toUpperCase();
    checks.push({
      name,
      state,
      bucket: bucketOf(state),
      link: typeof run2.details_url === "string" ? run2.details_url : "",
      workflow: workflowName,
      description: ""
    });
  }
  for (const status of statuses) {
    const state = string(status.state, "status.state").toUpperCase();
    checks.push({
      name: string(status.context, "status.context"),
      state,
      bucket: bucketOf(state),
      link: typeof status.target_url === "string" ? status.target_url : "",
      workflow: "",
      description: typeof status.description === "string" ? status.description : ""
    });
  }
  return checks;
}
function rollupState(checks) {
  if (checks.length === 0) return null;
  if (checks.some((check) => check.state === "ERROR")) return "ERROR";
  if (checks.some((check) => check.bucket === "fail")) return "FAILURE";
  if (checks.some((check) => check.bucket === "pending")) return "PENDING";
  return "SUCCESS";
}
function reviewDecision2(reviews) {
  const latest = /* @__PURE__ */ new Map();
  reviews.forEach((value, index) => {
    const review = record(value, `reviews[${index}]`);
    const state = string(review.state, `reviews[${index}].state`);
    const user = review.user === null ? null : record(review.user, `reviews[${index}].user`);
    if (user === null || !["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(state))
      return;
    latest.set(string(user.login, `reviews[${index}].user.login`), state);
  });
  const states = [...latest.values()];
  if (states.includes("CHANGES_REQUESTED")) return "CHANGES_REQUESTED";
  return states.includes("APPROVED") ? "APPROVED" : null;
}
var PAGE_SIZE = 100;
var MERGEABLE = /* @__PURE__ */ new Map([
  [true, "MERGEABLE"],
  [false, "CONFLICTING"],
  [null, "UNKNOWN"]
]);
var CloudSessionReader = class {
  constructor(deadline, local) {
    this.deadline = deadline;
    this.local = local;
  }
  // checksFastPath reads the head's checks and checkRollupPage, which
  // resolveChecks calls next, takes that read instead of making it again.
  lastChecks = null;
  api(path) {
    return runJson(["gh", "api", path], this.deadline);
  }
  async pages(path) {
    return list(
      await runJson(
        ["gh", "api", "--paginate", "--slurp", path],
        this.deadline
      ),
      path
    );
  }
  // Every row of a list read, across its pages. These reads report no
  // total_count, and the proxy's handling of next-page links is untested, so a
  // full last page counts as a read that may have stopped early. A list of
  // exactly 100, 200, or more rows fails the same way.
  async rows(path) {
    const pages = (await this.pages(path)).map(
      (page, index) => list(page, `${path} page ${index}`)
    );
    if ((pages.at(-1)?.length ?? 0) >= PAGE_SIZE)
      missing(
        `${path} rows: the last page is full, so later pages may be missing`
      );
    return pages.flat();
  }
  // The rows under `key` across every page, checked against the total_count
  // the first page reports, so a page the proxy did not serve is an error.
  async counted(path, key) {
    const pages = await this.pages(path);
    if (pages.length === 0) missing(`${path} pages`);
    const total = record(pages[0], `${path} page 0`).total_count;
    const rows = pages.flatMap(
      (page, index) => list(record(page, `${path} page ${index}`)[key], `${path}.${key}`)
    );
    if (rows.length !== total)
      missing(`${path} rows (${rows.length} of total_count)`, total);
    return rows.map((row, index) => record(row, `${path}.${key}[${index}]`));
  }
  slug(context) {
    return `repos/${context.owner}/${context.repo}`;
  }
  prKey(context) {
    return `${this.slug(context)}#${context.number}`;
  }
  async headOf(context) {
    const pr = record(
      await this.api(`${this.slug(context)}/pulls/${context.number}`),
      "pull request"
    );
    return string(
      record(pr.head, "pull request.head").sha,
      "pull request.head.sha"
    );
  }
  // The workflow runs name each Actions check run's workflow and event, which
  // gh's de-duplication keys on; only Actions check runs need them.
  async checksAt(context, head) {
    const [runs, statuses] = await Promise.all([
      this.counted(
        `${this.slug(context)}/commits/${head}/check-runs?per_page=100`,
        "check_runs"
      ),
      this.counted(
        `${this.slug(context)}/commits/${head}/status?per_page=100`,
        "statuses"
      )
    ]);
    const actions = runs.some(
      (run2) => isRecord(run2.app) && run2.app.slug === "github-actions"
    );
    const workflowRuns = actions ? await this.counted(
      `${this.slug(context)}/actions/runs?head_sha=${head}&per_page=100`,
      "workflow_runs"
    ) : [];
    return fastChecks(runs, statuses, workflowRuns);
  }
  originRepo() {
    return this.local.originRepo();
  }
  async currentPr(pr) {
    const origin = await this.local.originRepo();
    if (origin === null)
      throw new WatcherQueryError({
        kind: "invalid-context-url",
        retryable: false,
        rawValue: "origin",
        detail: "the origin remote is not a github.com repository; pass --owner, --repo, and --pr"
      });
    if (pr !== null) return { ...origin, number: pr };
    const shown = await run(["git", "branch", "--show-current"], this.deadline);
    const branch = shown.code === 0 ? shown.stdout.trim() : "";
    if (branch === "")
      throw new WatcherQueryError({
        kind: "invalid-context-url",
        retryable: false,
        rawValue: "HEAD",
        detail: "the checkout is not on a branch; pass --pr"
      });
    const open = await this.rows(
      `${this.slug(origin)}/pulls?head=${origin.owner}:${encodeURIComponent(branch)}&state=open&per_page=100`
    );
    if (open.length !== 1)
      throw new WatcherQueryError({
        kind: "invalid-context-url",
        retryable: false,
        rawValue: branch,
        detail: `found ${open.length} open PRs for branch ${branch} in ${origin.owner}/${origin.repo}; pass --pr`
      });
    return {
      ...origin,
      number: parsePrNumber(
        record(open[0], "open PR").number,
        "open PR.number"
      )
    };
  }
  async pullRequest(context) {
    const pr = record(
      await this.api(`${this.slug(context)}/pulls/${context.number}`),
      "pull request"
    );
    const head = record(pr.head, "pull request.head");
    const base = record(pr.base, "pull request.base");
    const baseRefName = string(base.ref, "pull request.base.ref");
    const state = pr.merged_at !== null ? "MERGED" : String(pr.state).toUpperCase();
    const open = state === "OPEN";
    const [reviews, baseTip] = open ? await Promise.all([
      this.rows(
        `${this.slug(context)}/pulls/${context.number}/reviews?per_page=100`
      ),
      this.api(`${this.slug(context)}/git/ref/heads/${baseRefName}`)
    ]) : [[], null];
    return parsePullRequest(
      {
        mergeable: MERGEABLE.has(pr.mergeable) ? MERGEABLE.get(pr.mergeable) : pr.mergeable,
        mergeStateStatus: typeof pr.mergeable_state === "string" ? pr.mergeable_state.toUpperCase() : pr.mergeable_state,
        reviewDecision: reviewDecision2(reviews),
        headRefOid: head.sha,
        headRefName: head.ref,
        baseRefName,
        baseRef: baseTip === null ? null : {
          target: {
            oid: record(
              record(baseTip, "base ref").object,
              "base ref.object"
            ).sha
          }
        },
        state,
        mergedAt: pr.merged_at,
        isDraft: pr.draft
      },
      context
    );
  }
  async openPullRequests(repository) {
    const open = await this.rows(
      `${this.slug(repository)}/pulls?state=open&per_page=100`
    );
    return open.map((value, index) => {
      const pr = record(value, `open PRs[${index}]`);
      const head = record(pr.head, `open PRs[${index}].head`);
      const repo = head.repo === null ? null : record(head.repo, `open PRs[${index}].head.repo`);
      return {
        number: parsePrNumber(pr.number, `open PRs[${index}].number`),
        headRepository: repo === null ? null : {
          owner: string(
            record(repo.owner, `open PRs[${index}].head.repo.owner`).login,
            "head.repo.owner.login"
          ),
          repo: string(repo.name, `open PRs[${index}].head.repo.name`)
        },
        headRefName: string(head.ref, `open PRs[${index}].head.ref`),
        baseRefName: string(
          record(pr.base, `open PRs[${index}].base`).ref,
          `open PRs[${index}].base.ref`
        )
      };
    });
  }
  async defaultBranch(repository) {
    return string(
      record(await this.api(this.slug(repository)), "repository").default_branch,
      "repository.default_branch"
    );
  }
  async checksFastPath(context) {
    const checks = await this.checksAt(context, await this.headOf(context));
    this.lastChecks = { pr: this.prKey(context), checks };
    return checks.length === 0 ? { kind: "none-reported" } : { kind: "checks", checks: checks.map(parseFastCheck) };
  }
  async checkRollupPage(context, after) {
    if (after !== null) missing("REST check rollup cursor", after);
    const checks = this.lastChecks?.pr === this.prKey(context) ? this.lastChecks.checks : await this.checksAt(context, await this.headOf(context));
    this.lastChecks = null;
    return checks.length === 0 ? { kind: "no-rollup" } : {
      kind: "contexts",
      checks: checks.map(parseFastCheck),
      endCursor: null
    };
  }
  async reviewThreadPage(context, after) {
    if (after !== null) missing("REST review thread cursor", after);
    const prPath = `${this.slug(context)}/pulls/${context.number}`;
    const [threads, comments] = await Promise.all([
      this.api(`${prPath}/ccr/review_threads`),
      this.rows(`${prPath}/comments?per_page=100`)
    ]);
    const byId = new Map(
      comments.map((value, index) => {
        const comment = record(value, `review comments[${index}]`);
        return [comment.id, comment];
      })
    );
    const threaded = new Set(
      list(threads, "ccr/review_threads").flatMap(
        (value, index) => list(
          record(value, `ccr/review_threads[${index}]`).comment_ids,
          `ccr/review_threads[${index}].comment_ids`
        )
      )
    );
    for (const [id, comment] of byId)
      if (comment.in_reply_to_id == null && !threaded.has(id))
        missing(`review comment ${String(id)} in a ccr/review_threads thread`);
    const nodes = list(threads, "ccr/review_threads").map((value, index) => {
      const thread = record(value, `ccr/review_threads[${index}]`);
      const ids = list(
        thread.comment_ids,
        `ccr/review_threads[${index}].comment_ids`
      );
      const first = ids.length === 0 ? void 0 : byId.get(ids[0]);
      return {
        // The route gives a thread no id of its own.
        id: `comment-${String(ids[0])}`,
        isResolved: thread.resolved,
        comments: {
          nodes: first === void 0 ? [] : [
            {
              body: first.body,
              createdAt: first.created_at,
              path: first.path,
              line: first.line,
              author: first.user === null ? null : {
                login: record(first.user, "review comment.user").login
              }
            }
          ]
        }
      };
    });
    return parseReviewThreadPage({
      data: {
        repository: {
          pullRequest: {
            reviewThreads: {
              nodes,
              pageInfo: { hasNextPage: false, endCursor: null }
            }
          }
        }
      }
    });
  }
  // The head's rollup, and an earlier commit's only when the head reports
  // nothing: that is the one case where an earlier report changes the verdict,
  // by keeping a head with no checks from reading as a PR without CI. So
  // hadPreviousPassingCi, which only labels a failing head, stays false here.
  async commitRollups(context) {
    const head = await this.headOf(context);
    const state = rollupState(await this.checksAt(context, head));
    if (state !== null) return [{ oid: head, state }];
    const commits = await this.rows(
      `${this.slug(context)}/pulls/${context.number}/commits?per_page=100`
    );
    const earlier = commits.map(
      (value, index) => string(record(value, `commits[${index}]`).sha, `commits[${index}].sha`)
    ).filter((sha) => sha !== head).slice(-49).reverse();
    for (const sha of earlier) {
      const earlierState = rollupState(await this.checksAt(context, sha));
      if (earlierState !== null)
        return [
          { oid: head, state: null },
          { oid: sha, state: earlierState }
        ];
    }
    return [{ oid: head, state: null }];
  }
  unsettledSuites(context, head, checksRead, expectedApps) {
    return this.local.unsettledSuites(context, head, checksRead, expectedApps);
  }
  // A REST read, which the proxy serves, so the local reader makes it.
  workflowRunPages(context, head) {
    return this.local.workflowRunPages(context, head);
  }
};

// watch-pr/cancel-confirm.ts
var isHeldCancel = (check) => check.kind === "pending" && check.reportedState === "CANCELLED";
var alwaysConfirmsCancel = {
  isActive: () => false,
  isConfirmed: () => true,
  observe: () => {
  }
};
var CANCEL_CONFIRM_SECONDS = 15;
function cancelConfirmer(clock) {
  const firstSeen = /* @__PURE__ */ new Map();
  return {
    isActive(head, cancelId) {
      const prior = firstSeen.get(head.context.number);
      return prior?.headRefOid === head.headRefOid && prior.entries.has(cancelId);
    },
    isConfirmed(head, cancelId) {
      const prior = firstSeen.get(head.context.number);
      if (prior?.headRefOid !== head.headRefOid) return false;
      const seenAt = prior.entries.get(cancelId);
      return seenAt !== void 0 && clock.now() - seenAt >= CANCEL_CONFIRM_SECONDS;
    },
    observe(head, activeCancelIds) {
      if (activeCancelIds.size === 0) {
        firstSeen.delete(head.context.number);
        return;
      }
      const now = clock.now();
      const prior = firstSeen.get(head.context.number);
      const entries = /* @__PURE__ */ new Map();
      for (const cancelId of activeCancelIds) {
        const seenAt = prior?.headRefOid === head.headRefOid ? prior.entries.get(cancelId) : void 0;
        entries.set(cancelId, seenAt ?? now);
      }
      firstSeen.set(head.context.number, {
        headRefOid: head.headRefOid,
        entries
      });
    }
  };
}
function readCancelLag(args) {
  const { facts, checks, pending, base, github, confirmCancel } = args;
  if (github.kind !== "refused" || github.headRollupState !== "FAILURE")
    return null;
  if (pending !== null) {
    return pending.some(isHeldCancel) ? {
      ci: { ...base, kind: "ci-pending", failed: [], pending },
      activeCancelIds: checks.unfollowedCancelIds
    } : null;
  }
  if (checks.replacedCancels.length === 0 && !confirmCancel.isActive(facts, "replaced-rollup"))
    return null;
  const waiting = nonEmpty(
    checks.replacedCancels.map(
      (check) => ({
        ...check,
        kind: "pending",
        description: "cancelled check replaced; waiting for commit rollup to update"
      })
    )
  ) ?? [
    {
      kind: "pending",
      name: "commit rollup",
      reportedState: "CANCELLED",
      description: "waiting for commit rollup to update after replaced cancel",
      link: "",
      workflow: ""
    }
  ];
  return {
    ci: confirmCancel.isConfirmed(facts, "replaced-rollup") ? {
      ...base,
      kind: "ci-github-rejected",
      failed: [],
      pending: [],
      github
    } : { ...base, kind: "ci-pending", failed: [], pending: waiting },
    activeCancelIds: /* @__PURE__ */ new Set([
      ...checks.unfollowedCancelIds,
      "replaced-rollup"
    ])
  };
}

// watch-pr/head-checks.ts
async function resolveHeadChecks(reader, facts, expectedApps = [], confirmCancel = alwaysConfirmsCancel) {
  const { read, unfollowedCancelIds, replacedCancels, allReplaced } = await withoutReplacedCancels(
    reader,
    facts,
    await resolveChecks(reader, facts.context),
    confirmCancel
  );
  if (!allReplaced && (read.checks.some((check) => check.kind === "failed") || read.checks.some((check) => check.kind === "pending") && !read.checks.some(isHeldCancel)))
    return {
      ...read,
      queuedWithoutRuns: [],
      unfollowedCancelIds,
      replacedCancels
    };
  const suites = await reader.unsettledSuites(
    facts.context,
    facts.headRefOid,
    read.kind,
    expectedApps
  );
  const { queuedWithoutRuns } = suites;
  const suiteChecks = nonEmpty(suites.checks);
  if (allReplaced) {
    if (suiteChecks !== null)
      return {
        kind: "reported",
        source: "check-suites",
        checks: suiteChecks,
        queuedWithoutRuns,
        unfollowedCancelIds,
        replacedCancels
      };
    const waiting = nonEmpty(
      replacedCancels.map(
        (check) => ({
          ...check,
          kind: "pending",
          description: "cancelled check replaced by a newer run not yet listed"
        })
      )
    );
    return {
      ...waiting === null || read.kind !== "reported" ? read : { ...read, checks: waiting },
      queuedWithoutRuns,
      unfollowedCancelIds,
      replacedCancels
    };
  }
  if (suiteChecks === null)
    return {
      ...read,
      queuedWithoutRuns,
      unfollowedCancelIds,
      replacedCancels
    };
  return read.kind === "reported" ? {
    ...read,
    checks: [...read.checks, ...suiteChecks],
    queuedWithoutRuns,
    unfollowedCancelIds,
    replacedCancels
  } : {
    kind: "reported",
    source: "check-suites",
    checks: suiteChecks,
    queuedWithoutRuns,
    unfollowedCancelIds,
    replacedCancels
  };
}
var RUN_ID = /\/actions\/runs\/(\d+)(?:\/|$)/;
var cancelledRunId = (check) => {
  if (check.kind !== "failed" || check.reportedState !== "CANCELLED")
    return null;
  const match = RUN_ID.exec(check.link);
  return match === null ? null : Number(match[1]);
};
async function withoutReplacedCancels(reader, facts, read, confirmCancel) {
  const unfollowedCancelIds = /* @__PURE__ */ new Set();
  const replacedCancels = [];
  if (read.kind !== "reported" || read.checks.every((check) => cancelledRunId(check) === null) || read.checks.some(
    (check) => check.kind === "failed" && cancelledRunId(check) === null
  ))
    return {
      read,
      unfollowedCancelIds,
      replacedCancels,
      allReplaced: false
    };
  const { replaced, unfinished, attempts } = headRunStates(
    await reader.workflowRunPages(facts.context, facts.headRefOid)
  );
  const checks = nonEmpty(
    read.checks.flatMap((check) => {
      const runId = cancelledRunId(check);
      if (runId === null) return [check];
      const attempt = attempts.get(runId) ?? 0;
      if (replaced.has(runId)) {
        replacedCancels.push(check);
        return [];
      }
      if (unfinished.has(runId))
        return [
          {
            ...check,
            kind: "pending",
            description: "cancelled while its workflow is still running"
          }
        ];
      const cancelId = `unfollowed:${runId}:${attempt}`;
      unfollowedCancelIds.add(cancelId);
      if (!confirmCancel.isConfirmed(facts, cancelId))
        return [
          {
            ...check,
            kind: "pending",
            description: "cancelled check waiting to confirm no replacement run"
          }
        ];
      return [check];
    })
  );
  if (checks !== null)
    return {
      read: { ...read, checks },
      unfollowedCancelIds,
      replacedCancels,
      allReplaced: false
    };
  return {
    read,
    unfollowedCancelIds,
    replacedCancels,
    allReplaced: replacedCancels.length > 0
  };
}

// watch-pr/snapshot-guards.ts
function hasMergeConflict(facts) {
  return facts.mergeable === "CONFLICTING" || facts.mergeStateStatus === "DIRTY" || facts.mergeStateStatus === "CONFLICTING";
}
var NO_CHECKS_CONFIRM_SECONDS = 60;
function noChecksConfirmer(clock) {
  const firstSeen = /* @__PURE__ */ new Map();
  return (head) => {
    const now = clock.now();
    const prior = firstSeen.get(head.context.number);
    if (prior?.headRefOid === head.headRefOid)
      return now - prior.at >= NO_CHECKS_CONFIRM_SECONDS;
    firstSeen.set(head.context.number, {
      headRefOid: head.headRefOid,
      at: now
    });
    return false;
  };
}
var neverConfirms = () => false;
function noChecksCi(merge, facts, queuedWithoutRuns, confirmNoChecks = neverConfirms) {
  const none = {
    failed: [],
    pending: [],
    hadPreviousPassingCi: false
  };
  if (merge.anyCommitReported || merge.github.kind === "refused") {
    if (merge.github.headRollupState === null && hasMergeConflict(facts))
      return {
        ...none,
        kind: "ci-unreported",
        hadPreviousPassingCi: merge.hadPreviousPassingCi
      };
    throw new ChecksUnavailable(
      `no checks reported on head ${facts.headRefOid}, but a commit on this PR has reported checks`
    );
  }
  return confirmNoChecks(facts) ? { ...none, kind: "ci-none", github: merge.github, queuedWithoutRuns } : { ...none, kind: "ci-unreported" };
}
var snapshotChanged = (detail) => new WatcherQueryError({ kind: "snapshot-changed", retryable: true, detail });
function assertExpectedHead(facts, expectedHead) {
  if (expectedHead !== void 0 && !facts.headRefOid.startsWith(expectedHead))
    throw snapshotChanged(
      `GitHub reports head ${facts.headRefOid}, not the expected head ${expectedHead}`
    );
}
var mergeabilityUnknown = (facts) => facts.mergeable === "UNKNOWN" || facts.mergeStateStatus === "UNKNOWN";
var VERDICT_FACTS = {
  state: true,
  mergedAt: true,
  isDraft: true,
  mergeable: true,
  mergeStateStatus: true,
  reviewDecision: true,
  headRefOid: true,
  headRefName: true,
  baseRefName: true,
  baseRefOid: true
};
var COMPUTED_ON_DEMAND = /* @__PURE__ */ new Set([
  "mergeable",
  "mergeStateStatus"
]);
function assertUnchanged(before, after) {
  const changed = Object.keys(VERDICT_FACTS).filter((fact) => before[fact] !== after[fact]).filter(
    (fact) => !(before[fact] === "UNKNOWN" && COMPUTED_ON_DEMAND.has(fact))
  ).map((fact) => `${fact} ${before[fact]} -> ${after[fact]}`);
  if (changed.length > 0)
    throw snapshotChanged(
      `PR changed while collecting ${before.headRefOid} against ${before.baseRefName}: ${changed.join(", ")}`
    );
}

// watch-pr/policy.ts
function assessGitHubMerge(args) {
  if (args.mergeStateStatus === "BLOCKED") {
    if (args.headRollupState === "ERROR" || args.headRollupState === "FAILURE")
      return {
        kind: "refused",
        mergeStateStatus: args.mergeStateStatus,
        headRollupState: args.headRollupState
      };
    return {
      kind: "allowed",
      basis: "rollup",
      mergeStateStatus: args.mergeStateStatus,
      headRollupState: args.headRollupState
    };
  }
  return {
    kind: "allowed",
    basis: "merge-state",
    mergeStateStatus: args.mergeStateStatus,
    headRollupState: args.headRollupState
  };
}
async function mergeAssessment(reader, facts) {
  const commits = await reader.commitRollups(facts.context);
  const head = commits.find((commit) => commit.oid === facts.headRefOid);
  if (head === void 0)
    throw new WatcherQueryError({
      kind: "snapshot-changed",
      retryable: true,
      detail: `commit response does not contain expected head ${facts.headRefOid}`
    });
  const headRollupState = head.state;
  return {
    anyCommitReported: commits.some((commit) => commit.state !== null),
    hadPreviousPassingCi: commits.some(
      (commit) => commit.oid !== facts.headRefOid && commit.state === "SUCCESS"
    ),
    github: assessGitHubMerge({
      mergeStateStatus: facts.mergeStateStatus,
      headRollupState
    })
  };
}
var AUTOMATION_TOKENS = [
  "bugbot",
  "security review",
  "pr review automation",
  "review automation"
];
async function readSnapshot(args) {
  const facts = await args.reader.pullRequest(args.context);
  if (facts.state === "MERGED" || facts.mergedAt !== null)
    return { kind: "merged", context: args.context, facts };
  if (facts.state === "CLOSED")
    return { kind: "closed", context: args.context, facts };
  assertExpectedHead(facts, args.expectedHead);
  const confirmCancel = args.confirmCancel ?? alwaysConfirmsCancel;
  const [threads, checks] = await Promise.all([
    resolveReviewThreads(args.reader, args.context),
    resolveHeadChecks(args.reader, facts, args.expectedApps, confirmCancel)
  ]);
  const failed = nonEmpty(
    checks.checks.filter(
      (check) => check.kind === "failed"
    )
  );
  const pending = nonEmpty(
    checks.checks.filter(
      (check) => check.kind === "pending"
    )
  );
  let ci;
  let cancelLag = null;
  if (checks.kind === "no-checks")
    ci = noChecksCi(
      await mergeAssessment(args.reader, facts),
      facts,
      checks.queuedWithoutRuns,
      args.confirmNoChecks
    );
  else if (failed === null && pending !== null && args.pendingHistory === "omit")
    ci = {
      kind: "ci-pending",
      source: checks.source,
      all: checks.checks,
      failed: [],
      pending,
      hadPreviousPassingCi: false
    };
  else {
    const merge = await mergeAssessment(args.reader, facts);
    const base = {
      source: checks.source,
      all: checks.checks,
      hadPreviousPassingCi: merge.hadPreviousPassingCi
    };
    if (failed === null)
      cancelLag = readCancelLag({
        facts,
        checks,
        pending,
        base,
        github: merge.github,
        confirmCancel
      });
    if (failed !== null)
      ci = {
        ...base,
        kind: "ci-failing",
        failed,
        pending: pending ?? [],
        github: merge.github
      };
    else if (cancelLag !== null) ci = cancelLag.ci;
    else if (merge.github.kind === "refused")
      ci = {
        ...base,
        kind: "ci-github-rejected",
        failed: [],
        pending: pending ?? [],
        github: merge.github
      };
    else if (pending !== null)
      ci = { ...base, kind: "ci-pending", failed: [], pending };
    else
      ci = {
        ...base,
        kind: "ci-clean",
        failed: [],
        pending: [],
        github: merge.github,
        queuedWithoutRuns: checks.queuedWithoutRuns
      };
  }
  assertUnchanged(facts, await args.reader.pullRequest(args.context));
  confirmCancel.observe(
    facts,
    cancelLag?.activeCancelIds ?? checks.unfollowedCancelIds
  );
  return {
    kind: "open",
    context: args.context,
    facts,
    threads,
    ci,
    reviewAutomationRunning: checks.checks.some(
      (check) => check.kind === "pending" && AUTOMATION_TOKENS.some(
        (token) => check.name.toLowerCase().includes(token)
      )
    )
  };
}
var conflictBlocker = (row) => row.kind === "open" && (row.facts.mergeable === "CONFLICTING" || row.facts.mergeStateStatus === "DIRTY" || row.facts.mergeStateStatus === "CONFLICTING") ? { kind: "merge-conflicts", pr: row.context, facts: row.facts } : null;
function threadBlocker(row) {
  if (row.kind !== "open") return null;
  const threads = nonEmpty(row.threads);
  return threads === null ? null : { kind: "review-threads", pr: row.context, threads };
}
var ciBlocker = (row) => row.kind === "open" && (row.ci.kind === "ci-failing" || row.ci.kind === "ci-github-rejected") ? { kind: "failing-checks", pr: row.context, ci: row.ci } : null;
function gateReason(row, allowDraft) {
  if (row.kind === "merged") return null;
  if (row.kind === "closed") return "closed-without-merge";
  if (row.facts.isDraft && !allowDraft) return "draft-pr";
  if (row.facts.reviewDecision === "CHANGES_REQUESTED")
    return "changes-requested";
  if (row.facts.mergeStateStatus === "BEHIND") return "behind-base";
  if (row.facts.reviewDecision === "REVIEW_REQUIRED") return "review-required";
  return row.facts.mergeStateStatus === "BLOCKED" ? "merge-blocked" : null;
}
function waitReason(row) {
  if (row.kind !== "open") return null;
  if (row.ci.kind === "ci-pending")
    return { kind: "pending-checks", pending: row.ci.pending };
  if (row.ci.kind === "ci-unreported") return { kind: "checks-unreported" };
  return mergeabilityUnknown(row.facts) ? { kind: "mergeability-unknown" } : null;
}
var DEFERRED_WHILE_WAITING = /* @__PURE__ */ new Set([
  "draft-pr",
  "review-required",
  "merge-blocked"
]);
function gateBlocker(row, allowDraft) {
  const reason = gateReason(row, allowDraft);
  return reason === null || DEFERRED_WHILE_WAITING.has(reason) && waitReason(row) !== null ? null : { kind: "merge-gate", pr: row.context, reason };
}
var CLEAR_ONLY_WHEN = { MERGEABLE: "clear" };
function readyContribution(row, allowDraft) {
  if (row.kind === "merged")
    return {
      kind: "merged-pr",
      context: row.context,
      mergedAt: row.facts.mergedAt
    };
  if (row.kind !== "open" || row.ci.kind !== "ci-clean" && row.ci.kind !== "ci-none" || row.threads.length !== 0 || row.facts.mergeable !== "MERGEABLE" || conflictBlocker(row) !== null || gateReason(row, allowDraft) !== null)
    return null;
  const reviewDecision3 = row.facts.reviewDecision;
  if (reviewDecision3 === "CHANGES_REQUESTED" || reviewDecision3 === "REVIEW_REQUIRED")
    return null;
  return {
    kind: "ready-pr",
    context: row.context,
    proof: {
      revision: landingRevision(row.facts),
      mergeability: CLEAR_ONLY_WHEN[row.facts.mergeable],
      threads: [],
      ci: row.ci,
      gate: {
        state: "OPEN",
        reviewDecision: reviewDecision3,
        draft: row.facts.isDraft ? "draft-allowed" : "not-draft"
      }
    }
  };
}
function classifyPr(row, allowDraft = false) {
  for (const blocker of [
    conflictBlocker(row),
    threadBlocker(row),
    ciBlocker(row),
    gateBlocker(row, allowDraft)
  ])
    if (blocker !== null) return { kind: "blocker", blocker };
  const wait = waitReason(row);
  if (wait !== null)
    return { kind: "waiting", frontier: row.context, reason: wait };
  const ready = readyContribution(row, allowDraft);
  if (ready === null) throw new Error("snapshot has no classified decision");
  return ready.kind === "merged-pr" ? { kind: "merged", pr: ready } : { kind: "ready", pr: ready };
}
function selectTierMajorStackDecision(rows, allowDraft = false) {
  for (const tier of [conflictBlocker, threadBlocker, ciBlocker])
    for (const row of rows) {
      const blocker = tier(row);
      if (blocker !== null) return { kind: "blocker", blocker };
    }
  for (const row of rows) {
    const blocker = gateBlocker(row, allowDraft);
    if (blocker !== null) return { kind: "blocker", blocker };
  }
  for (const row of rows) {
    const wait = waitReason(row);
    if (wait !== null)
      return { kind: "waiting", frontier: row.context, reason: wait };
  }
  const prs = nonEmpty(
    rows.map((row) => readyContribution(row, allowDraft)).filter((row) => row !== null)
  );
  if (prs === null || prs.length !== rows.length)
    throw new Error("stack has no classified decision");
  return { kind: "clear", prs };
}
var queryBackoffSeconds = (interval, failures) => Math.min(Math.max(interval, 60) * 2 ** (failures - 1), 300);
function verdictFactory(clock, mode) {
  let sequence = 0;
  function stamp(payload, override) {
    return {
      schemaVersion: 1,
      sequence: sequence += 1,
      observedAt: clock.observedAt(),
      mode: override ?? mode,
      ...payload
    };
  }
  return stamp;
}
function blockerVerdict(stamp, blocker) {
  switch (blocker.kind) {
    case "merge-conflicts":
      return stamp({ kind: "BLOCKER", terminal: true, exitCode: 2, blocker });
    case "review-threads":
      return stamp({ kind: "BLOCKER", terminal: true, exitCode: 3, blocker });
    case "failing-checks":
      return stamp({ kind: "BLOCKER", terminal: true, exitCode: 4, blocker });
    case "merge-gate":
      return stamp({ kind: "BLOCKER", terminal: true, exitCode: 6, blocker });
    default: {
      const exhaustive = blocker;
      return exhaustive;
    }
  }
}
function statusQueryVerdict(stamp, failures, failure) {
  return stamp({
    kind: "BLOCKER",
    terminal: true,
    exitCode: 7,
    blocker: { kind: "status-query", failures, failure }
  });
}
function deadlineVerdict(stamp) {
  return stamp({
    kind: "TIMEOUT",
    terminal: true,
    exitCode: 5,
    reason: {
      kind: "status-unavailable",
      failure: {
        kind: "deadline",
        retryable: false,
        detail: "deadline reached before a complete observation"
      }
    }
  });
}
async function pollUntilTerminal(args) {
  let failures = 0;
  const { deadline } = args.dependencies;
  let onDeadline = () => deadlineVerdict(args.stamp);
  while (deadline.remaining() > 0) {
    let result;
    try {
      result = await args.step();
      failures = 0;
    } catch (error) {
      if (error instanceof DeadlineExceeded) break;
      if (!(error instanceof WatcherQueryError)) throw error;
      onDeadline = () => args.stamp({
        kind: "TIMEOUT",
        terminal: true,
        exitCode: 5,
        reason: { kind: "status-unavailable", failure: error.failure }
      });
      failures += 1;
      if (!error.failure.retryable || failures >= args.options.maxQueryErrors)
        return statusQueryVerdict(args.stamp, failures, error.failure);
      const retryInSeconds = Math.min(
        deadline.remaining(),
        queryBackoffSeconds(args.options.interval, failures)
      );
      args.dependencies.emit(
        args.stamp({
          kind: "RETRY",
          terminal: false,
          failure: error.failure,
          consecutiveFailures: failures,
          retryInSeconds
        })
      );
      await args.dependencies.clock.sleep(retryInSeconds);
      continue;
    }
    if (result.kind === "terminal") return result.verdict;
    if (result.kind === "sleep") {
      onDeadline = result.onDeadline;
      await args.dependencies.clock.sleep(
        Math.min(result.seconds, deadline.remaining())
      );
    }
  }
  return onDeadline();
}
async function runSimple(args) {
  const stamp = verdictFactory(args.dependencies.clock, args.mode);
  const confirmNoChecks = noChecksConfirmer(args.dependencies.clock);
  const confirmCancel = args.statusOnly ? void 0 : cancelConfirmer(args.dependencies.clock);
  let expectedHead = args.options.expectedHead;
  const step = async () => {
    const rows = [];
    for (const context of args.contexts)
      rows.push(
        await readSnapshot({
          reader: args.dependencies.reader,
          context,
          pendingHistory: "include",
          allowDraft: args.options.allowDraft,
          confirmNoChecks,
          confirmCancel,
          expectedApps: args.options.expectedApps,
          expectedHead
        })
      );
    expectedHead = void 0;
    const complete = nonEmpty(rows);
    if (complete === null) throw new Error("watch context cannot be empty");
    if (args.statusOnly)
      return {
        kind: "terminal",
        verdict: stamp({
          kind: "STATUS",
          terminal: true,
          exitCode: 0,
          reason: "status-only",
          rows: complete
        })
      };
    if (args.mode === "queued-stack")
      throw new Error("queued-stack requires status-only in the simple runner");
    if (args.mode === "stack")
      args.dependencies.emit(
        stamp(
          { kind: "STATUS", terminal: false, reason: "poll", rows: complete },
          args.mode
        )
      );
    const decision = args.mode === "single" ? classifyPr(complete[0], args.options.allowDraft) : selectTierMajorStackDecision(complete, args.options.allowDraft);
    if (decision.kind === "blocker")
      return {
        kind: "terminal",
        verdict: blockerVerdict(stamp, decision.blocker)
      };
    if (decision.kind === "ready" || decision.kind === "merged")
      return {
        kind: "terminal",
        verdict: stamp(
          {
            kind: "READY",
            terminal: true,
            exitCode: 0,
            scope: { kind: "single", pr: decision.pr }
          },
          args.mode
        )
      };
    if (decision.kind === "clear")
      return {
        kind: "terminal",
        verdict: stamp(
          {
            kind: "READY",
            terminal: true,
            exitCode: 0,
            scope: { kind: "stack", prs: decision.prs }
          },
          args.mode
        )
      };
    args.dependencies.emit(
      stamp({
        kind: "WAITING",
        terminal: false,
        frontier: decision.frontier,
        reason: decision.reason
      })
    );
    return {
      kind: "sleep",
      seconds: args.options.interval,
      onDeadline: () => stamp({
        kind: "TIMEOUT",
        terminal: true,
        exitCode: 5,
        reason: decision.reason
      })
    };
  };
  return pollUntilTerminal({
    dependencies: args.dependencies,
    options: args.options,
    stamp,
    step
  });
}
var createQueueState = (queue, now) => ({
  queue,
  snapshots: /* @__PURE__ */ new Map(),
  work: { kind: "whole-stack-sweep", remaining: queue },
  nextSweepAt: now,
  frontier: null,
  lastWaitKey: null
});
var orderedRows = (state) => state.queue.flatMap((context) => {
  const row = state.snapshots.get(context.number);
  return row === void 0 ? [] : [row];
});
var activeRows = (state) => orderedRows(state).filter((row) => row.kind !== "merged");
function planQueue(state, now) {
  if (state.work !== null) return state;
  if (state.snapshots.size === 0 || now >= state.nextSweepAt) {
    const remaining = nonEmpty(
      state.queue.filter(
        (context) => state.snapshots.get(context.number)?.kind !== "merged"
      )
    );
    if (remaining !== null)
      return { ...state, work: { kind: "whole-stack-sweep", remaining } };
  }
  const frontier = activeRows(state)[0]?.context;
  return frontier === void 0 ? state : { ...state, work: { kind: "frontier-poll", frontier } };
}
function applyQueueSnapshot(state, snapshot, now, options) {
  if (state.work === null) throw new Error("queue has no read in flight");
  const snapshots = new Map(state.snapshots);
  snapshots.set(snapshot.context.number, snapshot);
  const base = { ...state, snapshots };
  if (state.work.kind === "frontier-poll")
    return { state: { ...base, work: null }, completedSweepRows: null };
  const [head, ...tail] = state.work.remaining;
  if (head.number !== snapshot.context.number)
    throw new Error("snapshot does not match sweep head");
  const remaining = nonEmpty(tail);
  if (remaining !== null)
    return {
      state: { ...base, work: { kind: "whole-stack-sweep", remaining } },
      completedSweepRows: null
    };
  const rows = nonEmpty(
    state.queue.flatMap((context) => {
      const row = snapshots.get(context.number);
      return row === void 0 ? [] : [row];
    })
  );
  if (rows === null || rows.length !== state.queue.length)
    throw new Error("sweep completed without every snapshot");
  return {
    state: { ...base, work: null, nextSweepAt: now + options.sweepInterval },
    completedSweepRows: rows
  };
}
function evaluateQueue(state, options) {
  const active = activeRows(state);
  if (active.length === 0) {
    const merged = nonEmpty(
      orderedRows(state).flatMap(
        (row) => row.kind === "merged" ? [
          {
            kind: "merged-pr",
            context: row.context,
            mergedAt: row.facts.mergedAt
          }
        ] : []
      )
    );
    if (merged === null) throw new Error("empty queue cannot complete");
    return { kind: "complete", state, merged };
  }
  const rows = nonEmpty(active);
  if (rows === null) throw new Error("active queue cannot be empty");
  const decision = selectTierMajorStackDecision(rows, options.allowDraft);
  if (decision.kind === "blocker")
    return { kind: "blocker", state, blocker: decision.blocker };
  const frontier = rows[0].context;
  if (state.frontier !== null && state.frontier.number !== frontier.number)
    return {
      kind: "advance",
      state: { ...state, frontier, lastWaitKey: null },
      merged: state.frontier,
      frontier,
      remaining: active.length
    };
  const reason = waitReason(rows[0]) ?? {
    kind: "merge-queue",
    unmergedCount: active.length
  };
  const waitKey = reason.kind === "pending-checks" ? `pending:${frontier.number}:${reason.pending.length}` : reason.kind === "merge-queue" ? `queue:${frontier.number}:${reason.unmergedCount}` : `${reason.kind}:${frontier.number}`;
  return {
    kind: "waiting",
    state: { ...state, frontier, lastWaitKey: waitKey },
    frontier,
    reason,
    emit: state.lastWaitKey !== waitKey
  };
}
async function runQueued(args) {
  let state = createQueueState(args.contexts, args.dependencies.clock.now());
  const stamp = verdictFactory(args.dependencies.clock, "queued-stack");
  const confirmNoChecks = noChecksConfirmer(args.dependencies.clock);
  const confirmCancel = cancelConfirmer(args.dependencies.clock);
  args.dependencies.emit(
    stamp({ kind: "QUEUE", terminal: false, queue: args.contexts })
  );
  const step = async () => {
    state = planQueue(state, args.dependencies.clock.now());
    if (state.work === null) {
      const complete = evaluateQueue(state, args.options);
      if (complete.kind !== "complete")
        throw new Error("queue has no work while active");
      return {
        kind: "terminal",
        verdict: stamp({
          kind: "COMPLETE",
          terminal: true,
          exitCode: 0,
          queue: state.queue,
          merged: complete.merged
        })
      };
    }
    const context = state.work.kind === "whole-stack-sweep" ? state.work.remaining[0] : state.work.frontier;
    const snapshot = await readSnapshot({
      reader: args.dependencies.reader,
      context,
      pendingHistory: "omit",
      allowDraft: args.options.allowDraft,
      confirmNoChecks,
      confirmCancel,
      expectedApps: args.options.expectedApps
    });
    const applied = applyQueueSnapshot(
      state,
      snapshot,
      args.dependencies.clock.now(),
      args.options
    );
    state = applied.state;
    if (applied.completedSweepRows !== null)
      args.dependencies.emit(
        stamp({
          kind: "STATUS",
          terminal: false,
          reason: "whole-stack-sweep",
          rows: applied.completedSweepRows
        })
      );
    if (state.work !== null) return { kind: "continue" };
    const evaluation = evaluateQueue(state, args.options);
    state = evaluation.state;
    switch (evaluation.kind) {
      case "complete":
        return {
          kind: "terminal",
          verdict: stamp({
            kind: "COMPLETE",
            terminal: true,
            exitCode: 0,
            queue: state.queue,
            merged: evaluation.merged
          })
        };
      case "blocker":
        return {
          kind: "terminal",
          verdict: blockerVerdict(stamp, evaluation.blocker)
        };
      case "advance":
        args.dependencies.emit(
          stamp({
            kind: "ADVANCE",
            terminal: false,
            merged: evaluation.merged,
            frontier: evaluation.frontier,
            remaining: evaluation.remaining
          })
        );
        return { kind: "continue" };
      case "waiting":
        if (evaluation.emit)
          args.dependencies.emit(
            stamp({
              kind: "WAITING",
              terminal: false,
              frontier: evaluation.frontier,
              reason: evaluation.reason
            })
          );
        return {
          kind: "sleep",
          seconds: args.options.interval,
          onDeadline: () => stamp({
            kind: "TIMEOUT",
            terminal: true,
            exitCode: 5,
            reason: {
              kind: "queued-stack",
              frontier: evaluation.frontier,
              unmergedCount: activeRows(state).length
            }
          })
        };
      default: {
        const exhaustive = evaluation;
        return exhaustive;
      }
    }
  };
  return pollUntilTerminal({
    dependencies: args.dependencies,
    options: args.options,
    stamp,
    step
  });
}

// watch-pr/render.ts
var renderJson = (verdict) => `${JSON.stringify(verdict)}
`;
function ciCell(row) {
  if (row.kind !== "open") return "\u2014";
  const was = row.ci.hadPreviousPassingCi ? ", was \u2705" : "";
  switch (row.ci.kind) {
    case "ci-clean":
      return "\u2705";
    case "ci-none":
      return "\u2796 no checks";
    case "ci-unreported":
      return "\u23F3 no checks reported yet";
    case "ci-pending":
      return `\u23F3 ${row.ci.pending.length} pending${was}`;
    case "ci-failing":
      return `\u274C ${row.ci.failed.length} failed${row.ci.pending.length ? `, ${row.ci.pending.length} pending` : ""}${was}`;
    case "ci-github-rejected":
      return `\u274C GitHub reports failing checks${was}`;
    default: {
      const exhaustive = row.ci;
      return exhaustive;
    }
  }
}
function reviewCell(row) {
  if (row.kind !== "open") return "\u2014";
  const open = row.threads.length;
  return row.reviewAutomationRunning ? open ? `\u{1F916} running, ${open} open` : "\u{1F916} running" : open ? `\u{1F4DD} ${open} open` : row.facts.reviewDecision === "REVIEW_REQUIRED" ? "\u{1F440} review required" : "\u2705";
}
function mergeCell(row) {
  if (row.kind === "merged") return "\u2705 merged";
  if (row.kind === "closed") return "\u274C closed";
  if (row.facts.isDraft) return "\u23F8 draft";
  if (row.facts.reviewDecision === "CHANGES_REQUESTED")
    return "\u26A0\uFE0F changes requested";
  return row.facts.mergeable === "CONFLICTING" || row.facts.mergeStateStatus === "DIRTY" || row.facts.mergeStateStatus === "CONFLICTING" ? "\u26A0\uFE0F conflict" : row.facts.mergeable === "UNKNOWN" || row.facts.mergeStateStatus === "UNKNOWN" ? "\u23F3 mergeability unknown" : row.facts.mergeStateStatus === "BLOCKED" ? "\u26D4 blocked" : row.facts.mergeStateStatus === "BEHIND" ? "\u26A0\uFE0F behind base" : "\u2705";
}
function renderStatusTable(rows) {
  const lines = ["| PR | CI | Review | Merge |", "| --- | --- | --- | --- |"];
  for (const row of rows) {
    const url = `https://github.com/${row.context.owner}/${row.context.repo}/pull/${row.context.number}`;
    lines.push(
      `| [#${row.context.number}](${url}) | ${ciCell(row)} | ${reviewCell(row)} | ${mergeCell(row)} |`
    );
  }
  return `${lines.join("\n")}
`;
}
function threadLine(thread) {
  const comment = thread.firstComment;
  return [
    thread.id,
    comment?.path ?? "None",
    comment?.line ?? "None",
    comment?.authorLogin ?? "None",
    `isBugBot=${thread.isBugbot}`,
    `bugbotReviewPasses=${thread.bugbotReviewPasses}`,
    (comment?.body ?? "").split(/\r?\n/, 1)[0]?.slice(0, 180) ?? ""
  ].join(" ");
}
function renderBlocker(blocker) {
  switch (blocker.kind) {
    case "merge-conflicts":
      return [
        "BLOCKER: merge-conflicts",
        `pr=${blocker.pr.number}`,
        `mergeable=${blocker.facts.mergeable}`,
        `mergeStateStatus=${blocker.facts.mergeStateStatus}`,
        "action=resolve merge conflicts before waiting for CI"
      ].join("\n");
    case "review-threads":
      return [
        "BLOCKER: review-threads",
        `pr=${blocker.pr.number}`,
        `unresolved=${blocker.threads.length}`,
        ...blocker.threads.map(threadLine)
      ].join("\n");
    case "failing-checks": {
      const failed = blocker.ci.kind === "ci-failing" ? blocker.ci.failed : [];
      const details = failed.map(
        (check) => `${check.name} ${check.reportedState} ${check.description} ${check.link}`
      );
      if (blocker.ci.kind === "ci-github-rejected")
        details.push(
          `mergeStateStatus=${blocker.ci.github.mergeStateStatus}`,
          `headRollupState=${blocker.ci.github.headRollupState}`
        );
      return [
        "BLOCKER: failing-checks",
        `pr=${blocker.pr.number}`,
        `failed=${failed.length}`,
        ...details
      ].join("\n");
    }
    case "merge-gate": {
      const action = blocker.reason === "closed-without-merge" ? "restore or remove the closed PR from the queued stack" : blocker.reason === "draft-pr" ? "mark the PR ready for review before waiting for the merge queue" : blocker.reason === "review-required" ? "get the required approving review" : blocker.reason === "merge-blocked" ? "find the branch protection rule holding the merge (mergeStateStatus=BLOCKED with clean CI)" : blocker.reason === "changes-requested" ? "resolve the changes-requested review before waiting for the merge queue" : blocker.reason === "behind-base" ? "update the branch with its base before waiting for the merge queue (mergeStateStatus=BEHIND)" : blocker.reason;
      return [
        `BLOCKER: ${blocker.reason}`,
        `pr=${blocker.pr.number}`,
        `action=${action}`
      ].join("\n");
    }
    case "status-query":
      return [
        "BLOCKER: status-query",
        `failures=${blocker.failures}`,
        `detail=${blocker.failure.detail}`,
        blocker.failure.kind === "spawn-failed" ? "action=install the command that could not run, or put it on PATH, then rearm" : blocker.failure.kind === "unsupported-gh" ? "action=upgrade GitHub CLI, then rearm" : blocker.failure.kind === "graphql-refused" ? "action=run watch-pr where gh can reach GitHub GraphQL, such as a local session" : "action=verify current PR context, GitHub authentication, and API availability, then rearm"
      ].join("\n");
    default: {
      const exhaustive = blocker;
      return exhaustive;
    }
  }
}
function queuedWithoutRunsLines(ci) {
  if (ci.queuedWithoutRuns.length === 0) return "";
  const apps = ci.queuedWithoutRuns.map((app) => app.slug === null ? app.name : `${app.name} (${app.slug})`).join(", ");
  return `
queuedWithoutRuns=${apps}
note=these apps queued a check suite and started no runs, so they were not counted; if one runs CI for this repository, rerun with --expect-app <slug>`;
}
function renderPretty(verdict) {
  switch (verdict.kind) {
    case "QUEUE":
      return `QUEUE: captured ${verdict.queue.length} PR${verdict.queue.length === 1 ? "" : "s"} bottom-to-top: ${verdict.queue.map((pr) => `#${pr.number}`).join(",")}
`;
    case "STATUS":
      return renderStatusTable(verdict.rows);
    case "WAITING":
      if (verdict.reason.kind === "checks-unreported")
        return `WAITING: frontier=#${verdict.frontier.number}; no checks have reported on the head commit yet
`;
      if (verdict.reason.kind === "mergeability-unknown")
        return `WAITING: frontier=#${verdict.frontier.number}; GitHub has not computed mergeability yet
`;
      return verdict.reason.kind === "pending-checks" ? `WAITING: frontier=#${verdict.frontier.number}; ${verdict.reason.pending.length} check${verdict.reason.pending.length === 1 ? "" : "s"} pending
` : `WAITING: frontier=#${verdict.frontier.number} is blocker-free; waiting for merge queue (${verdict.reason.unmergedCount} PR${verdict.reason.unmergedCount === 1 ? "" : "s"} unmerged)
`;
    case "ADVANCE":
      return `ADVANCE: merged #${verdict.merged.number}; next=#${verdict.frontier.number}; remaining=${verdict.remaining}
`;
    case "RETRY":
      return `RETRY: ${verdict.failure.kind === "snapshot-changed" ? "the PR changed while its status was being read" : "GitHub status query failed"}; retrying in ${verdict.retryInSeconds}s
detail=${verdict.failure.detail}
`;
    case "BLOCKER":
      return `${renderBlocker(verdict.blocker)}
`;
    case "READY": {
      const detail = verdict.scope.kind === "single" && verdict.scope.pr.kind === "ready-pr" ? `
mergeStateStatus=${verdict.scope.pr.proof.ci.github.mergeStateStatus}
reviewDecision=${verdict.scope.pr.proof.gate.reviewDecision}
isDraft=${verdict.scope.pr.proof.gate.draft === "draft-allowed"}${verdict.scope.pr.proof.gate.draft === "draft-allowed" ? "\nnote=draft allowed (--allow-draft); leave draft \u2014 do not mark ready" : ""}${verdict.scope.pr.proof.ci.kind === "ci-none" ? "\nchecks=none reported on the head commit" : ""}${queuedWithoutRunsLines(verdict.scope.pr.proof.ci)}` : "";
      return `READY: no merge conflicts, no unresolved review threads, no failing or pending checks${detail}
`;
    }
    case "COMPLETE":
      return `COMPLETE: queued stack merged (${verdict.queue.length} PR${verdict.queue.length === 1 ? "" : "s"})
`;
    case "TIMEOUT":
      if (verdict.reason.kind === "pending-checks")
        return "TIMEOUT: checks still pending\n";
      if (verdict.reason.kind === "checks-unreported")
        return "TIMEOUT: no checks reported on the head commit yet\n";
      if (verdict.reason.kind === "mergeability-unknown")
        return "TIMEOUT: GitHub has not computed mergeability yet\n";
      if (verdict.reason.kind === "status-unavailable")
        return "TIMEOUT: GitHub status remained unavailable\n";
      return `TIMEOUT: queued stack still has ${verdict.reason.unmergedCount} PR${verdict.reason.unmergedCount === 1 ? "" : "s"} unmerged; frontier=#${verdict.reason.frontier.number}
`;
    default: {
      const exhaustive = verdict;
      return exhaustive;
    }
  }
}

// watch-pr/cli.ts
var { Command, CommanderError, InvalidArgumentError, Option } = await loadCommander();
function positiveNumber(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0)
    throw new InvalidArgumentError("must be greater than zero");
  return parsed;
}
var MAX_SLEEP_SECONDS = (2 ** 31 - 1) / 1e3;
function sleepSeconds(value) {
  const parsed = positiveNumber(value);
  if (parsed > MAX_SLEEP_SECONDS)
    throw new InvalidArgumentError(`must be at most ${MAX_SLEEP_SECONDS}`);
  return parsed;
}
function nonNegativeNumber(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0)
    throw new InvalidArgumentError("must be zero or greater");
  return parsed;
}
function positiveInteger3(value) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0)
    throw new InvalidArgumentError("must be a positive integer");
  return parsed;
}
function prNumber(value) {
  try {
    return parsePrNumber(Number(value.replace(/^#/, "")));
  } catch {
    throw new InvalidArgumentError("must be a positive integer");
  }
}
function stackPrList(value) {
  const numbers = value.split(",").map((part) => prNumber(part.trim()));
  if (new Set(numbers).size !== numbers.length)
    throw new InvalidArgumentError("contains a duplicate PR");
  const parsed = nonEmpty(numbers);
  if (parsed === null) throw new InvalidArgumentError("cannot be empty");
  return parsed;
}
function appSlugs(value, previous) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value))
    throw new InvalidArgumentError(
      "must be a GitHub App slug, such as azure-pipelines"
    );
  return [...previous ?? [], value];
}
function commitSha(value) {
  if (!/^[0-9a-f]{7,40}$/i.test(value))
    throw new InvalidArgumentError(
      "must be a commit SHA of 7 to 40 hex digits"
    );
  return value.toLowerCase();
}
function parseArgs(argv, io) {
  const program = new Command("watch-pr").description(
    "Watch one pull request, a connected stack, or an immutable queued stack.\nJSON (NDJSON while polling) is the default; --pretty renders human text."
  ).configureOutput({ writeOut: io.stdout, writeErr: io.stderr }).exitOverride().option("--owner <owner>", "GitHub repository owner").option("--repo <repo>", "GitHub repository name").option("--pr <number>", "pull request number", prNumber).addOption(
    new Option("--stack", "watch the connected open stack").default(false).conflicts("queuedStack")
  ).option(
    "--queued-stack",
    "watch the captured stack until all PRs merge",
    false
  ).option(
    "--stack-prs <n,...>",
    "frozen bottom-to-top queue (queued mode only)",
    stackPrList
  ).option(
    "--interval <seconds>",
    `poll interval; a PR with no checks takes ${NO_CHECKS_CONFIRM_SECONDS} seconds to confirm whatever this is`,
    sleepSeconds,
    60
  ).option(
    "--sweep-interval <seconds>",
    "whole-stack sweep interval",
    positiveNumber,
    300
  ).option(
    "--timeout <seconds>",
    "deadline; 0 disables it",
    nonNegativeNumber,
    0
  ).option(
    "--max-query-errors <count>",
    "consecutive query-error budget",
    positiveInteger3,
    5
  ).option(
    "--status-only",
    "print one status table and exit; exit 0 means the table was read, not that the PR is ready",
    false
  ).option("--allow-draft", "do not treat a draft as a merge gate", false).option(
    "--expect-app <slug>",
    "a GitHub App that runs CI here; a suite it has queued on the head with no runs counts as pending, and an app that never runs waits until --timeout, which is off by default (repeatable)",
    appSlugs
  ).option(
    "--head <sha>",
    "the commit just pushed to the PR's branch; reads retry until GitHub first reports it",
    commitSha
  ).option("--pretty", "render human text instead of JSON", false);
  program.parse(argv, { from: "user" });
  const raw3 = program.opts();
  if (raw3.stackPrs !== void 0 && !raw3.queuedStack)
    program.error("error: --stack-prs requires --queued-stack");
  if (raw3.head !== void 0 && (raw3.stack || raw3.queuedStack))
    program.error(
      "error: --head watches one PR, so it cannot be used with --stack or --queued-stack"
    );
  return {
    owner: raw3.owner ?? null,
    repo: raw3.repo ?? null,
    pr: raw3.pr ?? null,
    mode: raw3.queuedStack ? "queued-stack" : raw3.stack ? "stack" : "single",
    stackPrs: raw3.stackPrs ?? [],
    statusOnly: raw3.statusOnly,
    pretty: raw3.pretty,
    polling: {
      interval: raw3.interval,
      sweepInterval: raw3.sweepInterval,
      timeout: raw3.timeout,
      maxQueryErrors: raw3.maxQueryErrors,
      allowDraft: raw3.allowDraft,
      expectedApps: raw3.expectApp,
      expectedHead: raw3.head
    }
  };
}
function realRuntime(timeout) {
  const deadline = new WatchDeadline(timeout, () => performance.now() / 1e3);
  const gh = new GhGitHubReader(deadline);
  return {
    deadline,
    reader: new FallbackGitHubReader(gh, new CloudSessionReader(deadline, gh)),
    clock: {
      now: () => performance.now() / 1e3,
      observedAt: () => (/* @__PURE__ */ new Date()).toISOString(),
      sleep: async (seconds) => {
        await delay(seconds * 1e3);
      }
    },
    stdout: (value) => process.stdout.write(value),
    stderr: (value) => process.stderr.write(value)
  };
}
async function main(argv, supplied) {
  let options;
  try {
    options = parseArgs(
      argv,
      supplied ?? {
        stdout: (value) => process.stdout.write(value),
        stderr: (value) => process.stderr.write(value)
      }
    );
  } catch (error) {
    if (!(error instanceof CommanderError)) throw error;
    return error.exitCode === 0 ? 0 : 64;
  }
  const runtime = supplied ?? realRuntime(options.polling.timeout);
  const render = options.pretty ? renderPretty : renderJson;
  const emit = (verdict2) => runtime.stdout(render(verdict2));
  let contexts;
  try {
    const seed = await resolveContext({
      reader: runtime.reader,
      owner: options.owner,
      repo: options.repo,
      pr: options.pr ?? options.stackPrs[0] ?? null
    });
    contexts = nonEmpty(options.stackPrs.map((number) => ({ ...seed, number }))) ?? (options.mode === "single" ? [seed] : await discoverStack(runtime.reader, seed));
  } catch (error) {
    if (!(error instanceof WatcherQueryError) && !(error instanceof DeadlineExceeded))
      throw error;
    const verdict2 = error instanceof DeadlineExceeded ? deadlineVerdict(verdictFactory(runtime.clock, options.mode)) : statusQueryVerdict(
      verdictFactory(runtime.clock, options.mode),
      1,
      error.failure
    );
    runtime.stdout(render(verdict2));
    return verdict2.exitCode;
  }
  const dependencies = {
    reader: runtime.reader,
    clock: runtime.clock,
    emit,
    deadline: runtime.deadline
  };
  const verdict = options.mode === "queued-stack" && !options.statusOnly ? await runQueued({ dependencies, contexts, options: options.polling }) : await runSimple({
    dependencies,
    contexts,
    mode: options.mode,
    statusOnly: options.statusOnly,
    options: options.polling
  });
  runtime.stdout(render(verdict));
  return verdict.exitCode;
}

// watch-pr/shipping-cli.ts
import { readFile } from "node:fs/promises";

// watch-pr/shipping.ts
var STATES = ["OPEN", "CLOSED", "MERGED"];
function parseLandingRecord(value) {
  const record3 = object(value, "landing record");
  const pending = object(record3.pending, "pending merges");
  const autoMerge = flag(pending.autoMerge, "autoMerge state");
  return {
    revision: parseLandingRevision(record3.revision),
    pullRequestId: nonEmptyText(record3.pullRequestId, "pullRequestId"),
    state: oneOf(record3.state, STATES, "PR state"),
    pending: {
      autoMerge,
      queueEntryId: nullableText(pending.queueEntryId, "queueEntryId")
    },
    mergeCommitOid: nullableText(record3.mergeCommitOid, "mergeCommitOid")
  };
}
function unavailable(error) {
  return {
    kind: "unavailable",
    detail: error instanceof Error ? error.message : String(error)
  };
}
async function inspectLanding(service, context) {
  try {
    return { kind: "inspected", record: await service.inspect(context) };
  } catch (error) {
    return unavailable(error);
  }
}
async function cancelPending(service, expected) {
  const mismatch = (record3) => {
    if (record3.state !== "OPEN") return { kind: "not-open", record: record3 };
    if (record3.pullRequestId !== expected.pullRequestId || !sameLandingRevision(record3.revision, expected.revision))
      return { kind: "changed", expected, observed: record3 };
    return null;
  };
  if (expected.state !== "OPEN") return { kind: "not-open", record: expected };
  try {
    let record3 = await service.inspect(expected.revision.context);
    let refusal = mismatch(record3);
    if (refusal) return refusal;
    if (record3.pending.autoMerge) {
      await service.disableAutoMerge(record3.pullRequestId);
      record3 = await service.inspect(expected.revision.context);
      refusal = mismatch(record3);
      if (refusal) return refusal;
    }
    if (record3.pending.queueEntryId !== null) {
      await service.dequeue(record3.pullRequestId);
    }
    record3 = await service.inspect(expected.revision.context);
    refusal = mismatch(record3);
    if (refusal) return refusal;
    if (record3.pending.autoMerge || record3.pending.queueEntryId !== null)
      return { kind: "still-pending", record: record3 };
    return { kind: "cancelled", record: record3 };
  } catch (error) {
    return unavailable(error);
  }
}
var INSPECT_QUERY = `query Landing($owner:String!,$repo:String!,$pr:Int!) {
  repository(owner:$owner,name:$repo) {
    pullRequest(number:$pr) {
      id state headRefOid baseRefName baseRefOid
      baseRef { target { oid } }
      autoMergeRequest { enabledAt }
      mergeQueueEntry { id }
      mergeCommit { oid }
    }
  }
}`;
function data(value) {
  const response = object(value, "GraphQL response");
  if (response.errors !== void 0) throw new Error("GraphQL returned errors");
  return object(response.data, "GraphQL data");
}
var GhShippingService = class {
  constructor(execute) {
    this.execute = execute;
  }
  async inspect(context) {
    const response = data(
      await this.execute([
        "gh",
        "api",
        "graphql",
        "-f",
        `query=${INSPECT_QUERY}`,
        "-f",
        `owner=${context.owner}`,
        "-f",
        `repo=${context.repo}`,
        "-F",
        `pr=${context.number}`
      ])
    );
    const fields = object(
      object(response.repository, "repository").pullRequest,
      "pullRequest"
    );
    const state = oneOf(fields.state, STATES, "PR state");
    const currentBaseOid = baseRefTargetOid(fields.baseRef);
    const autoMerge = fields.autoMergeRequest === null ? false : Boolean(
      nonEmptyText(
        object(fields.autoMergeRequest, "autoMergeRequest").enabledAt,
        "enabledAt"
      )
    );
    const queueEntryId = fields.mergeQueueEntry === null ? null : nonEmptyText(
      object(fields.mergeQueueEntry, "mergeQueueEntry").id,
      "queue entry id"
    );
    return {
      revision: {
        context,
        headRefOid: nonEmptyText(fields.headRefOid, "headRefOid"),
        baseRefName: nonEmptyText(fields.baseRefName, "baseRefName"),
        baseRefOid: nonEmptyText(
          state === "OPEN" ? currentBaseOid : currentBaseOid ?? fields.baseRefOid,
          "baseRef.target.oid"
        )
      },
      pullRequestId: nonEmptyText(fields.id, "pull request id"),
      state,
      pending: { autoMerge, queueEntryId },
      mergeCommitOid: fields.mergeCommit === null ? null : nonEmptyText(
        object(fields.mergeCommit, "mergeCommit").oid,
        "merge commit oid"
      )
    };
  }
  async disableAutoMerge(id) {
    const result = data(
      await this.execute([
        "gh",
        "api",
        "graphql",
        "-f",
        "query=mutation($id:ID!) { disablePullRequestAutoMerge(input:{pullRequestId:$id}) { clientMutationId } }",
        "-f",
        `id=${id}`
      ])
    );
    object(result.disablePullRequestAutoMerge, "disablePullRequestAutoMerge");
  }
  async dequeue(id) {
    const result = data(
      await this.execute([
        "gh",
        "api",
        "graphql",
        "-f",
        "query=mutation($id:ID!) { dequeuePullRequest(input:{id:$id}) { clientMutationId } }",
        "-f",
        `id=${id}`
      ])
    );
    object(result.dequeuePullRequest, "dequeuePullRequest");
  }
};

// watch-pr/shipping-cli.ts
var { Command: Command2, CommanderError: CommanderError2 } = await loadCommander();
async function main2(argv) {
  let result;
  const deadline = new WatchDeadline(60, () => performance.now() / 1e3);
  const service = new GhShippingService((args) => runJson(args, deadline));
  const cli = new Command2("ship-pr").exitOverride();
  cli.description(
    "Inspect a landing record or cancel its pending merge mechanisms. Never merges or rewrites branches."
  );
  cli.command("inspect").requiredOption("--repo <owner/repo>").requiredOption("--pr <number>").action(async (options) => {
    const parts = options.repo.split("/");
    if (parts.length !== 2) throw new Error("--repo must be owner/repo");
    const context = parseContext({
      owner: parts[0],
      repo: parts[1],
      number: Number(options.pr)
    });
    result = await inspectLanding(service, context);
  });
  cli.command("cancel-pending").requiredOption(
    "--record <file>",
    "JSON output from inspect or a successful cancellation"
  ).action(async (options) => {
    const input = object(
      JSON.parse(await readFile(options.record, "utf8")),
      "saved inspection"
    );
    if (input.kind !== "inspected" && input.kind !== "cancelled")
      throw new Error(
        "record must contain a successful inspection or cancellation"
      );
    result = await cancelPending(service, parseLandingRecord(input.record));
  });
  try {
    await cli.parseAsync(argv, { from: "user" });
    if (!result) return 64;
  } catch (error) {
    if (error instanceof CommanderError2) return error.exitCode === 0 ? 0 : 64;
    result = {
      kind: "unavailable",
      detail: error instanceof Error ? error.message : String(error)
    };
  }
  process.stdout.write(`${JSON.stringify(result)}
`);
  return result.kind === "inspected" || result.kind === "cancelled" ? 0 : 1;
}
export {
  main2 as ship,
  main as watch
};
