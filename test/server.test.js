const test = require("node:test");
const assert = require("node:assert/strict");
const { createServer, validateChatRequest } = require("../server");

function request(server, path, options = {}) {
  const address = server.address();
  return fetch(`http://127.0.0.1:${address.port}${path}`, options);
}

test("validates chat requests", () => {
  assert.equal(
    validateChatRequest({ messages: [{ role: "user", content: "Hello" }] }),
    null,
  );
  assert.match(
    validateChatRequest({ messages: [] }),
    /non-empty array/,
  );
  assert.match(
    validateChatRequest({
      messages: [{ role: "unknown", content: "Hello" }],
    }),
    /role/,
  );
});

test("serves health and static files", async (t) => {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise((resolve) => server.once("listening", resolve));

  const health = await request(server, "/api/health");
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: "ok" });

  const index = await request(server, "/");
  assert.equal(index.status, 200);
  assert.match(await index.text(), /Garuda Chatbot/);
});

test("rejects invalid chat requests", async (t) => {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise((resolve) => server.once("listening", resolve));

  const response = await request(server, "/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [] }),
  });

  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /non-empty array/);
});

test("streams Ollama chat responses", async (t) => {
  const fetchImpl = async () =>
    new Response(
      '{"message":{"content":"Hello"}}\n{"done":true}\n',
      { status: 200 },
    );
  const server = createServer({ fetchImpl });
  server.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise((resolve) => server.once("listening", resolve));

  const response = await request(server, "/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "llama3.2:1b",
      messages: [{ role: "user", content: "Hi" }],
    }),
  });

  assert.equal(response.status, 200);
  const body = await response.text();
  assert.match(body, /Hello/);
  assert.match(body, /done/);
});
