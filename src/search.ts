import type { AppConfig, IndexConfig } from "./config.js";

export interface SearchHit {
  index: string;
  score?: number;
  rerankerScore?: number;
  fields: Record<string, unknown>;
}

export interface SearchOptions {
  query: string;
  top: number;
  filter?: string;
  select?: string[];
}

function truncate(value: unknown, max: number): unknown {
  if (typeof value === "string") {
    return value.length > max ? `${value.slice(0, max)}… [truncated ${value.length - max} chars]` : value;
  }
  if (Array.isArray(value)) {
    // Drop embedding-style numeric vectors, keep short arrays
    if (value.length > 50 && value.every((v) => typeof v === "number")) return undefined;
    return value.slice(0, 20).map((v) => truncate(v, max));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, truncate(v, max)])
    );
  }
  return value;
}

export async function searchIndex(
  cfg: AppConfig,
  idx: IndexConfig,
  opts: SearchOptions
): Promise<SearchHit[]> {
  const url = `${idx.endpoint}/indexes/${encodeURIComponent(idx.indexName)}/docs/search?api-version=${cfg.apiVersion}`;

  const select = opts.select?.length ? opts.select : idx.select;
  const body: Record<string, unknown> = {
    search: opts.query,
    top: Math.min(Math.max(opts.top, 1), cfg.maxTop),
    queryType: idx.queryType,
    count: false,
  };
  if (select.length) body.select = select.join(",");
  if (opts.filter) body.filter = opts.filter;
  if (idx.queryType === "semantic") {
    body.semanticConfiguration = idx.semanticConfig ?? "default";
  }

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "api-key": idx.apiKey },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });

  if (!res.ok) {
    const detail = (await res.text()).slice(0, 500);
    throw new Error(`Azure Search "${idx.name}" returned ${res.status}: ${detail}`);
  }

  const json = (await res.json()) as { value?: Record<string, unknown>[] };

  return (json.value ?? []).map((doc) => {
    const { ["@search.score"]: score, ["@search.rerankerScore"]: rerankerScore, ...rest } = doc as Record<
      string,
      unknown
    >;
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rest)) {
      if (k.startsWith("@search.")) continue;
      const t = truncate(v, cfg.maxFieldChars);
      if (t !== undefined) fields[k] = t;
    }
    return {
      index: idx.name,
      score: score as number | undefined,
      rerankerScore: rerankerScore as number | undefined,
      fields,
    };
  });
}
