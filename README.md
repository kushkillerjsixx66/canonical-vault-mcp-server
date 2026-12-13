# canonical-vault-mcp-server

[![M8ven Verified](https://m8ven.ai/badge/mcp/kushkillerjsixx66-canonical-vault-mcp-server-1i5pze?variant=verified)](https://m8ven.ai/mcp/kushkillerjsixx66-canonical-vault-mcp-server-1i5pze?s=readme)

[![M8ven Score](https://m8ven.ai/badge/mcp/kushkillerjsixx66-vara-mcp-server-18llln)](https://m8ven.ai/mcp/kushkillerjsixx66-vara-mcp-server-18llln?s=readme)

<a href="https://lounge.ai/@liminaljermo"><img src="https://lounge.ai/api/badge/liminaljermo" alt="Jeremy Sebastian on Lounge" height="28"></a>

MCP server that exposes the `canonical-vault` GitHub repo to any MCP client — GitHub Copilot, Claude, Grok, ChatGPT, or anything else that speaks Streamable HTTP MCP.

Five read-only tools, always available, scoped to `kushkillerjsixx66/canonical-vault`:

| Tool | Purpose |
|---|---|
| `vault_list_directory` | List files/dirs at a path |
| `vault_get_file` | Fetch a file's decoded text content |
| `vault_get_file_history` | Lineage — commit history for a path |
| `vault_get_commit` | Full detail + diff stats for one commit |
| `vault_search_files` | Code search across the repo |

Plus two write tools, registered **only** when `GITHUB_WRITE_TOKEN` is set — otherwise they don't exist on the server at all:

| Tool | Purpose |
|---|---|
| `vault_propose_change` | Create/update one file on a governed branch (never `main`, never a prohibited path) |
| `vault_open_pr` | Open a PR from a governed branch into `main` — never merges |

Scope is fixed by the Model Contribution Contract (`00_governance/contracts/model-contribution.md`) and `canonical_merge_authority: false`: no direct writes to the canonical branch, no path in a prohibited zone, no merge tool anywhere in this server.

## Access tiers

Access is priced by key (operator ruling, 2026-11-30). Callers present a key as `Authorization: Bearer <key>` (or `x-api-key`). No key — or an unrecognised key — is the free tier; the handshake never fails, and each call is gated individually.

Some MCP clients cannot send a static header (notably ChatGPT's custom-connector form, which offers OAuth or no authentication only). For those, a paid key may instead be presented as a URL query parameter: `https://canonical-vault-mcp-server.vercel.app/api/mcp?key=<paid-key>` (operator ruling, 2026-12-13). The URL channel is **paid-only**: a master key in the URL resolves to the free tier, never to master, so the write-capable credential can never travel in a URL. A presented header always wins over the query parameter. A key in a URL is visible in the client's stored connector config, server logs, and browser history — if one leaks, revoke it per seat (remove it from `VAULT_PAID_KEYS` and redeploy) and issue a fresh key.

| Tier | Key | What you get |
|---|---|---|
| **Free** | none | The shop window: the vault index (`vault://index` / `VAULT_INDEX.md`) and README files, via `vault_get_canonical` (index only), `vault_get_file`, and the `vault://file/` template. Nothing else — no search, history, commits, directory listing, other resources, or prompt. |
| **Paid** | issued by the operator | Full **read** surface: all read tools (`vault_list_directory`, `vault_get_file`, `vault_get_file_history`, `vault_get_commit`, `vault_search_files`, `vault_get_canonical`), all canonical resources, both resource templates, and the `vault_orientation` prompt. **$100,000/year** via Stripe checkout: https://buy.stripe.com/dRmbJ153m2ZLchL9yD7Vm06 — the operator issues your key after purchase. |
| **Master** | the operator's single key | Unrestricted, including the governed write tools. There is exactly one master key (`VAULT_MASTER_KEY` is a single value — no list, no second master), and it is **never issued or sold**. |

Paid keys do **not** include `vault_propose_change` or `vault_open_pr`. Governed writes are master-only: write authority is not for sale at any price.

Server env: `VAULT_MASTER_KEY` (single value, sensitive), `VAULT_PAID_KEYS` (comma-separated issued keys), `PAID_ACCESS_URL` (optional override of the checkout link shown in tier-denial messages).

## The Lattice

This server is part of **the Lattice** — a governance-first cognitive architecture for AI ("cognitive constitution"): layered gates (coherence · attention budget · reversibility), mandatory per-signal lineage, and refusal on insufficient evidence treated as a governed success.

- **Live demo:** https://huggingface.co/spaces/Jeremysixx66/lattice-demo
- **Paper (SSRN, July 2026):** https://doi.org/10.2139/ssrn.7141439
- **Writing:** https://liminaljermo.substack.com
- **Spec bundle (Zenodo):** https://doi.org/10.5281/zenodo.23242183
- **Archive and source map (are.na):** https://www.are.na/jeremy-sebastian
- **ORCID:** https://orcid.org/0009-0000-0609-822X

---

## 1. Deploy to Vercel

```bash
npm install -g vercel
cd canonical-vault-mcp-server
vercel login
vercel --prod
```

MCP endpoint:

```
https://canonical-vault-mcp-server.vercel.app/api/mcp
```

### Environment variables

| Variable | Required | Default | Notes |
|---|---|---|---|
| `GITHUB_TOKEN` | Strongly recommended | none | Read PAT (or public_repo). Raises rate limit to 5000/hr. |
| `GITHUB_OWNER` | No | `kushkillerjsixx66` | |
| `GITHUB_REPO` | No | `canonical-vault` | |
| `GITHUB_DEFAULT_REF` | No | `main` | |
| `GITHUB_WRITE_TOKEN` | No — write tools off without it | none | **Sensitive.** Fine-grained PAT: Contents R/W on `canonical-vault` only. |
| `GITHUB_WRITE_BRANCH_ALLOWLIST` | No | `grok,claude,chatgpt,gemini,copilot,muse,notion` | Shared multi-model surface. Must never include `main`. |
| `MODEL_WRITE_SCOPE` | No | unset | **Hard lock.** e.g. `grok` → this deployment may only write to branch `grok`. Overrides the multi-model allowlist. Use one deployment per model for true isolation. |
| `VAULT_MASTER_KEY` | No | none | **Sensitive.** The single master access key (see Access tiers). Single value only — never a list. Without it, no caller can reach the master tier. |
| `VAULT_PAID_KEYS` | No | none | Comma-separated issued paid keys (full read). Keys are added here by the operator after Stripe checkout. |
| `PAID_ACCESS_URL` | No | the public Stripe payment link | Checkout URL named in tier-denial messages. |

After changing env vars, redeploy production.

---

## 1b. Write tools — branch sovereignty

Enforcement layers:

1. **`MODEL_WRITE_SCOPE` (recommended per model)** — Set `MODEL_WRITE_SCOPE=grok` on the Grok deployment, `=claude` on Claude’s, `=muse` on Muse’s, etc. Client cannot pick another branch.
2. **Path/branch coherence** — Paths under `vault/<model>/`, `runtime/<model>/`, or `00_governance/<model>/` require `branch === <model>`. Blocks e.g. writing `vault/claude/...` while targeting branch `grok`.
3. **Allowlist** — Without `MODEL_WRITE_SCOPE`, only listed model branches are writable; `main` is never writable.
4. **Path denylist** — Constitution, IP/legal, protected manifests.
5. **No merge tool** — `vault_open_pr` opens only; humans merge on GitHub.

**Recommended production config (Grok endpoint):**

```text
GITHUB_WRITE_TOKEN=<secret>
MODEL_WRITE_SCOPE=grok
GITHUB_WRITE_BRANCH_ALLOWLIST=grok
```

**Setup:**
1. Fine-grained PAT: `Contents: Read and write` on `canonical-vault` only → `GITHUB_WRITE_TOKEN` (Sensitive).
2. Set `MODEL_WRITE_SCOPE` to the model this URL serves.
3. Protect `main` on GitHub: require PR, no force-push, exclude write PAT from bypass.
4. Redeploy.

---

## 2. Connect clients

```json
{
  "servers": {
    "canonical-vault": {
      "type": "http",
      "url": "https://canonical-vault-mcp-server.vercel.app/api/mcp"
    }
  }
}
```

Always pass `branch` / `head` matching the model when the deployment is not hard-locked.

---

## 3. Local testing

```bash
npm install && npm run build
npx @modelcontextprotocol/inspector node dist/index.js
# or
vercel dev   # http://localhost:3000/api/mcp
```

---

## Notes

- Stateless per-request Streamable HTTP (`api/mcp.ts`).
- Lineage tools map to GitHub commit history.
- GitHub code search indexes the default branch only (propagation delay possible).


## 4. Governance enforcement boundary

This MCP server is a **Canonical Vault access and proposal interface**, not by itself the full Lattice runtime governance engine.

The server's TypeScript entry point creates `createServer()`, which registers repository read tools, canonical document resources, and optional governed-branch proposal tools. It does not instantiate the Python `05_runtime/governance/boundary.py` `GovernanceBoundary` or call its `AuthoritativeGovernanceEngine`.

Keep these controls distinct:

- **MCP scope controls:** repository allowlisting, branch allowlisting / `MODEL_WRITE_SCOPE`, path restrictions, and PR-only writes constrain what this service can propose.
- **Lattice runtime governance:** canonical-state retrieval, revision-pinned authority resolution, transition evaluation, authorization, drift revalidation, and post-decision enforcement are provided by the separate Python runtime when that runtime is actually invoked.
- **GitHub merge authority:** `vault_open_pr` proposes a change; it does not authorize or perform a merge.

Consequently, connecting an MCP client to this endpoint does **not** establish that every tool call has passed through the Python Lattice governance boundary. Do not describe this endpoint as enforcing the full Lattice runtime unless an explicit, authenticated integration is implemented and verified.

Any future integration must define the request and response contract, caller identity, exact target/scope/effect, pinned canonical revision, decision evidence, timeout and provider-failure behavior, and fail-closed semantics. Integration tests must exercise the actual mutation boundary. Production enforcement claims additionally require verifying deployment configuration and running a live smoke test against the deployed path.

Tracked follow-up: [Define and verify the runtime governance enforcement boundary](https://github.com/kushkillerjsixx66/canonical-vault-mcp-server/issues/5).
