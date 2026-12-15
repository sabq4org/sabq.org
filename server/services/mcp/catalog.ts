/**
 * كتالوج عمليات اللوحة: يُستخرج من مكدس مسارات Express عند أول طلب (بعد اكتمال
 * تسجيل كل المسارات)، فأي وظيفة تُضاف للوحة لاحقًا تظهر فيه تلقائيًا.
 * الظهور في الكتالوج لا يعني السماح بالتنفيذ — ذلك تقرره سياسة البوت.
 */
import { makeMcpOperation, type McpOperation } from "@shared/mcpDashboard";

interface ExpressLayer {
  route?: { path: unknown; methods: Record<string, boolean> };
  name?: string;
  handle?: { stack?: ExpressLayer[] };
  regexp?: RegExp & { fast_slash?: boolean };
}

/** يستخرج بادئة التركيب الثابتة من regexp طبقة router في Express 4، أو null إن كانت ديناميكية. */
export function mountPrefixFromRegexp(regexp: ExpressLayer["regexp"]): string | null {
  if (!regexp || regexp.fast_slash) return "";
  const source = regexp.source
    .replace(/^\^/, "")
    .replace(/\\\/\?\(\?=\\\/\|\$\)$/, "")
    .replace(/\(\?=\\\/\|\$\)$/, "");
  const path = source.replace(/\\\//g, "/").replace(/\\\./g, ".").replace(/\\-/g, "-");
  if (/[\\^$()[\]{}*+?|]/.test(path)) return null;
  return path;
}

function joinPaths(prefix: string, path: string): string {
  if (!prefix) return path;
  return `${prefix}${path === "/" ? "" : path}`;
}

export function collectOperations(stack: ExpressLayer[] | undefined, prefix = "", out = new Map<string, McpOperation>(), depth = 0): Map<string, McpOperation> {
  if (!stack || depth > 6) return out;
  for (const layer of stack) {
    if (layer.route) {
      const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
      for (const p of paths) {
        if (typeof p !== "string") continue;
        for (const method of Object.keys(layer.route.methods)) {
          if (!layer.route.methods[method] || method === "_all") continue;
          const op = makeMcpOperation(method, joinPaths(prefix, p));
          if (op && !out.has(op.id)) out.set(op.id, op);
        }
      }
    } else if (layer.name === "router" && layer.handle?.stack) {
      const mount = mountPrefixFromRegexp(layer.regexp);
      if (mount === null) continue;
      collectOperations(layer.handle.stack, joinPaths(prefix, mount), out, depth + 1);
    }
  }
  return out;
}

let cached: { ops: Map<string, McpOperation>; builtAt: number } | null = null;
const REBUILD_MS = 10 * 60 * 1000;

export function getMcpCatalog(app: { _router?: { stack?: ExpressLayer[] } }): Map<string, McpOperation> {
  if (!cached || Date.now() - cached.builtAt > REBUILD_MS) {
    cached = { ops: collectOperations(app._router?.stack), builtAt: Date.now() };
  }
  return cached.ops;
}

export function _resetCatalogForTests() {
  cached = null;
}
