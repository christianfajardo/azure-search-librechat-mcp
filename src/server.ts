import express, { type NextFunction, type Request, type Response } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { loadConfig, type AppConfig } from "./config.js";
import { searchIndex, type SearchHit } from "./search.js";

const config = loadConfig();

function text(payload: unknown, isError = false) {
  return {
    content: [{ type: "text" as const, text: typeof payload === "string" ? payload : JSON.stringify(payload, null, 2) }],
    isError,
  };
}

function createServer(cfg: AppConfig): McpServer {
  const server = new McpServer({ name: "azure-search", version: "1.0.0" });
  const names = [...cfg.indexes.keys()];
  const catalog = [...cfg.indexes.values()].map((i) => `- ${i.name}: ${i.description}`).join("\n");

  server.tool(
    "list_indexes",
    "List the Azure AI Search indexes available to search, with a description of what each contains.",
    async () =>
      text(
        [...cfg.indexes.values()].map((i) => ({
          index: i.name,
          description: i.description,
          queryType: i.queryType,
          returnedFields: i.select.length ? i.select : "all",
        }))
      )
  );

  server.tool(
    "search_index",
    `Search ONE Azure AI Search index. Choose the index that best matches the question.\nAvailable indexes:\n${catalog}`,
    {
      index: z.string().describe(`Index to search. One of: ${names.join(", ")}`),
      query: z.string().min(1).describe("Search text. Use * to match everything (with a filter)."),
      top: z.number().int().min(1).max(cfg.maxTop).default(cfg.defaultTop).describe("Number of results"),
      filter: z.string().optional().describe("Optional OData $filter expression, e.g. \"category eq 'hotel'\""),
      select: z.array(z.string()).optional().describe("Optional list of fields to return"),
    },
    async ({ index, query, top, filter, select }) => {
      const idx = cfg.indexes.get(index.toLowerCase());
      if (!idx) return text(`Unknown index "${index}". Valid indexes: ${names.join(", ")}`, true);
      try {
        const hits = await searchIndex(cfg, idx, { query, top, filter, select });
        return text({ index: idx.name, count: hits.length, results: hits });
      } catch (err) {
        return text((err as Error).message, true);
      }
    }
  );

  server.tool(
    "search_all",
    `Search several indexes in parallel and return results grouped by index. Use when the right index is unclear or the question spans sources.\nAvailable indexes:\n${catalog}`,
    {
      query: z.string().min(1).describe("Search text"),
      indexes: z.array(z.string()).optional().describe(`Subset of indexes to search. Default: all (${names.join(", ")})`),
      top_per_index: z.number().int().min(1).max(cfg.maxTop).default(3).describe("Results per index"),
      filter: z.string().optional().describe("OData filter applied to every index (must be valid for each schema)"),
    },
    async ({ query, indexes, top_per_index, filter }) => {
      const targets = (indexes?.length ? indexes : names).map((n) => n.toLowerCase());
      const unknown = targets.filter((n) => !cfg.indexes.has(n));
      if (unknown.length) return text(`Unknown index(es): ${unknown.join(", ")}. Valid: ${names.join(", ")}`, true);

      const settled = await Promise.allSettled(
        targets.map((n) => searchIndex(cfg, cfg.indexes.get(n)!, { query, top: top_per_index, filter }))
      );

      const results: Record<string, SearchHit[]> = {};
      const errors: Record<string, string> = {};
      settled.forEach((r, i) => {
        if (r.status === "fulfilled") results[targets[i]] = r.value;
        else errors[targets[i]] = (r.reason as Error).message;
      });

      const allFailed = Object.keys(results).length === 0;
      return text({ results, ...(Object.keys(errors).length ? { errors } : {}) }, allFailed);
    }
  );

  return server;
}

const app = express();
app.use(express.json({ limit: "1mb" }));

function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!config.authToken) return next();
  if (req.header("authorization") === `Bearer ${config.authToken}`) return next();
  res.status(401).json({ jsonrpc: "2.0", error: { code: -32001, message: "Unauthorized" }, id: null });
}

app.get("/health", (_req, res) => {
  res.json({ status: "ok", indexes: [...config.indexes.keys()] });
});

// Stateless: a fresh server + transport per request
app.post("/mcp", requireAuth, async (req, res) => {
  const server = createServer(config);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => {
    transport.close();
    server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("MCP request failed:", err);
    if (!res.headersSent) {
      res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal server error" }, id: null });
    }
  }
});

const methodNotAllowed = (_req: Request, res: Response) => {
  res.status(405).json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null });
};
app.get("/mcp", methodNotAllowed);
app.delete("/mcp", methodNotAllowed);

app.listen(config.port, () => {
  console.log(`azure-search-mcp listening on :${config.port} — indexes: ${[...config.indexes.keys()].join(", ")}`);
});
