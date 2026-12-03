import type { VercelRequest, VercelResponse } from "@vercel/node";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createServer } from "../src/server.js";
import { extractPresentedKey, resolveTier } from "../src/access.js";

/**
 * Stateless Streamable HTTP handler for the canonical-vault MCP server.
 *
 * A fresh McpServer + transport is created per request. This is the
 * recommended pattern for serverless deployment (Vercel functions are
 * ephemeral, so there is no session state to keep across requests, and
 * this avoids request-ID collisions between concurrent invocations).
 */
export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (req.method !== "POST") {
    res.status(405).json({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed. This endpoint accepts POST only." },
      id: null,
    });
    return;
  }

  // Access tier: resolved per request from the presented key
  // (Authorization: Bearer, or x-api-key). No/unknown key = free tier;
  // the handshake itself never errors — gating happens per call.
  const tier = resolveTier(extractPresentedKey(req.headers));
  const server = createServer(tier);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  res.on("close", () => {
    transport.close();
    server.close();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    // Audit 2026-12-03: log the error's class and message only. Raw
    // error objects can carry upstream request/response detail
    // (headers, URLs with credentials) into logs.
    console.error(
      "MCP request error:",
      error instanceof Error ? `${error.name}: ${error.message}` : "unknown error"
    );
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error" },
        id: null,
      });
    }
  }
}
