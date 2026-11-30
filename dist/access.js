import { createHash, timingSafeEqual } from "node:crypto";
/** Public Stripe checkout for paid full-read access ($100,000/year). */
export const DEFAULT_PAID_ACCESS_URL = "https://buy.stripe.com/dRmbJ153m2ZLchL9yD7Vm06";
/** Canonical short name of the vault index resource (vault://index). */
export const INDEX_CANONICAL_NAME = "index";
/** Backing file of the index resource (see resources/canonical.ts). */
export const INDEX_FILE_NAME = "VAULT_INDEX.md";
/** The single master key, or undefined when not configured. */
export function masterKey() {
    const v = process.env.VAULT_MASTER_KEY;
    return v && v.length > 0 ? v : undefined;
}
/** Issued paid keys (comma-separated env), possibly empty. */
export function paidKeys() {
    const raw = process.env.VAULT_PAID_KEYS;
    if (!raw)
        return [];
    return raw
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean);
}
/** Stripe checkout URL for paid access (env-overridable). */
export function paidAccessUrl() {
    const v = process.env.PAID_ACCESS_URL;
    return v && v.length > 0 ? v : DEFAULT_PAID_ACCESS_URL;
}
/**
 * Constant-time string comparison. Both inputs are hashed to fixed-size
 * digests first, so timingSafeEqual never throws on length mismatch and
 * the comparison leaks nothing about the expected value's length.
 */
export function constantTimeEqual(a, b) {
    const da = createHash("sha256").update(a, "utf-8").digest();
    const db = createHash("sha256").update(b, "utf-8").digest();
    return timingSafeEqual(da, db);
}
/**
 * Resolve the caller's tier from a presented key.
 * Master is checked BEFORE the paid list and wins if a value were ever
 * dual-listed. No key / unknown key resolves to FREE (never an error).
 */
export function resolveTier(presentedKey) {
    if (!presentedKey)
        return "free";
    const master = masterKey();
    if (master && constantTimeEqual(presentedKey, master)) {
        return "master";
    }
    for (const key of paidKeys()) {
        if (constantTimeEqual(presentedKey, key)) {
            return "paid";
        }
    }
    return "free";
}
/**
 * Extract the presented key from HTTP headers: `Authorization: Bearer
 * <key>` first, `x-api-key` as fallback. Header values may be arrays
 * (Node's IncomingHttpHeaders); the first value wins.
 */
export function extractPresentedKey(headers) {
    const first = (v) => Array.isArray(v) ? v[0] : v;
    const auth = first(headers["authorization"]);
    if (auth) {
        const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
        if (m)
            return m[1].trim();
    }
    const apiKey = first(headers["x-api-key"]);
    if (apiKey && apiKey.trim().length > 0)
        return apiKey.trim();
    return undefined;
}
/**
 * FREE-tier file gate: only READMEs and the index file may be read.
 * Basename match, case-insensitive: `README`, `README.md`, `readme.txt`,
 * … anywhere in the tree, plus `VAULT_INDEX.md` / `INDEX.md`.
 */
export function isFreeReadablePath(path) {
    const clean = path.replace(/^\/+/, "");
    const base = (clean.split("/").pop() ?? "").toLowerCase();
    if (base === INDEX_FILE_NAME.toLowerCase())
        return true;
    if (base === "index.md")
        return true;
    if (base === "readme" || base.startsWith("readme."))
        return true;
    return false;
}
/** FREE-tier canonical-resource gate: only the index resource. */
export function isFreeCanonicalName(name) {
    return name.toLowerCase() === INDEX_CANONICAL_NAME;
}
export function paidTierMessage(what) {
    return (`Error: ${what} requires paid access. ` +
        `The free tier of this server covers only the vault index ` +
        `(vault://index) and README files. Paid full-read access is ` +
        `$100,000/year via Stripe checkout: ${paidAccessUrl()} — ` +
        `the operator issues an access key after purchase.`);
}
export function masterTierMessage(what) {
    return (`Error: ${what} requires the master key. The governed write tools ` +
        `are restricted to the operator's single master key; write access ` +
        `is never sold or issued. Paid keys (full read) are available via ` +
        `Stripe checkout: ${paidAccessUrl()}`);
}
/** MCP tool error result for a call that needs the PAID tier. */
export function paidDenied(what) {
    return {
        isError: true,
        content: [{ type: "text", text: paidTierMessage(what) }],
    };
}
/** MCP tool error result for a call that needs the MASTER tier. */
export function masterDenied(what) {
    return {
        isError: true,
        content: [{ type: "text", text: masterTierMessage(what) }],
    };
}
//# sourceMappingURL=access.js.map