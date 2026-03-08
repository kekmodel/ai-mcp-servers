import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { spawn } from "child_process";

const MAX_BUFFER = 10 * 1024 * 1024; // 10MB

interface ExecResult {
  response: string;
  model?: string;
  sessionId?: string;
}

function execGemini(
  prompt: string,
  workingDirectory?: string,
  sessionId?: string
): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    const args = ["-p", prompt, "-y", "-o", "json"];
    if (sessionId) args.push("--resume", sessionId);

    const child = spawn("gemini", args, {
      cwd: workingDirectory || process.cwd(),
      env: process.env,
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (data: Buffer) => {
      if (stdout.length < MAX_BUFFER) stdout += data.toString();
    });
    child.stderr.on("data", (data: Buffer) => {
      if (stderr.length < MAX_BUFFER) stderr += data.toString();
    });

    child.on("close", (code: number | null) => {
      try {
        // -o json: stdout is JSON with response, session_id, and stats.models
        const json = JSON.parse(stdout.trim());
        const response = json.response || "";
        const models = json.stats?.models || {};
        const model = Object.keys(models)[0];
        const sid = json.session_id;
        resolve({ response, model, sessionId: sid });
      } catch {
        // Fallback: treat stdout as plain text
        const output = stdout.trim();
        if (output) {
          resolve({ response: output });
        } else if (stderr.trim()) {
          reject(new Error(stderr.trim()));
        } else {
          reject(new Error(`gemini exited with code ${code}`));
        }
      }
    });

    child.on("error", (err: Error) => reject(err));
  });
}

const server = new Server(
  { name: "gemini-mcp", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "gemini",
      description:
        "Execute Gemini CLI as a sub-agent. Uses model from ~/.gemini/settings.json. Has file read/write, shell, extensions, MCP tools.\n\nMulti-turn: Response ends with [model: ... | sessionId: ...]. To continue the conversation, pass the sessionId value in subsequent calls. Without sessionId, each call starts a fresh session.",
      inputSchema: {
        type: "object" as const,
        properties: {
          prompt: {
            type: "string",
            description: "The prompt to send to Gemini",
          },
          workingDirectory: {
            type: "string",
            description: "Working directory for file access",
          },
          sessionId: {
            type: "string",
            description:
              "Session ID from a previous call to continue the conversation",
          },
        },
        required: ["prompt"],
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  if (name !== "gemini") {
    return {
      content: [{ type: "text", text: `Unknown tool: ${name}` }],
      isError: true,
    };
  }

  try {
    const prompt = args?.prompt as string;
    const workingDirectory = args?.workingDirectory as string | undefined;
    const sessionId = args?.sessionId as string | undefined;
    const result = await execGemini(prompt, workingDirectory, sessionId);

    const meta: string[] = [];
    if (result.model) meta.push(`model: ${result.model}`);
    if (result.sessionId) meta.push(`sessionId: ${result.sessionId}`);
    const suffix = meta.length > 0 ? `\n\n[${meta.join(" | ")}]` : "";

    return { content: [{ type: "text", text: result.response + suffix }] };
  } catch (error) {
    return {
      content: [
        {
          type: "text",
          text: `Error: ${error instanceof Error ? error.message : String(error)}`,
        },
      ],
      isError: true,
    };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);
