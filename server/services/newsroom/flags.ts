/**
 * Full article body in get_article, v1/article.md and /md/articles.
 *
 * On by default: the AI-use policy (shared/aiPolicyContent.ts) now permits
 * full-text reading with attribution. PUBLIC_MCP_FULL_BODY=false is the kill
 * switch back to summary-only; unset or any other value keeps the body on.
 * Kept in its own module so the HTTP/protocol layers can read it without
 * importing the database layer.
 */
export function fullBodyEnabled(): boolean {
  return (process.env.PUBLIC_MCP_FULL_BODY ?? "").trim().toLowerCase() !== "false";
}
