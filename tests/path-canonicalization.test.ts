import assert from "node:assert/strict";
import test from "node:test";
import { canonicalizeRepoPath, WRITE_PATH_DENYLIST } from "../src/constants.ts";

const denied = (p: string) => {
  const c = canonicalizeRepoPath(p);
  return c !== undefined && WRITE_PATH_DENYLIST.some((rx) => rx.test(c));
};

test("plain prohibited paths are unchanged and denied", () => {
  assert.equal(canonicalizeRepoPath("06_ip_legal/notes.md"), "06_ip_legal/notes.md");
  assert.equal(denied("06_ip_legal/notes.md"), true);
  assert.equal(denied("00_governance/constitution/v1.md"), true);
  assert.equal(denied("00_governance/claude/manifest.json"), true);
});

test("leading slashes and duplicate slashes cannot evade the denylist", () => {
  assert.equal(canonicalizeRepoPath("/06_ip_legal/notes.md"), "06_ip_legal/notes.md");
  assert.equal(denied("/06_ip_legal/notes.md"), true);
  assert.equal(denied("//06_ip_legal//notes.md"), true);
});

test("dot segments resolve before the denylist test", () => {
  assert.equal(canonicalizeRepoPath("vault/../06_ip_legal/notes.md"), "06_ip_legal/notes.md");
  assert.equal(denied("vault/../06_ip_legal/notes.md"), true);
  assert.equal(denied("./06_ip_legal/./notes.md"), true);
  assert.equal(denied("00_governance/claude/../constitution/v1.md"), true);
});

test("backslashes are treated as separators", () => {
  assert.equal(canonicalizeRepoPath("06_ip_legal\\notes.md"), "06_ip_legal/notes.md");
  assert.equal(denied("06_ip_legal\\notes.md"), true);
});

test("root-escaping and empty paths are refused (undefined)", () => {
  assert.equal(canonicalizeRepoPath("../06_ip_legal/notes.md"), undefined);
  assert.equal(canonicalizeRepoPath("vault/../../06_ip_legal/notes.md"), undefined);
  assert.equal(canonicalizeRepoPath(""), undefined);
  assert.equal(canonicalizeRepoPath("/"), undefined);
  assert.equal(canonicalizeRepoPath("."), undefined);
});

test(".git segments stay denied after canonicalization", () => {
  assert.equal(denied("vault/muse/../.git/config"), true);
  assert.equal(denied("vault/.git/config"), true);
});

test("ordinary governed paths pass through intact", () => {
  assert.equal(canonicalizeRepoPath("vault/muse/notes/day.md"), "vault/muse/notes/day.md");
  assert.equal(denied("vault/muse/notes/day.md"), false);
  // A `..` that stays inside the repo and out of the denylist is fine.
  assert.equal(canonicalizeRepoPath("vault/muse/../grok/x.md"), "vault/grok/x.md");
});
