/**
 * Agent → governed-branch mapping (pure governance constants).
 *
 * Extracted from the legacy vaultWriteService (audit 2026-12-03): the
 * mapping is a governance invariant exercised by tests/governance.test.ts,
 * while the service that used to host it also carried direct PUT/DELETE
 * write operations outside the proposal flow. The constants live here
 * now; the direct-write service and its registrar are deleted.
 */

export type AgentId = "chatgpt" | "claude" | "grok" | "gemini";

export const AGENT_BRANCH_MAP: Record<AgentId, string> = {
  chatgpt: "chatgpt",
  claude:  "claude",
  grok:    "grok",
  gemini:  "gemini",
};

export function isValidAgent(id: string): id is AgentId {
  return Object.keys(AGENT_BRANCH_MAP).includes(id);
}

export function branchForAgent(agentId: string): string {
  if (!isValidAgent(agentId)) {
    throw new Error(
      `Unknown agent "${agentId}". Allowed: ${Object.keys(AGENT_BRANCH_MAP).join(", ")}`
    );
  }
  return AGENT_BRANCH_MAP[agentId];
}
