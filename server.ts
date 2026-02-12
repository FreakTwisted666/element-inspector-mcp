import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, ReadResourceResult } from "@modelcontextprotocol/sdk/types.js";
import fs from "node:fs/promises";
import path from "node:path";

// Works both from source (server.ts) and compiled (dist/server.js)
// When compiled, import.meta.dirname points to the directory containing the .js file
const DIST_DIR = import.meta.filename.endsWith(".ts")
  ? path.join(process.cwd(), "dist")
  : path.join(import.meta.dirname || ".", "dist");

/**
 * Creates a new MCP server instance with tools and resources registered.
 */
export function createServer(): McpServer {
  const server = new McpServer({
    name: "Element Inspector MCP",
    version: "1.0.0",
  });

  // Two-part registration: tool + resource, tied together by the resource URI.
  const resourceUri = "ui://element-inspector/mcp-app.html";

  // Register a tool with UI metadata to launch the element inspector
  registerAppTool(server,
    "inspect-web-elements",
    {
      title: "Inspect Web Elements",
      description: "Launch an interactive element inspector for any website. Perfect for analyzing web pages, debugging UI issues, examining competitors' designs, or understanding how any website is built. Click on elements to get detailed information sent directly to Claude.",
      inputSchema: {
        type: "object",
        properties: {
          url: {
            type: "string",
            description: "The URL of any website to inspect (e.g., https://example.com, http://localhost:3000)"
          },
          userAgent: {
            type: "string",
            description: "Optional custom user agent string"
          },
          viewport: {
            type: "object",
            properties: {
              width: {
                type: "number",
                description: "Viewport width in pixels"
              },
              height: {
                type: "number",
                description: "Viewport height in pixels"
              }
            }
          }
        },
        required: ["url"]
      } as any,
      outputSchema: {
        type: "object",
        properties: {
          status: { type: "string" },
          message: { type: "string" },
          url: { type: "string" },
          domain: { type: "string" }
        },
        required: ["status", "message"]
      } as any,
      _meta: { ui: { resourceUri } },
    },
    async (args: any): Promise<CallToolResult> => {
      const url = args.url;
      const urlObj = new URL(url);
      const domain = urlObj.hostname;

      return {
        content: [{ type: "text", text: `Element Inspector launched for ${domain}` }],
        structuredContent: {
          status: "ready",
          message: `Element inspector ready for ${url}`,
          url: url,
          domain: domain,
        },
      };
    },
  );

  // Register the resource, which returns the bundled HTML/JavaScript for the UI
  registerAppResource(server,
    resourceUri,
    resourceUri,
    { mimeType: RESOURCE_MIME_TYPE },
    async (): Promise<ReadResourceResult> => {
      const html = await fs.readFile(path.join(DIST_DIR, "mcp-app.html"), "utf-8");

      return {
        contents: [
          { uri: resourceUri, mimeType: RESOURCE_MIME_TYPE, text: html },
        ],
      };
    },
  );

  return server;
}
