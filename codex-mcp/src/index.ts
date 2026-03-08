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

function execCodex(
  prompt: string,
  workingDirectory?: string,
  sessionId?: string
): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    const args: string[] = ["exec", "--full-auto", "--skip-git-repo-check"];
    if (workingDirectory) args.push("-C", workingDirectory);

    if (sessionId) {
      // Resume existing conversation
      args.push("resume", sessionId, prompt);
    } else {
      args.push(prompt);
    }

    const child = spawn("codex", args, {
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

    child.on("close", (code) => {
      const response = stdout || stderr;
      if (response) {
        const modelMatch = stderr.match(/^model:\s*(.+)$/m);
        const sessionMatch = stderr.match(
          /(?:conversation|session)\s*id\s*:\s*([a-zA-Z0-9_-]+)/i
        );
        resolve({
          response: response.trim(),
          model: modelMatch?.[1]?.trim(),
          sessionId: sessionMatch?.[1]?.trim(),
        });
      } else {
        reject(new Error(`codex exited with code ${code}`));
      }
    });

    child.on("error", (err: Error) => reject(err));
  });
}

const server = new Server(
  { name: "codex-mcp", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "codex",
      description:
        "Execute Codex CLI as a sub-agent. Uses model from ~/.codex/config.toml. Has file read/write, shell execution, web search capabilities.\n\nMulti-turn: Response ends with [model: ... | sessionId: ...]. To continue the conversation, pass the sessionId value in subsequent calls. Without sessionId, each call starts a fresh session.",
      inputSchema: {
        type: "object" as const,
        properties: {
          prompt: {
            type: "string",
            description: "The prompt to send to Codex",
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
  if (name !== "codex") {
    return {
      content: [{ type: "text", text: `Unknown tool: ${name}` }],
      isError: true,
    };
  }

  try {
    const prompt = args?.prompt as string;
    const workingDirectory = args?.workingDirectory as string | undefined;
    const sessionId = args?.sessionId as string | undefined;
    const result = await execCodex(prompt, workingDirectory, sessionId);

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
