const chat = document.querySelector("#chat");
const chatForm = document.querySelector("#chatForm");
const messageInput = document.querySelector("#message");
const modelInput = document.querySelector("#model");
const sendButton = document.querySelector("#sendButton");
const clearButton = document.querySelector("#clearButton");
const statusElement = document.querySelector("#status");

let messages = [];
let isGenerating = false;

function addMessage(role, content = "") {
  document.querySelector("#emptyState")?.remove();
  const element = document.createElement("div");
  element.className = `message ${role}`;
  element.textContent = content;
  chat.append(element);
  chat.scrollTop = chat.scrollHeight;
  return element;
}

function setGenerating(generating) {
  isGenerating = generating;
  sendButton.disabled = generating;
  clearButton.disabled = generating;
  messageInput.disabled = generating;
  sendButton.querySelector("span").textContent = generating ? "Thinking" : "Send";
}

function setStatus(state, text) {
  statusElement.className = `status ${state}`;
  statusElement.querySelector("span:last-child").textContent = text;
}

async function checkHealth() {
  try {
    const response = await fetch("/api/health");
    if (!response.ok) throw new Error();
    setStatus("online", "Web app online");
  } catch {
    setStatus("offline", "Web app offline");
  }
}

async function* streamChat(model, conversation) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages: conversation }),
  });

  if (!response.ok) {
    const body = await response.json();
    throw new Error(body.error || "The chat request failed");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() || "";
    for (const block of blocks) {
      const line = block.split("\n").find((item) => item.startsWith("data: "));
      if (!line) continue;
      const event = JSON.parse(line.slice(6));
      if (event.error) throw new Error(event.error);
      if (event.done) return;
      if (event.content) {
        yield event.content;
      }
    }
  }
}

chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (isGenerating) return;

  const content = messageInput.value.trim();
  const model = modelInput.value.trim();
  if (!content || !model) return;

  addMessage("user", content);
  messages.push({ role: "user", content });
  messageInput.value = "";
  messageInput.style.height = "auto";
  setGenerating(true);

  const assistantElement = addMessage("assistant");
  let fullResponse = "";

  try {
    for await (const chunk of streamChat(model, messages)) {
      fullResponse += chunk;
      assistantElement.textContent = fullResponse;
      chat.scrollTop = chat.scrollHeight;
    }
    if (!fullResponse) {
      throw new Error("Ollama returned an empty response");
    }
    messages.push({ role: "assistant", content: fullResponse });
  } catch (error) {
    assistantElement.className = "message error";
    assistantElement.textContent = error.message;
  } finally {
    setGenerating(false);
    messageInput.focus();
  }
});

clearButton.addEventListener("click", () => {
  messages = [];
  chat.replaceChildren();
  const empty = document.createElement("div");
  empty.className = "empty-state";
  empty.id = "emptyState";
  empty.innerHTML =
    '<div class="empty-icon">G</div><h2>How can I help?</h2><p>Ask a question to start a private conversation.</p>';
  chat.append(empty);
  messageInput.focus();
});

messageInput.addEventListener("input", () => {
  messageInput.style.height = "auto";
  messageInput.style.height = `${Math.min(messageInput.scrollHeight, 180)}px`;
});

messageInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});

checkHealth();
