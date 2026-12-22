// oxlint-disable effecttsgo/node-builtin-import -- tests the audit against temporary git repositories.
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { expect, it } from "vite-plus/test";

import { auditForkSync, formatForkSyncAudit } from "./fork-sync-audit.ts";

const git = (root: string, args: ReadonlyArray<string>): string =>
  NodeChildProcess.execFileSync(
    "git",
    [
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    {
      cwd: root,
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: "/dev/null",
      },
    },
  ).trim();

const writeFile = async (root: string, filePath: string, contents: string) => {
  const fullPath = NodePath.join(root, filePath);
  await NodeFSP.mkdir(NodePath.dirname(fullPath), { recursive: true });
  await NodeFSP.writeFile(fullPath, contents);
};

const commit = (root: string, message: string): string => {
  git(root, ["add", "-A"]);
  git(root, ["commit", "-m", message]);
  return git(root, ["rev-parse", "HEAD"]);
};

it("flags dropped fork lines, shrunken files, and deleted fork tests", async () => {
  const root = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "fork-sync-audit-"));
  try {
    git(root, ["init", "-b", "main"]);
    const baseFiles: Record<string, string> = {
      "keep.ts": "export const keep = true;\n",
      "lost.ts": "export const lost = true;\n",
      "shrink.ts": "export const shrink = true;\n",
      "absorbed.ts": "export const absorbed = true;\n",
      "deleted.test.ts": "it('base', () => {});\n",
      "kept.test.ts": "it('base kept', () => {});\n",
      "apps/web/src/i18n/translations/en.json": '{"value":"base"}\n',
    };
    for (const [filePath, contents] of Object.entries(baseFiles)) {
      await writeFile(root, filePath, contents);
    }
    const base = commit(root, "base");

    await writeFile(root, "keep.ts", "export const keep = true;\nexport const forkKept = true;\n");
    await writeFile(
      root,
      "lost.ts",
      "export const lost = true;\nexport const forkLostOne = true;\nexport const forkLostTwo = true;\n",
    );
    await writeFile(
      root,
      "shrink.ts",
      "export const shrink = true;\nexport const forkShrinkOne = true;\nexport const forkShrinkTwo = true;\n",
    );
    await writeFile(
      root,
      "absorbed.ts",
      "export const absorbed = true;\nexport const shared = true;\n",
    );
    await writeFile(root, "deleted.test.ts", "it('base', () => {});\nit('fork', () => {});\n");
    await writeFile(
      root,
      "kept.test.ts",
      "it('base kept', () => {});\nit('fork kept', () => {});\n",
    );
    await writeFile(
      root,
      "apps/web/src/i18n/translations/en.json",
      '{"value":"base","fork":"catalog"}\n',
    );
    const preSync = commit(root, "fork changes");

    git(root, ["checkout", "-b", "upstream", base]);
    await writeFile(
      root,
      "absorbed.ts",
      "export const absorbed = true;\nexport const shared = true;\n",
    );
    await writeFile(root, "lost.ts", "export const lost = true;\nexport const upstream = true;\n");
    const upstream = commit(root, "upstream changes");

    git(root, ["checkout", "-b", "merged", upstream]);
    await writeFile(root, "keep.ts", "export const keep = true;\nexport const forkKept = true;\n");
    await writeFile(root, "lost.ts", "export const lost = true;\nexport const upstream = true;\n");
    await writeFile(
      root,
      "shrink.ts",
      "export const shrink = true;\nexport const forkShrinkOne = true;\n",
    );
    await writeFile(
      root,
      "absorbed.ts",
      "export const absorbed = true;\nexport const shared = true;\n",
    );
    await NodeFSP.rm(NodePath.join(root, "deleted.test.ts"));
    await writeFile(
      root,
      "kept.test.ts",
      "it('base kept', () => {});\nit('fork kept', () => {});\n",
    );
    await writeFile(root, "apps/web/src/i18n/translations/en.json", '{"value":"base"}\n');
    const merged = commit(root, "merged");

    const result = await auditForkSync({ root, preSync, upstream, merged });
    const byPath = new Map(result.findings.map((finding) => [finding.path, finding]));
    expect([...byPath.keys()].sort()).toEqual([
      "absorbed.ts",
      "deleted.test.ts",
      "lost.ts",
      "shrink.ts",
    ]);
    expect(byPath.get("lost.ts")).toMatchObject({
      kind: "shrank",
      droppedLineCount: 2,
      absorbedLineCount: 0,
    });
    expect(byPath.get("shrink.ts")).toMatchObject({
      kind: "shrank",
      droppedLineCount: 1,
      absorbedLineCount: 0,
    });
    expect(byPath.get("absorbed.ts")).toMatchObject({
      kind: "shrank",
      droppedLineCount: 0,
      absorbedLineCount: 1,
    });
    expect(byPath.get("deleted.test.ts")).toMatchObject({
      kind: "deleted-fork-test",
      after: null,
    });
    expect(result.forkTests).toEqual(["kept.test.ts"]);
    expect(result.deletedForkTests).toEqual(["deleted.test.ts"]);

    const report = formatForkSyncAudit(result);
    expect(report).toContain("Fork contribution needs disposition (4)");
    expect(report).toContain("[deleted-fork-test] deleted.test.ts");
    expect(report).toContain("dropped (2)");
    expect(report).toContain("absorbed by upstream (1)");
    expect(report).toContain("Fork test files to run (1)");
  } finally {
    await NodeFSP.rm(root, { recursive: true, force: true });
  }
});
