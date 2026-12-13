import { z } from "zod";
import { getArticle, listNews, listSections } from "./news";
import { getGuide, listGuides } from "./guides";

export const attribution = {
  publisher: "سبق", policy: "https://sabq.org/ai-policy",
  citation: "Credit Sabq and link directly to each original URL. Short summaries only. No training.",
};
const lang = z.enum(["ar", "en", "ur"]).default("ar").describe("News edition. Defaults to Arabic.");
const limit = z.number().int().min(1).max(20).default(5);
const slug = z.string().min(1).max(300).regex(/^[\p{L}\p{M}\p{N}._~-]+$/u)
  .refine(s => s !== "." && s !== "..").describe("Exact slug from the corresponding list result.");
const section = slug.optional().describe("Optional slug from list_sections in the selected language.");
const q = z.string().trim().min(3).max(80).regex(/[\p{N}\p{L}]/u).describe("Topic phrase (3 to 80 characters). Omit personal data.");
const listing = z.strictObject({ lang, limit, section });

export class Unavailable extends RangeError {
  constructor() { super("Not available. Do not reuse an older copy."); }
}

function define<T extends z.ZodObject>(
  name: string, path: string, title: string, description: string, schema: T,
  read: (input: z.output<T>) => Promise<unknown>,
) {
  const json = z.toJSONSchema(schema, { io: "input" });
  // ECMAScript Unicode property classes need the u flag, which JSON Schema
  // consumers do not consistently enable. Validation stays on the server.
  for (const value of Object.values(json.properties ?? {})) {
    if (value && typeof value === "object") delete value.pattern;
  }
  json.additionalProperties = false;
  return {
    name, path, title, description, inputSchema: json,
    async run(args: unknown) {
      const parsed = schema.safeParse(args === undefined ? {} : args);
      if (!parsed.success) throw new RangeError("Invalid input. Check the tool parameters.");
      const result = await read(parsed.data);
      if (result == null) throw new Unavailable();
      return { ...attribution, data: result };
    },
  };
}

const operations = [
  define("get_latest_news", "latest", "آخر الأخبار", "List recent published Sabq news summaries by edition and optional section.", listing, listNews),
  define("get_breaking_news", "breaking", "الأخبار العاجلة", "List recent Sabq stories marked breaking. Check publication dates before citing.", listing, input => listNews({ ...input, breaking: true })),
  define("search_news", "search", "بحث الأخبار", "Find Sabq news titles containing a phrase from the last 180 days in one edition. Results include direct links.", listing.extend({ q }), listNews),
  define("get_article", "article", "ملخص الخبر", "Read the current public summary, source URL and dates by Sabq news slug and language. Recheck before citing.", z.strictObject({ lang, slug }), getArticle),
  define("list_sections", "sections", "الأقسام", "List available Sabq news sections and slugs by edition.", z.strictObject({ lang }), listSections),
  define("list_guides", "guides", "دليل الخدمات", "List or search Arabic Sabq public service guides using Arabic keywords.", z.strictObject({ q: q.optional(), limit }), listGuides),
  define("get_guide", "guide", "ملخص الدليل", "Read an Arabic public service guide summary with its references and review date. No personal eligibility checks.", z.strictObject({ slug }), getGuide),
];

export const tools = operations.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema }));
export const resources = operations.map(({ name, path }) => ({ name, path }));
export async function callTool(name: string, args: unknown) {
  const tool = operations.find(op => op.name === name);
  if (!tool) throw new RangeError("Unknown tool.");
  return tool.run(args);
}

export const openApi = {
  openapi: "3.1.0",
  info: { title: "Sabq News", version: "1.0.0", description: attribution.citation, termsOfService: attribution.policy },
  servers: [{ url: "https://api.sabq.org/api/newsroom/v1" }],
  paths: Object.fromEntries(operations.flatMap(({ path, name, description, inputSchema }) => {
    const parameters = Object.entries(inputSchema.properties ?? {}).map(([key, schema]) => ({
      in: "query", name: key, required: inputSchema.required?.includes(key) ?? false, schema,
    }));
    return (["guide", "article"].includes(path) ? ["", ".md"] : [""]).map(suffix => [
      "/" + path + suffix, {
        get: {
          operationId: name + (suffix ? "_markdown" : ""), description, parameters,
          responses: {
            200: { description: "Public Sabq content", content: suffix
              ? { "text/markdown": { schema: { type: "string" } } }
              : { "application/json": { schema: { type: "object", required: ["publisher", "policy", "citation", "data"],
                properties: { publisher: { type: "string" }, policy: { type: "string", format: "uri" }, citation: { type: "string" }, data: { type: ["guide", "article"].includes(path) ? "object" : "array" } } } } } },
            400: { description: "Invalid parameters" }, 404: { description: "Not available" },
            429: { description: "Too many requests" }, 503: { description: "Temporarily unavailable" },
          },
        },
      },
    ]);
  })),
};
