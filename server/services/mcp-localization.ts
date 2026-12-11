import { MCP_ENGLISH } from './mcp-en.js';

const englishCatalog: Record<string, readonly [string, string]> = {
  ...MCP_ENGLISH,
  ghl_search: [
    'Search tools',
    'Search all HyperLevel tools for CRM, deals, tasks, inbox, invoices, social media, courses, accounting and more. Use German or English keywords. Results include the tool name, description and inputSchema. Run a result with ghl_execute. For routes without a dedicated tool, use ghl_api_routes and ghl_api.',
  ],
  ghl_execute: [
    'Run tool',
    'Run a tool returned by ghl_search: set tool to its name, such as "ghl_upsert_contact", and arguments to an object that matches its inputSchema. The same access checks, validations and audit log apply as for a direct call.',
  ],
};

export function localizeMcpMetadata<T extends { name: string; title: string; description: string }>(tool: T, english: boolean): T {
  if (!english || !Object.hasOwn(englishCatalog, tool.name)) return tool;
  const [title, description] = englishCatalog[tool.name];
  return { ...tool, title, description };
}
