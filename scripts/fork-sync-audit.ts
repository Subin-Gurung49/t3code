// oxlint-disable effecttsgo/node-builtin-import -- repository sync audit runs as plain Node tooling.
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeProcess from "node:process";
import * as NodeURL from "node:url";

export interface ContributionCounts {
  readonly added: number;
  readonly deleted: number;
}

export interface ForkSyncFinding {
  readonly path: string;
  readonly kind: "shrank" | "deleted-fork-file" | "deleted-fork-test";
  readonly before: ContributionCounts;
  readonly after: ContributionCounts | null;
  readonly droppedLineCount: number;
  readonly droppedLines: ReadonlyArray<string>;
  readonly absorbedLineCount: number;
  readonly absorbedLines: ReadonlyArray<string>;
}

export interface ForkSyncAuditResult {
  readonly oldBase: string;
  readonly preSync: string;
  readonly upstream: string;
  readonly merged: string | null;
  readonly findings: ReadonlyArray<ForkSyncFinding>;
  readonly forkTests: ReadonlyArray<string>;
  readonly deletedForkTests: ReadonlyArray<string>;
}

export interface ForkSyncAuditInput {
  readonly root: string;
  readonly preSync: string;
  readonly upstream: string;
  /** Merge commit or tree to audit. Omit to audit the working tree during an in-progress merge. */
  readonly merged?: string | undefined;
  readonly oldBase?: string | undefined;
}

const TEST_PATH = /\.(test|spec)\.(ts|tsx|js|jsx|mjs|cjs)$/;
const SAMPLE_LINE_LIMIT = 3;
const SAMPLE_LINE_LENGTH = 140;
const GIT_ENV = { ...NodeProcess.env, GIT_OPTIONAL_LOCKS: "0" };
const MAX_BUFFER = 128 * 1024 * 1024;

const runGit = (root: string, args: ReadonlyArray<string>): string =>
  NodeChildProcess.execFileSync("git", args, {
    cwd: root,
    env: GIT_ENV,
    encoding: "utf8",
    maxBuffer: MAX_BUFFER,
  });

const gitText = (root: string, args: ReadonlyArray<string>): string => runGit(root, args).trim();

const gitRefExists = (root: string, ref: string, filePath: string): boolean => {
  try {
    NodeChildProcess.execFileSync("git", ["cat-file", "-e", `${ref}:${filePath}`], {
      cwd: root,
      env: GIT_ENV,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
};

const worktreeFileExists = async (root: string, filePath: string): Promise<boolean> => {
  try {
    await NodeFSP.access(NodePath.join(root, filePath));
    return true;
  } catch {
    return false;
  }
};

const readSourceLines = async (
  root: string,
  ref: string | undefined,
  filePath: string,
): Promise<ReadonlySet<string>> => {
  let text: string;
  if (ref === undefined) {
    try {
      text = await NodeFSP.readFile(NodePath.join(root, filePath), "utf8");
    } catch {
      return new Set();
    }
  } else if (gitRefExists(root, ref, filePath)) {
    text = runGit(root, ["show", `${ref}:${filePath}`]);
  } else {
    return new Set();
  }
  return new Set(
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0),
  );
};

const countLines = (lines: ReadonlyArray<string>): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  return counts;
};

const isAuditableLine = (line: string): boolean =>
  line.length > 0 && !/^[\s{}()[\];,]*$/.test(line) && !/^(\/\/|\/\*|\*|\*\/)/.test(line);

const normalizeAddedLine = (line: string): string => line.trimEnd().trim();

const parseNumstat = (output: string): ContributionCounts => {
  const line = output.split("\n")[0]?.trim();
  if (!line) return { added: 0, deleted: 0 };
  const [added, deleted] = line.split("\t");
  return {
    added: added === undefined || added === "-" ? 0 : Number(added),
    deleted: deleted === undefined || deleted === "-" ? 0 : Number(deleted),
  };
};

const contributionCounts = (
  root: string,
  from: string,
  to: string | undefined,
  filePath: string,
): ContributionCounts => {
  const args = ["diff", "--numstat", "--no-renames", from];
  if (to !== undefined) args.push(to);
  args.push("--", filePath);
  return parseNumstat(runGit(root, args));
};

const addedLines = (
  root: string,
  from: string,
  to: string | undefined,
  filePath: string,
): ReadonlyArray<string> => {
  const args = ["diff", "--no-ext-diff", "--no-color", "--unified=0", "--no-renames", from];
  if (to !== undefined) args.push(to);
  args.push("--", filePath);
  const diff = runGit(root, args);
  return diff
    .split(/\r?\n/)
    .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
    .map((line) => normalizeAddedLine(line.slice(1)))
    .filter(isAuditableLine);
};

const listChangedFiles = (root: string, from: string, to: string): ReadonlyArray<string> =>
  runGit(root, ["diff", "--name-only", "--no-renames", "-z", from, to])
    .split("\0")
    .filter((filePath) => filePath.length > 0);

const isIgnoredPath = (filePath: string): boolean =>
  filePath === "pnpm-lock.yaml" || /\/i18n\/translations\/[^/]+\.json$/.test(filePath);

const sampleLine = (line: string): string =>
  line.length > SAMPLE_LINE_LENGTH ? `${line.slice(0, SAMPLE_LINE_LENGTH)}…` : line;

export async function auditForkSync(input: ForkSyncAuditInput): Promise<ForkSyncAuditResult> {
  const oldBase =
    input.oldBase ?? gitText(input.root, ["merge-base", input.preSync, input.upstream]);
  const changedFiles = listChangedFiles(input.root, oldBase, input.preSync);
  const findings: ForkSyncFinding[] = [];
  const forkTests: string[] = [];
  const deletedForkTests: string[] = [];

  for (const filePath of changedFiles) {
    if (isIgnoredPath(filePath)) continue;
    const before = contributionCounts(input.root, oldBase, input.preSync, filePath);
    if (before.added + before.deleted === 0) continue;
    const isTest = TEST_PATH.test(filePath);
    const mergedExists =
      input.merged === undefined
        ? await worktreeFileExists(input.root, filePath)
        : gitRefExists(input.root, input.merged, filePath);

    if (!mergedExists) {
      findings.push({
        path: filePath,
        kind: isTest ? "deleted-fork-test" : "deleted-fork-file",
        before,
        after: null,
        droppedLineCount: 0,
        droppedLines: [],
        absorbedLineCount: 0,
        absorbedLines: [],
      });
      if (isTest) deletedForkTests.push(filePath);
      continue;
    }
    if (isTest) forkTests.push(filePath);

    const after = contributionCounts(input.root, input.upstream, input.merged, filePath);
    const preLines = addedLines(input.root, oldBase, input.preSync, filePath);
    const postLines = addedLines(input.root, input.upstream, input.merged, filePath);
    const postCounts = countLines(postLines);
    const upstreamLines = await readSourceLines(input.root, input.upstream, filePath);
    const mergedLines = await readSourceLines(input.root, input.merged, filePath);

    let droppedLineCount = 0;
    let absorbedLineCount = 0;
    const droppedLines: string[] = [];
    const absorbedLines: string[] = [];

    for (const line of preLines) {
      const remaining = postCounts.get(line) ?? 0;
      if (remaining > 0) {
        postCounts.set(line, remaining - 1);
        continue;
      }
      if (upstreamLines.has(line)) {
        absorbedLineCount += 1;
        if (absorbedLines.length < SAMPLE_LINE_LIMIT) absorbedLines.push(sampleLine(line));
        continue;
      }
      if (mergedLines.has(line)) continue;
      droppedLineCount += 1;
      if (droppedLines.length < SAMPLE_LINE_LIMIT) droppedLines.push(sampleLine(line));
    }

    const countsShrank = after.added < before.added || after.deleted < before.deleted;
    if (droppedLineCount > 0 || absorbedLineCount > 0 || countsShrank) {
      findings.push({
        path: filePath,
        kind: "shrank",
        before,
        after,
        droppedLineCount,
        droppedLines,
        absorbedLineCount,
        absorbedLines,
      });
    }
  }

  return {
    oldBase,
    preSync: input.preSync,
    upstream: input.upstream,
    merged: input.merged ?? null,
    findings,
    forkTests,
    deletedForkTests,
  };
}

export function formatForkSyncAudit(result: ForkSyncAuditResult): string {
  const short = (ref: string) => ref.slice(0, 12);
  const lines = [
    `Fork sync audit: pre-sync ${short(result.preSync)} (base ${short(result.oldBase)}) -> upstream ${short(result.upstream)} -> ${result.merged ? short(result.merged) : "working tree"}`,
  ];
  if (result.findings.length === 0) {
    lines.push("No fork contribution shrink or deleted fork files detected.");
  } else {
    lines.push(`Fork contribution needs disposition (${result.findings.length}):`);
    for (const finding of result.findings) {
      const after = finding.after ? `+${finding.after.added}/-${finding.after.deleted}` : "deleted";
      lines.push(
        `  - [${finding.kind}] ${finding.path}: +${finding.before.added}/-${finding.before.deleted} -> ${after}`,
      );
      if (finding.droppedLineCount > 0) {
        lines.push(
          `      dropped (${finding.droppedLineCount}): ${finding.droppedLines.join(" | ")}`,
        );
      }
      if (finding.absorbedLineCount > 0) {
        lines.push(
          `      absorbed by upstream (${finding.absorbedLineCount}): ${finding.absorbedLines.join(" | ")}`,
        );
      }
    }
    lines.push(
      "Disposition every row in the merge commit message: restored, upstream now owns it (update scripts/fork-divergences.json), or dropped on purpose.",
    );
  }
  if (result.forkTests.length > 0) {
    lines.push(`Fork test files to run (${result.forkTests.length}):`);
    for (const filePath of result.forkTests) lines.push(`  - ${filePath}`);
  }
  if (result.deletedForkTests.length > 0) {
    lines.push(
      `Deleted fork test files (${result.deletedForkTests.length}): ${result.deletedForkTests.join(", ")}`,
    );
  }
  return `${lines.join("\n")}\n`;
}

interface CliOptions {
  readonly merge?: string | undefined;
  readonly preSync?: string | undefined;
  readonly upstream?: string | undefined;
  readonly merged?: string | undefined;
  readonly json: boolean;
  readonly failOnFindings: boolean;
}

const parseCli = (argv: ReadonlyArray<string>): CliOptions => {
  let merge: string | undefined;
  let preSync: string | undefined;
  let upstream: string | undefined;
  let merged: string | undefined;
  let json = false;
  let failOnFindings = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--json") {
      json = true;
    } else if (arg === "--fail-on-findings") {
      failOnFindings = true;
    } else if (
      arg === "--merge" ||
      arg === "--pre-sync" ||
      arg === "--upstream" ||
      arg === "--merged"
    ) {
      const value = argv[index + 1];
      if (value === undefined) throw new Error(`Missing value for ${arg}`);
      index += 1;
      if (arg === "--merge") merge = value;
      if (arg === "--pre-sync") preSync = value;
      if (arg === "--upstream") upstream = value;
      if (arg === "--merged") merged = value;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { merge, preSync, upstream, merged, json, failOnFindings };
};

async function main(): Promise<void> {
  const root = NodeURL.fileURLToPath(new URL("../", import.meta.url));
  const options = parseCli(NodeProcess.argv.slice(2));
  let preSync: string;
  let upstream: string;
  let merged = options.merged;

  if (options.merge !== undefined) {
    const parents = gitText(root, ["rev-list", "--parents", "-n", "1", options.merge]).split(" ");
    if (parents.length < 3) {
      throw new Error(`${options.merge} is not a merge commit with a fork and upstream parent.`);
    }
    preSync = parents[1]!;
    upstream = parents[2]!;
    merged = options.merge;
  } else if (options.preSync !== undefined && options.upstream !== undefined) {
    preSync = options.preSync;
    upstream = options.upstream;
  } else if (options.preSync === undefined && options.upstream === undefined) {
    preSync = gitText(root, ["rev-parse", "HEAD"]);
    try {
      upstream = gitText(root, ["rev-parse", "--verify", "MERGE_HEAD"]);
    } catch {
      throw new Error(
        "No merge is in progress. Pass --merge <commit>, or --pre-sync <sha> --upstream <sha> [--merged <sha>].",
      );
    }
    merged = undefined;
  } else {
    throw new Error("Pass both --pre-sync and --upstream, or use --merge <commit>.");
  }

  const result = await auditForkSync({ root, preSync, upstream, merged });
  if (options.json) {
    NodeProcess.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    NodeProcess.stdout.write(formatForkSyncAudit(result));
  }
  if (options.failOnFindings && result.findings.length > 0) NodeProcess.exit(1);
}

const isMain = NodeProcess.argv[1] === NodeURL.fileURLToPath(import.meta.url);
if (isMain) {
  try {
    await main();
  } catch (error) {
    NodeProcess.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    NodeProcess.exit(1);
  }
}
