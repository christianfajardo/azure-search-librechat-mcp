# Azure Search - Librechat MCP

![Azure](https://img.shields.io/badge/Azure-0078D4)
![AI](https://img.shields.io/badge/AI-8A2BE2)
![Search](https://img.shields.io/badge/Search-2EA44F)
![MCP](https://img.shields.io/badge/MCP-000000?logo=modelcontextprotocol&logoColor=white)
![Multi-Index](https://img.shields.io/badge/Multi--Index-F97316)
![LibreChat](https://img.shields.io/badge/LibreChat-0EA5E9)

> **One index is never enough.** LibreChat's built-in Azure AI Search tool is limited to a single index.
> Break that limit with one MCP server: streamable HTTP, parallel fan-out search, and new indexes added
> by config, not code.

MCP server (streamable HTTP) that exposes **multiple Azure AI Search indexes** to LibreChat agents,
working around the built-in tool's single-index limit.

## Tools

| Tool | Purpose |
|---|---|
| `list_indexes` | Lists configured indexes and what each contains |
| `search_index` | Searches one index (`index`, `query`, `top`, `filter`, `select`) |
| `search_all` | Searches several/all indexes in parallel, results grouped by index |

## Adding an index

1. Add its alias to `AZURE_SEARCH_INDEXES` in `.env`.
2. Add `AZURE_SEARCH_<ALIAS>_INDEX_NAME` and `..._DESCRIPTION` (plus `ENDPOINT` / `API_KEY` if they
   differ from the `AZURE_SEARCH_DEFAULT_*` values).
3. `docker compose up -d --build azure-search-mcp`

No code changes. The description matters: the agent reads it to decide which index to query.

## Environment variables

Per index (`<ALIAS>` = alias upper-cased, non-alphanumerics become `_`):

| Variable | Required | Notes |
|---|---|---|
| `AZURE_SEARCH_<ALIAS>_INDEX_NAME` | yes | Actual index name in Azure |
| `AZURE_SEARCH_<ALIAS>_ENDPOINT` | no* | Falls back to `AZURE_SEARCH_DEFAULT_ENDPOINT` |
| `AZURE_SEARCH_<ALIAS>_API_KEY` | no* | Falls back to `AZURE_SEARCH_DEFAULT_API_KEY`. Use a **query key** |
| `AZURE_SEARCH_<ALIAS>_DESCRIPTION` | no | Shown to the agent |
| `AZURE_SEARCH_<ALIAS>_SELECT` | no | Comma-separated fields to return |
| `AZURE_SEARCH_<ALIAS>_QUERY_TYPE` | no | `simple` (default), `full`, `semantic` |
| `AZURE_SEARCH_<ALIAS>_SEMANTIC_CONFIG` | no | Semantic configuration name (default `default`) |

\* Must come from either the per-index or default variable.

Global: `AZURE_SEARCH_INDEXES`, `AZURE_SEARCH_DEFAULT_ENDPOINT`, `AZURE_SEARCH_DEFAULT_API_KEY`,
`PORT` (3001), `MCP_AUTH_TOKEN`, `AZURE_SEARCH_API_VERSION` (2024-07-01), `MAX_FIELD_CHARS` (1500),
`DEFAULT_TOP` (5), `MAX_TOP` (20).

Azure Government: use your `*.search.azure.us` endpoint.

## Deploy with LibreChat (Docker)

1. Copy this folder next to your LibreChat `docker-compose.yml`, then `cp .env.example .env` and fill it in.
2. Merge `docker-compose.yml` into your compose file.
3. Add `librechat.yaml.snippet` to your `librechat.yaml`.
4. `docker compose up -d --build azure-search-mcp && docker compose restart api`
5. In LibreChat, add the `azure-search` MCP tools to your agent and mention in its instructions when
   to use each index.

## Local run / test

```bash
cp .env.example .env   # edit values
npm install
npm run dev            # http://localhost:3001
curl localhost:3001/health
```

List tools:

```bash
curl -s localhost:3001/mcp -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## Notes

- Stateless: a new MCP server instance is created per request, so it scales horizontally.
- Long text fields are truncated and large numeric vectors are dropped to keep agent context small.
- Set `MCP_AUTH_TOKEN` if the container is reachable by anything other than LibreChat.
