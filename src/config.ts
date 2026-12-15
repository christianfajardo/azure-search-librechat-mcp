export type QueryType = "simple" | "full" | "semantic";

export interface IndexConfig {
  /** Name the agent uses, e.g. "hotels" */
  name: string;
  endpoint: string;
  indexName: string;
  apiKey: string;
  description: string;
  /** Fields to return. Empty = all non-vector fields Azure returns. */
  select: string[];
  queryType: QueryType;
  semanticConfig?: string;
}

export interface AppConfig {
  port: number;
  authToken?: string;
  apiVersion: string;
  maxFieldChars: number;
  defaultTop: number;
  maxTop: number;
  indexes: Map<string, IndexConfig>;
}

const env = process.env;

function envKey(name: string): string {
  return name.toUpperCase().replace(/[^A-Z0-9]/g, "_");
}

function int(value: string | undefined, fallback: number): number {
  const n = value ? parseInt(value, 10) : NaN;
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function loadConfig(): AppConfig {
  const names = (env.AZURE_SEARCH_INDEXES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (names.length === 0) {
    throw new Error(
      "AZURE_SEARCH_INDEXES is empty. Set it to a comma-separated list of index aliases, e.g. AZURE_SEARCH_INDEXES=hotels,docs"
    );
  }

  const indexes = new Map<string, IndexConfig>();
  const problems: string[] = [];

  for (const name of names) {
    const p = `AZURE_SEARCH_${envKey(name)}_`;
    const endpoint = (env[`${p}ENDPOINT`] ?? env.AZURE_SEARCH_DEFAULT_ENDPOINT ?? "").replace(/\/+$/, "");
    const apiKey = env[`${p}API_KEY`] ?? env.AZURE_SEARCH_DEFAULT_API_KEY ?? "";
    const indexName = env[`${p}INDEX_NAME`] ?? "";
    const queryType = (env[`${p}QUERY_TYPE`] ?? "simple").toLowerCase() as QueryType;

    if (!endpoint) problems.push(`${p}ENDPOINT (or AZURE_SEARCH_DEFAULT_ENDPOINT)`);
    if (!apiKey) problems.push(`${p}API_KEY (or AZURE_SEARCH_DEFAULT_API_KEY)`);
    if (!indexName) problems.push(`${p}INDEX_NAME`);
    if (!["simple", "full", "semantic"].includes(queryType)) {
      problems.push(`${p}QUERY_TYPE must be simple, full or semantic`);
    }

    indexes.set(name.toLowerCase(), {
      name: name.toLowerCase(),
      endpoint,
      indexName,
      apiKey,
      description: env[`${p}DESCRIPTION`] ?? `Azure AI Search index "${indexName}"`,
      select: (env[`${p}SELECT`] ?? "").split(",").map((s) => s.trim()).filter(Boolean),
      queryType,
      semanticConfig: env[`${p}SEMANTIC_CONFIG`] || undefined,
    });
  }

  if (problems.length) {
    throw new Error(`Missing or invalid environment variables:\n  - ${problems.join("\n  - ")}`);
  }

  return {
    port: int(env.PORT, 3001),
    authToken: env.MCP_AUTH_TOKEN || undefined,
    apiVersion: env.AZURE_SEARCH_API_VERSION ?? "2024-07-01",
    maxFieldChars: int(env.MAX_FIELD_CHARS, 1500),
    defaultTop: int(env.DEFAULT_TOP, 5),
    maxTop: int(env.MAX_TOP, 20),
    indexes,
  };
}
