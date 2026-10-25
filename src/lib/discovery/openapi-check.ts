/**
 * Dependency-free structural check of an OpenAPI 3.0.x document. It is not a full JSON Schema validation of the OpenAPI
 * meta-schema; it checks the rules whose breakage makes client generators and documentation tools fail:
 * required top-level fields, path templates against declared path parameters, unique operationIds, response descriptions,
 * parameter shape, resolvable `$ref`s, known schema types, and `required` naming only declared properties.
 * Returns problems; an empty list means the document passed.
 */
type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];
const SCHEMA_TYPES = new Set(["string", "number", "integer", "boolean", "array", "object"]);
const PARAM_IN = new Set(["query", "header", "path", "cookie"]);

export function validateOpenApi(doc: unknown): string[] {
  const problems: string[] = [];
  const add = (where: string, msg: string): void => { problems.push(`${where}: ${msg}`); };
  if (!isObj(doc)) return ["$: document is not an object"];
  if (typeof doc.openapi !== "string" || !/^3\.0\.\d+$/.test(doc.openapi)) add("openapi", "must be a 3.0.x version string");
  const info = doc.info;
  if (!isObj(info) || typeof info.title !== "string" || !info.title || typeof info.version !== "string" || !info.version) add("info", "needs a title and a version");
  if (!Array.isArray(doc.servers) || !doc.servers.length || !doc.servers.every((s) => isObj(s) && typeof s.url === "string" && /^https?:\/\//.test(s.url))) add("servers", "needs absolute server urls");
  const components = isObj(doc.components) ? doc.components : {};
  const schemas = isObj(components.schemas) ? components.schemas : {};

  const resolveRef = (ref: string, where: string) => {
    const m = /^#\/components\/schemas\/([A-Za-z0-9._-]+)$/.exec(ref);
    if (!m || !(m[1] in schemas)) add(where, `unresolved $ref ${ref}`);
  };
  const checkSchema = (schema: unknown, where: string, depth = 0): void => {
    if (depth > 12) return add(where, "schema nesting is too deep");
    if (!isObj(schema)) return add(where, "schema is not an object");
    if (typeof schema.$ref === "string") return resolveRef(schema.$ref, where);
    if (schema.type !== undefined && (typeof schema.type !== "string" || !SCHEMA_TYPES.has(schema.type))) add(where, `unknown type ${String(schema.type)}`);
    if (schema.type === "array") {
      if (schema.items === undefined) add(where, "array without items");
      else checkSchema(schema.items, `${where}.items`, depth + 1);
    }
    if (schema.enum !== undefined && (!Array.isArray(schema.enum) || !schema.enum.length)) add(where, "enum must be a non-empty array");
    if (schema.nullable !== undefined && typeof schema.nullable !== "boolean") add(where, "nullable must be boolean");
    const props = isObj(schema.properties) ? schema.properties : undefined;
    if (schema.properties !== undefined && !props) add(where, "properties must be an object");
    if (schema.required !== undefined) {
      if (!Array.isArray(schema.required) || !schema.required.every((r) => typeof r === "string")) add(where, "required must be a string array");
      else if (props) for (const r of schema.required as string[]) if (!(r in props)) add(where, `required property ${r} is not declared`);
    }
    if (props) for (const [k, v] of Object.entries(props)) checkSchema(v, `${where}.properties.${k}`, depth + 1);
    if (isObj(schema.additionalProperties)) checkSchema(schema.additionalProperties, `${where}.additionalProperties`, depth + 1);
  };
  const checkParams = (params: unknown, where: string): Array<{ name: string; in: string; required: boolean }> => {
    if (params === undefined) return [];
    if (!Array.isArray(params)) {
      add(where, "parameters must be an array");
      return [];
    }
    const seen = new Set<string>();
    const out: Array<{ name: string; in: string; required: boolean }> = [];
    params.forEach((p, i) => {
      const at = `${where}[${i}]`;
      if (!isObj(p)) return add(at, "parameter is not an object");
      if (typeof p.name !== "string" || !p.name) add(at, "parameter needs a name");
      if (typeof p.in !== "string" || !PARAM_IN.has(p.in)) add(at, "parameter.in is invalid");
      if (p.in === "path" && p.required !== true) add(at, "path parameters must be required: true");
      if (!isObj(p.schema)) add(at, "parameter needs a schema");
      else checkSchema(p.schema, `${at}.schema`);
      const key = `${String(p.in)}:${String(p.name)}`;
      if (seen.has(key)) add(at, `duplicate parameter ${key}`);
      seen.add(key);
      out.push({ name: String(p.name), in: String(p.in), required: p.required === true });
    });
    return out;
  };

  const paths = doc.paths;
  if (!isObj(paths) || !Object.keys(paths).length) add("paths", "needs at least one path");
  const operationIds = new Set<string>();
  if (isObj(paths)) {
    for (const [path, item] of Object.entries(paths)) {
      if (!path.startsWith("/")) add(`paths.${path}`, "must start with /");
      if (!isObj(item)) {
        add(`paths.${path}`, "path item is not an object");
        continue;
      }
      const templated = [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
      const shared = checkParams(item.parameters, `paths.${path}.parameters`);
      const ops = METHODS.filter((m) => m in item);
      if (!ops.length) add(`paths.${path}`, "no operations");
      for (const method of ops) {
        const op = item[method];
        const at = `paths.${path}.${method}`;
        if (!isObj(op)) {
          add(at, "operation is not an object");
          continue;
        }
        if (typeof op.operationId !== "string" || !op.operationId) add(at, "operationId is required");
        else if (operationIds.has(op.operationId)) add(at, `duplicate operationId ${op.operationId}`);
        else operationIds.add(op.operationId);
        const own = checkParams(op.parameters, `${at}.parameters`);
        const declared = new Set([...shared, ...own].filter((p) => p.in === "path").map((p) => p.name));
        for (const t of templated) if (!declared.has(t)) add(at, `path parameter {${t}} is not declared`);
        for (const d of declared) if (!templated.includes(d)) add(at, `path parameter ${d} is not in the path template`);
        const responses = op.responses;
        if (!isObj(responses) || !Object.keys(responses).length) {
          add(at, "responses are required");
          continue;
        }
        if (!Object.keys(responses).some((c) => /^2\d\d$/.test(c))) add(at, "needs a 2xx response");
        for (const [code, response] of Object.entries(responses)) {
          const r = `${at}.responses.${code}`;
          if (!/^([1-5]\d\d|default)$/.test(code)) add(r, "invalid status code key");
          if (!isObj(response)) {
            add(r, "response is not an object");
            continue;
          }
          if (typeof response.$ref === "string") continue;
          if (typeof response.description !== "string" || !response.description) add(r, "response needs a description");
          if (isObj(response.content)) for (const [type, media] of Object.entries(response.content)) if (isObj(media) && media.schema !== undefined) checkSchema(media.schema, `${r}.content.${type}.schema`);
        }
      }
    }
  }
  for (const [name, schema] of Object.entries(schemas)) checkSchema(schema, `components.schemas.${name}`);
  return problems;
}
