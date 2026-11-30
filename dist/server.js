import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerVaultTools } from "./tools/vault.js";
import { registerCanonicalTools } from "./tools/canonical.js";
import { registerVaultWriteTools } from "./tools/vault-write.js";
import { CANONICAL_RESOURCES, fetchCanonicalContent, findCanonicalByUri, handleGitHubError, resourceUri, } from "./resources/canonical.js";
import { registerResourceTemplates } from "./resources/templates.js";
import { GITHUB_DEFAULT_REF, GITHUB_WRITE_TOKEN } from "./constants.js";
import { isFreeCanonicalName, paidTierMessage, } from "./access.js";
/**
 * Build the MCP server for one caller at the given access tier.
 *
 * The HTTP entry (api/mcp.ts) constructs a fresh server per request, so
 * the tier is known at construction time and enforcement happens at
 * REGISTRATION time as well as at call time: a free caller's
 * resources/list contains only the index resource and there is no
 * orientation prompt registered at all, while handlers additionally
 * gate every call (defense in depth — e.g. resource templates are
 * registered for all tiers and deny at read time). This is why list
 * filtering is reliable here despite the stateless transport.
 *
 * Default tier is FREE: any construction path that does not explicitly
 * resolve a key gets the shop window, never the vault.
 */
export function createServer(tier = "free") {
    const server = new McpServer({
        name: "canonical-vault-mcp-server",
        version: "1.3.0",
    });
    registerVaultTools(server, tier);
    registerCanonicalTools(server, tier);
    // Write tools are opt-in: they only exist on the server at all if
    // GITHUB_WRITE_TOKEN is set. No env var, no write tools, no behavior
    // change from before this was added. When registered, their handlers
    // additionally require the MASTER tier (see tools/vault-write.ts).
    if (GITHUB_WRITE_TOKEN) {
        registerVaultWriteTools(server, tier);
    }
    // ----- Resources: curated substrate -----
    // Free tier: only the index resource is registered, so it is the only
    // entry in resources/list. Paid/master: the full curated set.
    const visibleResources = tier === "free"
        ? CANONICAL_RESOURCES.filter((r) => isFreeCanonicalName(r.name))
        : CANONICAL_RESOURCES;
    for (const r of visibleResources) {
        const uri = resourceUri(r.name);
        // Prefer registerResource if present; otherwise server.resource works the same.
        const register = typeof server.registerResource === "function"
            ? server.registerResource.bind(server)
            : server.resource.bind(server);
        register(r.name, uri, {
            title: r.title,
            description: r.description,
            mimeType: r.mimeType,
        }, async (requestedUri) => {
            const uriStr = requestedUri.href;
            try {
                const resource = findCanonicalByUri(uriStr) ??
                    CANONICAL_RESOURCES.find((c) => c.name === r.name);
                if (!resource) {
                    return {
                        contents: [
                            {
                                uri: uriStr,
                                mimeType: "text/plain",
                                text: `Error: unknown resource URI '${uriStr}'. Known: ${CANONICAL_RESOURCES.map((c) => resourceUri(c.name)).join(", ")}`,
                            },
                        ],
                    };
                }
                // Read-time tier gate (defense in depth; free servers only
                // register the index resource in the first place).
                if (tier === "free" && !isFreeCanonicalName(resource.name)) {
                    return {
                        contents: [
                            {
                                uri: uriStr,
                                mimeType: "text/plain",
                                text: paidTierMessage(`resource '${resourceUri(resource.name)}'`),
                            },
                        ],
                    };
                }
                const { text } = await fetchCanonicalContent(resource, GITHUB_DEFAULT_REF);
                return {
                    contents: [
                        {
                            uri: resourceUri(resource.name), // string, not URL
                            mimeType: resource.mimeType,
                            text,
                        },
                    ],
                };
            }
            catch (error) {
                return {
                    contents: [
                        {
                            uri: uriStr,
                            mimeType: "text/plain",
                            text: handleGitHubError(error, `resource '${r.name}'`),
                        },
                    ],
                };
            }
        });
    }
    // ----- Resource templates: vault://file/{+path}, vault://commit/{sha} -----
    // Phase 1 (2026-10-07): any vault file / commit becomes addressable as a
    // resource instead of requiring a tool call. See resources/templates.ts.
    registerResourceTemplates(server, tier);
    // ----- Prompt: orientation (SDK: name + description string + callback) -----
    // Access tier gate: the orientation prompt is part of the paid read
    // surface. Free servers do not register it at all.
    if (tier !== "free") {
        const orientationText = [
            "You are operating against the canonical-vault substrate via MCP.",
            "Prefer these resources before ad-hoc path guesses:",
            "- vault://index — map of the vault",
            "- vault://constitution — constitutional binding",
            "- vault://invariants — six non-waivable invariants",
            "- vault://gates — G1/G2/G3 Sentinel gates",
            "- vault://module-registry — module ranks and bindings",
            "- vault://node-model — Node schema and lifecycle",
            "- vault://neuralese — lexicon / COL / HUD",
            "Rules: read-only; do not invent paths; prefer vault://* resources or vault_list_directory / vault_get_file with real tree paths (00_governance, 04_system_spec, 05_runtime, …).",
            "Lineage via vault_get_file_history is Git history; deeper Vault Chain concepts live in the specs above.",
        ].join("\n");
        if (typeof server.registerPrompt === "function") {
            server.registerPrompt("vault_orientation", {
                title: "Vault Orientation",
                description: "Orientation for working with the canonical Lattice vault: which resources to read first and altitude rules.",
            }, async () => ({
                messages: [
                    {
                        role: "user",
                        content: { type: "text", text: orientationText },
                    },
                ],
            }));
        }
        else {
            // Older overload: (name, description: string, cb)
            server.prompt("vault_orientation", "Orientation for working with the canonical Lattice vault: which resources to read first and altitude rules.", async () => ({
                messages: [
                    {
                        role: "user",
                        content: { type: "text", text: orientationText },
                    },
                ],
            }));
        }
    }
    return server;
}
//# sourceMappingURL=server.js.map