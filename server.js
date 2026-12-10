const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PUBLIC_DIR = path.join(__dirname, "public");
const DEFAULT_OLLAMA_URL = "http://127.0.0.1:11434";
const MAX_MESSAGES = 50;
const MAX_MESSAGE_LENGTH = 10_000;

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};

function sendJson(response, statusCode, value) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(value));
}

function validateChatRequest(body) {
  if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
    return "messages must be a non-empty array";
  }
  if (body.messages.length > MAX_MESSAGES) {
    return `messages cannot contain more than ${MAX_MESSAGES} items`;
  }

  for (const message of body.messages) {
    if (!message || typeof message !== "object") {
      return "each message must be an object";
    }
    if (!["system", "user", "assistant"].includes(message.role)) {
      return "message role must be system, user, or assistant";
    }
    if (typeof message.content !== "string" || message.content.length === 0) {
      return "message content must be a non-empty string";
    }
    if (message.content.length > MAX_MESSAGE_LENGTH) {
      return `message content cannot exceed ${MAX_MESSAGE_LENGTH} characters`;
    }
  }

  if (
    body.model !== undefined &&
    (typeof body.model !== "string" ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(body.model))
  ) {
    return "model is invalid";
  }

  return null;
}

async function readJson(request) {
  const chunks = [];
  let size = 0;

  for await (const chunk of request) {
    size += chunk.length;
    if (size > 1_000_000) {
      throw new Error("Request body is too large");
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("Request body must contain valid JSON");
  }
}

function getStaticPath(urlPath) {
  const pathname = decodeURIComponent(urlPath);
  const relativePath = pathname === "/" ? "index.html" : pathname.slice(1);
  const target = path.resolve(PUBLIC_DIR, relativePath);
  const publicRoot = `${PUBLIC_DIR}${path.sep}`;

  if (!target.startsWith(publicRoot)) {
    return null;
  }
  return target;
}

function createServer(options = {}) {
  const ollamaUrl = (options.ollamaUrl || process.env.OLLAMA_URL || DEFAULT_OLLAMA_URL)
    .replace(/\/+$/, "");
  const fetchImpl = options.fetchImpl || fetch;

  return http.createServer(async (request, response) => {
    const url = new URL(request.url || "/", "http://localhost");

    if (request.method === "GET" && url.pathname === "/api/health") {
      sendJson(response, 200, { status: "ok" });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/chat") {
      try {
        const body = await readJson(request);
        const validationError = validateChatRequest(body);
        if (validationError) {
          sendJson(response, 400, { error: validationError });
          return;
        }

        const upstream = await fetchImpl(`${ollamaUrl}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: body.model || "llama3.2:1b",
            messages: body.messages,
            stream: true,
          }),
        });

        if (!upstream.ok) {
          const details = await upstream.text();
          sendJson(response, 502, {
            error: `Ollama returned ${upstream.status}: ${details.slice(0, 500)}`,
          });
          return;
        }

        response.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        });

        let buffer = "";
        for await (const chunk of upstream.body) {
          buffer += Buffer.from(chunk).toString("utf8");
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (!line.trim()) continue;
            const event = JSON.parse(line);
            if (event.message?.content) {
              response.write(`data: ${JSON.stringify({ content: event.message.content })}\n\n`);
            }
            if (event.done) {
              response.write(`data: ${JSON.stringify({ done: true })}\n\n`);
            }
          }
        }

        if (buffer.trim()) {
          const event = JSON.parse(buffer);
          if (event.message?.content) {
            response.write(`data: ${JSON.stringify({ content: event.message.content })}\n\n`);
          }
          if (event.done) {
            response.write(`data: ${JSON.stringify({ done: true })}\n\n`);
          }
        }
        response.end();
      } catch (error) {
        if (!response.headersSent) {
          sendJson(response, 502, {
            error: "Could not reach Ollama. Make sure Ollama is running.",
          });
        } else {
          response.write(`data: ${JSON.stringify({ error: error.message })}\n\n`);
          response.end();
        }
      }
      return;
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      sendJson(response, 405, { error: "Method not allowed" });
      return;
    }

    let staticPath;
    try {
      staticPath = getStaticPath(url.pathname);
    } catch {
      sendJson(response, 400, { error: "Invalid URL" });
      return;
    }

    if (!staticPath) {
      sendJson(response, 403, { error: "Forbidden" });
      return;
    }

    fs.stat(staticPath, (statError, stats) => {
      if (statError || !stats.isFile()) {
        sendJson(response, 404, { error: "Not found" });
        return;
      }

      const contentType = MIME_TYPES[path.extname(staticPath)] || "application/octet-stream";
      response.writeHead(200, {
        "Content-Type": contentType,
        "Cache-Control": "no-cache",
      });
      if (request.method === "HEAD") {
        response.end();
      } else {
        fs.createReadStream(staticPath).pipe(response);
      }
    });
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const server = createServer();
  server.listen(port, "0.0.0.0", () => {
    console.log(`Garuda Chatbot is running at http://localhost:${port}`);
  });
}

module.exports = { createServer, validateChatRequest };
