# Garuda Chatbot

A free, self-hosted AI chat website powered by [Ollama](https://ollama.com/).
The Node.js server proxies Ollama so the browser never needs direct access to the
Ollama API.

## Run locally

1. Install Ollama from [ollama.com](https://ollama.com/) and make sure it is running.
2. Download a model:

   ```bash
   ollama pull llama3.2:1b
   ```

3. Start the website:

   ```bash
   npm start
   ```

4. Open <http://localhost:3000>.

The app uses `llama3.2:1b` by default. You can enter any Ollama model name in the
web interface after downloading it with `ollama pull <model>`.

## Configuration

- `PORT`: website port. Defaults to `3000`.
- `OLLAMA_URL`: Ollama API URL. Defaults to `http://127.0.0.1:11434`.

For example:

```bash
PORT=8080 OLLAMA_URL=http://ollama-server:11434 npm start
```

## Deploy online

Deploy this Node.js application to a Node-capable host and set `OLLAMA_URL` to a
reachable Ollama server. Ollama itself must run on a machine with enough memory
for the selected model. Ollama models and the application software are free, but
the server or hosting platform may have a cost.

The server is zero-dependency and requires Node.js 18 or newer.

## Test

```bash
npm test
```
