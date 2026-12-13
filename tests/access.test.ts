import { describe, it } from "node:test";
import assert from "node:assert/strict";

/**
 * Price-key access tiers (operator ruling, 2026-11-30).
 *
 * Env MUST be set before src/server.js (and therefore src/constants.ts,
 * which reads GITHUB_WRITE_TOKEN at module load) is imported — hence the
 * dynamic imports below. Each test file runs in its own process under
 * `tsx --test`, so this env does not leak into the other suites.
 */
process.env.GITHUB_WRITE_TOKEN = "tier-test-write-token";
process.env.VAULT_MASTER_KEY = "master-secret-aaa";
process.env.VAULT_PAID_KEYS = "paid-secret-111, paid-secret-222";

const access = await import("../src/access.js");
const { createServer } = await import("../src/server.js");
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import(
  "@modelcontextprotocol/sdk/inMemory.js"
);

type Tier = access.AccessTier;

const PAID_DENIAL = /requires paid access/;
const MASTER_DENIAL = /requires the master key/;

function assertNotTierDenied(text: string, what: string): void {
  assert.ok(!PAID_DENIAL.test(text), `${what}: unexpectedly paid-denied: ${text}`);
  assert.ok(!MASTER_DENIAL.test(text), `${what}: unexpectedly master-denied: ${text}`);
}

// ---------------------------------------------------------------------------
// Unit: tier resolution and path gates
// ---------------------------------------------------------------------------

describe("resolveTier", () => {
  it("resolves no key and empty key to free", () => {
    assert.equal(access.resolveTier(undefined), "free");
    assert.equal(access.resolveTier(null), "free");
    assert.equal(access.resolveTier(""), "free");
  });

  it("resolves the exact master key to master", () => {
    assert.equal(access.resolveTier("master-secret-aaa"), "master");
  });

  it("resolves a near-miss master key to free, not master", () => {
    assert.equal(access.resolveTier("master-secret-aab"), "free");
    assert.equal(access.resolveTier("master-secret-aa"), "free");
    assert.equal(access.resolveTier("master-secret-aaa "), "free");
  });

  it("resolves issued paid keys to paid", () => {
    assert.equal(access.resolveTier("paid-secret-111"), "paid");
    assert.equal(access.resolveTier("paid-secret-222"), "paid");
  });

  it("resolves unknown keys to free", () => {
    assert.equal(access.resolveTier("some-random-key"), "free");
  });

  it("master wins when a value is dual-listed as paid", () => {
    const prev = process.env.VAULT_PAID_KEYS;
    process.env.VAULT_PAID_KEYS = "master-secret-aaa,paid-secret-111";
    try {
      assert.equal(access.resolveTier("master-secret-aaa"), "master");
    } finally {
      process.env.VAULT_PAID_KEYS = prev;
    }
  });

  it("with no key env configured, everything resolves free", () => {
    const prevMaster = process.env.VAULT_MASTER_KEY;
    const prevPaid = process.env.VAULT_PAID_KEYS;
    delete process.env.VAULT_MASTER_KEY;
    delete process.env.VAULT_PAID_KEYS;
    try {
      assert.equal(access.masterKey(), undefined);
      assert.deepEqual(access.paidKeys(), []);
      assert.equal(access.resolveTier("master-secret-aaa"), "free");
      assert.equal(access.resolveTier("paid-secret-111"), "free");
    } finally {
      process.env.VAULT_MASTER_KEY = prevMaster;
      process.env.VAULT_PAID_KEYS = prevPaid;
    }
  });
});

describe("extractPresentedKey", () => {
  it("reads Authorization: Bearer", () => {
    assert.equal(
      access.extractPresentedKey({ authorization: "Bearer abc123" }),
      "abc123"
    );
    assert.equal(
      access.extractPresentedKey({ authorization: "bearer abc123" }),
      "abc123"
    );
  });

  it("falls back to x-api-key", () => {
    assert.equal(access.extractPresentedKey({ "x-api-key": "k1" }), "k1");
    assert.equal(
      access.extractPresentedKey({ authorization: "Basic zz", "x-api-key": "k2" }),
      "k2"
    );
  });

  it("takes the first value of array headers and handles absence", () => {
    assert.equal(
      access.extractPresentedKey({ authorization: ["Bearer first", "Bearer second"] }),
      "first"
    );
    assert.equal(access.extractPresentedKey({}), undefined);
  });
});

describe("resolveTier with source", () => {
  it("resolves a paid key via query to paid", () => {
    assert.equal(access.resolveTier("paid-secret-111", "query"), "paid");
    assert.equal(access.resolveTier("paid-secret-222", "query"), "paid");
  });

  it("resolves the master key via query to free, never master", () => {
    assert.equal(access.resolveTier("master-secret-aaa", "query"), "free");
  });

  it("resolves an unknown key via query to free", () => {
    assert.equal(access.resolveTier("some-random-key", "query"), "free");
  });

  it("header source keeps the original behaviour", () => {
    assert.equal(access.resolveTier("master-secret-aaa", "header"), "master");
    assert.equal(access.resolveTier("paid-secret-111", "header"), "paid");
  });
});

describe("extractQueryKey", () => {
  it("reads the key parameter and trims it", () => {
    assert.equal(access.extractQueryKey({ key: " abc123 " }), "abc123");
  });

  it("takes the first value of a repeated parameter and handles absence", () => {
    assert.equal(
      access.extractQueryKey({ key: ["first", "second"] }),
      "first"
    );
    assert.equal(access.extractQueryKey({}), undefined);
    assert.equal(access.extractQueryKey({ key: "" }), undefined);
    assert.equal(access.extractQueryKey({ key: "   " }), undefined);
    assert.equal(access.extractQueryKey({ other: "x" }), undefined);
  });
});

describe("resolveRequestTier", () => {
  it("uses the query key when no header is presented", () => {
    assert.equal(
      access.resolveRequestTier({}, { key: "paid-secret-111" }),
      "paid"
    );
    assert.equal(access.resolveRequestTier({}, {}), "free");
    assert.equal(
      access.resolveRequestTier({}, { key: "master-secret-aaa" }),
      "free"
    );
  });

  it("header wins over query, absolutely", () => {
    assert.equal(
      access.resolveRequestTier(
        { authorization: "Bearer master-secret-aaa" },
        { key: "paid-secret-111" }
      ),
      "master"
    );
    assert.equal(
      access.resolveRequestTier(
        { authorization: "Bearer paid-secret-111" },
        { key: "master-secret-aaa" }
      ),
      "paid"
    );
    // A presented-but-unrecognised header does NOT fall through to the query.
    assert.equal(
      access.resolveRequestTier(
        { authorization: "Bearer nope" },
        { key: "paid-secret-111" }
      ),
      "free"
    );
  });
});

describe("free-tier path and resource gates", () => {
  it("allows READMEs and the index file at any depth", () => {
    for (const p of [
      "README.md",
      "docs/README",
      "a/b/ReadMe.txt",
      "/README.md",
      "VAULT_INDEX.md",
      "docs/INDEX.md",
    ]) {
      assert.equal(access.isFreeReadablePath(p), true, p);
    }
  });

  it("denies ordinary vault files", () => {
    for (const p of [
      "04_system_spec/Governance_Gates.md",
      "00_governance/constitution/lattice_constitution.md",
      "05_runtime/lattice_config.py",
      "docs/readme-notes.md",
    ]) {
      assert.equal(access.isFreeReadablePath(p), false, p);
    }
  });

  it("allows only the index canonical resource", () => {
    assert.equal(access.isFreeCanonicalName("index"), true);
    assert.equal(access.isFreeCanonicalName("gates"), false);
    assert.equal(access.isFreeCanonicalName("constitution"), false);
  });
});

// ---------------------------------------------------------------------------
// Protocol level: a real MCP client against a per-tier server
// ---------------------------------------------------------------------------

async function connectClient(tier: Tier) {
  const server = createServer(tier);
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "tier-test-client", version: "0.0.1" });
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  return { client, server };
}

async function callText(
  client: InstanceType<typeof Client>,
  name: string,
  args: Record<string, unknown>
): Promise<{ isError: boolean; text: string }> {
  const res: any = await client.callTool({ name, arguments: args });
  const text = (res.content ?? [])
    .map((c: any) => c.text ?? "")
    .join("\n");
  return { isError: res.isError === true, text };
}

async function readText(
  client: InstanceType<typeof Client>,
  uri: string
): Promise<string> {
  try {
    const res: any = await client.readResource({ uri });
    return (res.contents ?? []).map((c: any) => c.text ?? "").join("\n");
  } catch (error) {
    return `THROWN: ${error instanceof Error ? error.message : String(error)}`;
  }
}

describe("free tier (protocol)", () => {
  it("sees only the index resource and no prompt", async () => {
    const { client, server } = await connectClient("free");
    try {
      const resources = await client.listResources();
      assert.deepEqual(
        resources.resources.map((r: any) => r.uri),
        ["vault://index"]
      );
      let prompts: any[] = [];
      try {
        prompts = (await client.listPrompts()).prompts;
      } catch {
        prompts = []; // no prompts capability registered == no prompts
      }
      assert.equal(prompts.length, 0);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("can read the index and a README (gate passes; GitHub layer decides the rest)", async () => {
    const { client, server } = await connectClient("free");
    try {
      const idx = await callText(client, "vault_get_canonical", {
        name: "index",
        ref: "main",
      });
      assertNotTierDenied(idx.text, "free vault_get_canonical index");

      const readme = await callText(client, "vault_get_file", {
        path: "README.md",
        ref: "main",
      });
      assertNotTierDenied(readme.text, "free vault_get_file README.md");

      const idxRes = await readText(client, "vault://index");
      assertNotTierDenied(idxRes, "free read vault://index");

      const readmeRes = await readText(client, "vault://file/README.md");
      assertNotTierDenied(readmeRes, "free read vault://file/README.md");
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("is denied everything beyond index + readmes, before any GitHub call", async () => {
    const { client, server } = await connectClient("free");
    try {
      const cases: Array<[string, Record<string, unknown>, RegExp]> = [
        ["vault_get_canonical", { name: "gates", ref: "main" }, PAID_DENIAL],
        [
          "vault_get_file",
          { path: "04_system_spec/Governance_Gates.md", ref: "main" },
          PAID_DENIAL,
        ],
        ["vault_list_directory", { path: "", ref: "main" }, PAID_DENIAL],
        ["vault_search_files", { query: "invariant" }, PAID_DENIAL],
        ["vault_get_file_history", { path: "" }, PAID_DENIAL],
        ["vault_get_commit", { sha: "f2653fa" }, PAID_DENIAL],
        [
          "vault_propose_change",
          {
            path: "vault/muse/tier-test.md",
            content: "x",
            message: "tier test",
            branch: "muse",
          },
          MASTER_DENIAL,
        ],
        ["vault_open_pr", { title: "tier test" }, MASTER_DENIAL],
      ];
      for (const [name, args, denial] of cases) {
        const res = await callText(client, name, args);
        assert.equal(res.isError, true, `${name} should error for free tier`);
        assert.match(res.text, denial, `${name} denial should name its tier`);
      }

      // Denials name the paid checkout for paid-tier calls.
      const denied = await callText(client, "vault_search_files", {
        query: "invariant",
      });
      assert.match(denied.text, /buy\.stripe\.com/);

      // Resource reads beyond the index are not served to free callers.
      const constitution = await readText(client, "vault://constitution");
      assert.ok(
        constitution.startsWith("THROWN") || PAID_DENIAL.test(constitution),
        `free read of vault://constitution should fail, got: ${constitution.slice(0, 120)}`
      );
      const fileTpl = await readText(
        client,
        "vault://file/04_system_spec/Governance_Gates.md"
      );
      assert.match(fileTpl, PAID_DENIAL);
      const commitTpl = await readText(client, "vault://commit/f2653fa");
      assert.match(commitTpl, PAID_DENIAL);
    } finally {
      await client.close();
      await server.close();
    }
  });
});

describe("paid tier (protocol)", () => {
  it("sees all 13 resources and the orientation prompt", async () => {
    const { client, server } = await connectClient("paid");
    try {
      const resources = await client.listResources();
      assert.equal(resources.resources.length, 13);
      const prompts = (await client.listPrompts()).prompts;
      assert.deepEqual(
        prompts.map((p: any) => p.name),
        ["vault_orientation"]
      );
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("passes the gate on the full read surface", async () => {
    const { client, server } = await connectClient("paid");
    try {
      const cases: Array<[string, Record<string, unknown>]> = [
        ["vault_get_canonical", { name: "gates", ref: "main" }],
        [
          "vault_get_file",
          {
            path: "00_governance/constitution/lattice_constitution.md",
            ref: "main",
          },
        ],
        ["vault_list_directory", { path: "", ref: "main" }],
        ["vault_search_files", { query: "invariant" }],
        ["vault_get_file_history", { path: "" }],
        ["vault_get_commit", { sha: "f2653fa" }],
      ];
      for (const [name, args] of cases) {
        const res = await callText(client, name, args);
        assertNotTierDenied(res.text, `paid ${name}`);
      }
      const gates = await readText(client, "vault://gates");
      assertNotTierDenied(gates, "paid read vault://gates");
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("is denied the governed write tools — writes are master-only", async () => {
    const { client, server } = await connectClient("paid");
    try {
      const propose = await callText(client, "vault_propose_change", {
        path: "vault/muse/tier-test.md",
        content: "x",
        message: "tier test",
        branch: "muse",
      });
      assert.equal(propose.isError, true);
      assert.match(propose.text, MASTER_DENIAL);

      const pr = await callText(client, "vault_open_pr", { title: "tier test" });
      assert.equal(pr.isError, true);
      assert.match(pr.text, MASTER_DENIAL);
    } finally {
      await client.close();
      await server.close();
    }
  });
});

describe("master tier (protocol)", () => {
  it("sees the full surface and passes every tier gate", async () => {
    const { client, server } = await connectClient("master");
    try {
      const resources = await client.listResources();
      assert.equal(resources.resources.length, 13);

      const read = await callText(client, "vault_search_files", {
        query: "invariant",
      });
      assertNotTierDenied(read.text, "master vault_search_files");

      // Write calls pass the tier gate and reach the governance layer:
      // branch 'main' is refused by branch sovereignty, NOT by the tier
      // gate — the error proves which layer answered. (No GitHub write
      // is attempted for a scope-refused call.)
      const propose = await callText(client, "vault_propose_change", {
        path: "vault/muse/tier-test.md",
        content: "x",
        message: "tier test",
        branch: "main",
      });
      assert.equal(propose.isError, true);
      assertNotTierDenied(propose.text, "master vault_propose_change");
      assert.match(propose.text, /governed|allowlist|canonical/i);

      const pr = await callText(client, "vault_open_pr", {
        title: "tier test",
        head: "main",
      });
      assert.equal(pr.isError, true);
      assertNotTierDenied(pr.text, "master vault_open_pr");
    } finally {
      await client.close();
      await server.close();
    }
  });
});
