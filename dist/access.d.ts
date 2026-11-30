/**
 * Price-key access tiers (operator ruling, 2026-11-30).
 *
 * Three tiers, resolved per request from the caller's presented key:
 *
 *   FREE   — no key, or an unrecognised key. The shop window only: the
 *            vault index (vault://index / VAULT_INDEX.md) and README
 *            files. Everything else is denied per call.
 *   PAID   — a key from VAULT_PAID_KEYS (comma-separated, issued by the
 *            operator after Stripe checkout). Full READ surface: every
 *            read tool, all canonical resources, both resource
 *            templates, and the orientation prompt. Paid does NOT
 *            include the governed write tools — write authority is not
 *            for sale at any price.
 *   MASTER — the single value of VAULT_MASTER_KEY. There is exactly one
 *            master key: the env var is a single value by design, there
 *            is no list form, and there is no issuance path for a second
 *            master. Master is unrestricted, including the governed
 *            write tools (vault_propose_change / vault_open_pr).
 *
 * Env is read LAZILY (function calls, never at module load) so tier
 * resolution always sees the current process env — the same pattern as
 * Vara's config.master_key(). Several constants in constants.ts are
 * evaluated at import time; tier keys deliberately are not.
 */
export type AccessTier = "free" | "paid" | "master";
/** Public Stripe checkout for paid full-read access ($100,000/year). */
export declare const DEFAULT_PAID_ACCESS_URL = "https://buy.stripe.com/dRmbJ153m2ZLchL9yD7Vm06";
/** Canonical short name of the vault index resource (vault://index). */
export declare const INDEX_CANONICAL_NAME = "index";
/** Backing file of the index resource (see resources/canonical.ts). */
export declare const INDEX_FILE_NAME = "VAULT_INDEX.md";
/** The single master key, or undefined when not configured. */
export declare function masterKey(): string | undefined;
/** Issued paid keys (comma-separated env), possibly empty. */
export declare function paidKeys(): string[];
/** Stripe checkout URL for paid access (env-overridable). */
export declare function paidAccessUrl(): string;
/**
 * Constant-time string comparison. Both inputs are hashed to fixed-size
 * digests first, so timingSafeEqual never throws on length mismatch and
 * the comparison leaks nothing about the expected value's length.
 */
export declare function constantTimeEqual(a: string, b: string): boolean;
/**
 * Resolve the caller's tier from a presented key.
 * Master is checked BEFORE the paid list and wins if a value were ever
 * dual-listed. No key / unknown key resolves to FREE (never an error).
 */
export declare function resolveTier(presentedKey?: string | null): AccessTier;
/**
 * Extract the presented key from HTTP headers: `Authorization: Bearer
 * <key>` first, `x-api-key` as fallback. Header values may be arrays
 * (Node's IncomingHttpHeaders); the first value wins.
 */
export declare function extractPresentedKey(headers: Record<string, string | string[] | undefined>): string | undefined;
/**
 * FREE-tier file gate: only READMEs and the index file may be read.
 * Basename match, case-insensitive: `README`, `README.md`, `readme.txt`,
 * … anywhere in the tree, plus `VAULT_INDEX.md` / `INDEX.md`.
 */
export declare function isFreeReadablePath(path: string): boolean;
/** FREE-tier canonical-resource gate: only the index resource. */
export declare function isFreeCanonicalName(name: string): boolean;
export interface TierDeniedResult {
    isError: true;
    content: [{
        type: "text";
        text: string;
    }];
}
export declare function paidTierMessage(what: string): string;
export declare function masterTierMessage(what: string): string;
/** MCP tool error result for a call that needs the PAID tier. */
export declare function paidDenied(what: string): TierDeniedResult;
/** MCP tool error result for a call that needs the MASTER tier. */
export declare function masterDenied(what: string): TierDeniedResult;
//# sourceMappingURL=access.d.ts.map