import { API_PREFIX, COLLECTIONS, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, RATE_LIMIT } from "./api";
import { ENTITY_TYPES, type LiveSwitch } from "./flags";

/** What the {id} of a collection is, so a client can build a URL without guessing. */
export const ID_NOTES: Record<string, string> = {
  lessons: "<course-slug>.<lesson-id>, for example ai-fundamentals.rules-versus-learning",
  today: "the edition date, YYYY-MM-DD",
  skills: "the skill id verbatim, for example ai.rag-pipeline-design",
  competencies: "the competency id verbatim",
  opportunities: "the cycle id (a cycle has no page of its own; its url is its programme page)",
  changes: "<cycle-id>.<field>.<date>",
};

/** OpenAPI 3.0.3 document for /api/public/v1, generated from the same collection table the handlers use, and only for live collections. */
export function buildOpenApi(siteUrl: string, isLive: LiveSwitch) {
  const live = Object.entries(COLLECTIONS).filter(([, type]) => isLive({ type }));
  const problemRef = { $ref: "#/components/schemas/Problem" };
  const problem = (description: string) => ({ description, content: { "application/problem+json": { schema: problemRef } } });
  const notModified = { description: "The record has not changed since the ETag in If-None-Match." };
  const common = {
    "400": problem("A parameter is invalid."),
    "429": { ...problem("Rate limit exceeded."), headers: { "Retry-After": { schema: { type: "integer" }, description: "Seconds until the window resets." } } },
  };
  const paths: Record<string, unknown> = {
    [API_PREFIX]: { get: { operationId: "getIndex", summary: "List the available collections", responses: { "200": { description: "Collections and their sizes.", content: { "application/json": { schema: { type: "object" } } } }, "429": common["429"] } } },
  };
  for (const [name, type] of live) {
    paths[`${API_PREFIX}/${name}`] = {
      get: {
        operationId: `list_${name.replace(/-/g, "_")}`,
        summary: `List ${name}`,
        description: `Stable order (by id). Records with an unknown updated_at are excluded when updated_since is used.`,
        parameters: [
          { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
          { name: "page_size", in: "query", schema: { type: "integer", minimum: 1, maximum: MAX_PAGE_SIZE, default: DEFAULT_PAGE_SIZE } },
          { name: "updated_since", in: "query", description: "Only records whose recorded updated_at is on or after this date.", schema: { type: "string", format: "date" } },
        ],
        responses: {
          "200": { description: `A page of ${type} records.`, content: { "application/json": { schema: { $ref: "#/components/schemas/EntityPage" } } } },
          "304": notModified,
          ...common,
        },
      },
    };
    paths[`${API_PREFIX}/${name}/{id}`] = {
      get: {
        operationId: `get_${name.replace(/-/g, "_")}`,
        summary: `Get one ${type} by its key`,
        description: `The key is the part of the stable id after "${type}:".`,
        parameters: [{ name: "id", in: "path", required: true, description: ID_NOTES[name] ?? "The key of the record: the part of its stable id after the type.", schema: { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$" } }],
        responses: {
          "200": { description: "The record.", content: { "application/json": { schema: { type: "object", properties: { data: { $ref: "#/components/schemas/Entity" } } } } } },
          "304": notModified,
          "404": problem("No such record."),
          ...common,
        },
      },
    };
  }
  const nullableString = { type: "string", nullable: true };
  return {
    openapi: "3.0.3",
    info: {
      title: "Providia public read API",
      version: "1.0.0",
      description: `Read-only, unauthenticated, no private data. Every record has a stable id, a canonical URL, an updated_at the source recorded (null when unknown), a statement of its provenance and typed relationships. Records are informational: they are not offers, guarantees, accreditation or hiring advice. Rate limit: about ${RATE_LIMIT.limit} requests per ${RATE_LIMIT.windowMs / 1000} seconds per client (best effort); responses carry X-RateLimit-* headers.`,
    },
    servers: [{ url: siteUrl }],
    paths,
    components: {
      schemas: {
        Problem: { type: "object", required: ["type", "title", "status", "detail"], properties: { type: { type: "string" }, title: { type: "string" }, status: { type: "integer" }, detail: { type: "string" } } },
        Entity: {
          type: "object",
          required: ["id", "type", "url", "has_own_page", "indexable", "title", "summary", "updated_at", "updated_basis", "provenance", "relationships", "attributes"],
          properties: {
            id: { type: "string", description: "Stable, never reused: <type>:<key>.", example: "programme:example-programme" },
            type: { type: "string", enum: [...ENTITY_TYPES] },
            url: { type: "string", format: "uri", description: "Canonical URL of the page that represents this entity." },
            has_own_page: { type: "boolean", description: "False for cycles and change records, which canonicalise to their programme page." },
            indexable: { type: "boolean", description: "True when the page at url exists and asks to be indexed by search engines. False for pages that render but are noindex (a thin page, a no-news edition, today's edition, which is the /today page) and for records with no page of their own." },
            api_url: { type: "string", format: "uri" },
            title: { type: "string" },
            summary: { type: "string" },
            updated_at: { ...nullableString, description: "Date or timestamp the source recorded. Never a build time. Null when unknown." },
            updated_basis: { type: "string", description: "What updated_at measures." },
            provenance: {
              type: "object",
              properties: {
                basis: { type: "string", enum: ["official_source_review", "authored_framework", "authored_curriculum", "editorial", "derived"] },
                statement: { type: "string" },
                sources: { type: "array", items: { type: "object", properties: { url: { type: "string", format: "uri" }, role: { type: "string", enum: ["official", "reference"] }, label: nullableString, checked_at: nullableString } } },
                verification: { type: "array", nullable: true, items: { type: "object", properties: { field: { type: "string" }, status: { type: "string", enum: ["confirmed", "changed", "unconfirmed", "unchecked"] }, checked_at: nullableString, method: nullableString } } },
              },
            },
            relationships: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  rel: { type: "string" },
                  target: { type: "object", properties: { id: { type: "string" }, type: { type: "string" }, title: { type: "string" }, url: { type: "string", format: "uri" }, api_url: { type: "string", format: "uri" } } },
                  attributes: { type: "object", additionalProperties: true },
                },
              },
            },
            attributes: { type: "object", additionalProperties: true, description: "Type-specific facts. Unknown values are null, never guessed." },
          },
        },
        EntityPage: {
          type: "object",
          properties: {
            data: { type: "array", items: { $ref: "#/components/schemas/Entity" } },
            meta: { type: "object", properties: { page: { type: "integer" }, page_size: { type: "integer" }, total_items: { type: "integer" }, total_pages: { type: "integer" } } },
            links: { type: "object", properties: { self: { type: "string" }, first: { type: "string" }, last: { type: "string" }, next: nullableString, prev: nullableString } },
          },
        },
      },
    },
  };
}
