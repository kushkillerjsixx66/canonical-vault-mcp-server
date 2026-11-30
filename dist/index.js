#!/usr/bin/env node
/**
 * canonical-vault-mcp-server — stdio entry point.
 *
 * This is used for local testing (e.g. `npx @modelcontextprotocol/inspector
 * node dist/index.js`). The deployed Vercel service uses api/mcp.ts instead,
 * which wraps the same server over Streamable HTTP.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server.js";
async function main() {
    // Stdio is a local, operator-run process: if a master key is
    // configured in the environment, this process is the operator's own
    // client and runs at the master tier. Otherwise it runs free-tier,
    // exactly like an unauthenticated HTTP caller.
    const server = createServer(process.env.VAULT_MASTER_KEY ? "master" : "free");
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("canonical-vault-mcp-server running via stdio");
}
main().catch((error) => {
    console.error("Server error:", error);
    process.exit(1);
});
//# sourceMappingURL=index.js.map