import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type AccessTier } from "./access.js";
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
export declare function createServer(tier?: AccessTier): McpServer;
//# sourceMappingURL=server.d.ts.map