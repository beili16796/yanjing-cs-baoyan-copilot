const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "app");
const port = Number(process.env.PORT || 4173);
const apiBaseUrl = (process.env.YANJING_API_BASE_URL || "https://ai.space.cx/v1").replace(/\/$/, "");
const apiModel = process.env.YANJING_MODEL || "gpt-5.5";
const reasoningEffort = process.env.YANJING_REASONING_EFFORT || "xhigh";

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

function createServer() {
  return http.createServer((request, response) => {
    const url = new URL(request.url, `http://${request.headers.host}`);

    if (url.pathname.startsWith("/api/")) {
      handleApi(request, response, url).catch((error) => {
        response.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({ ok: false, error: error.message || "server_error" }));
      });
      return;
    }

    const safePath = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    const requestedPath = safePath || "index.html";
    const filePath = path.normalize(path.join(root, requestedPath));

    if (!filePath.startsWith(root)) {
      response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Forbidden");
      return;
    }

    fs.readFile(filePath, (error, content) => {
      if (error) {
        fs.readFile(path.join(root, "index.html"), (fallbackError, fallback) => {
          if (fallbackError) {
            response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
            response.end("Not found");
            return;
          }
          response.writeHead(200, { "Content-Type": mimeTypes[".html"] });
          response.end(fallback);
        });
        return;
      }

      const ext = path.extname(filePath);
      response.writeHead(200, {
        "Content-Type": mimeTypes[ext] || "application/octet-stream",
        "Cache-Control": "no-store",
      });
      response.end(content);
    });
  });
}

async function handleApi(request, response, url) {
  if (url.pathname === "/api/health") {
    sendJson(response, 200, {
      ok: true,
      model: apiModel,
      baseUrl: apiBaseUrl,
      hasKey: Boolean(getApiKey()),
      storage: "disabled",
    });
    return;
  }

  if (request.method !== "POST") {
    sendJson(response, 405, { ok: false, error: "method_not_allowed" });
    return;
  }

  const body = await readJson(request);
  const route = url.pathname.replace("/api/", "");
  const prompt = buildPrompt(route, body);
  if (!prompt) {
    sendJson(response, 404, { ok: false, error: "unknown_api_route" });
    return;
  }

  const apiKey = getApiKey();
  if (!apiKey) {
    sendJson(response, 200, {
      ok: false,
      error: "missing_api_key",
      message: "未配置 YANJING_API_KEY 或 OPENAI_API_KEY，已由前端本地规则兜底。",
    });
    return;
  }

  const modelText = await callModel(apiKey, prompt);
  const parsed = parseModelJson(modelText);
  sendJson(response, 200, {
    ok: true,
    route,
    model: apiModel,
    baseUrl: apiBaseUrl,
    text: modelText,
    data: parsed,
  });
}

function getApiKey() {
  return process.env.YANJING_API_KEY || process.env.OPENAI_API_KEY || "";
}

function sendJson(response, status, payload) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(payload));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let raw = "";
    request.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1500000) {
        reject(new Error("request_too_large"));
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("invalid_json"));
      }
    });
  });
}

function buildPrompt(route, body) {
  const shared = [
    "你是研镜 CS-Baoyan-Copilot 的后端智能模块，场景是中国高校计算机保研复试。",
    "请只基于用户提供的脱敏简历、目标院校、导师方向、面试模式和对话历史分析，不要编造真实个人信息。",
    "输出必须是严格 JSON，不要 Markdown，不要代码块。",
  ].join("\n");

  if (route === "strategy") {
    return {
      system: shared,
      user: [
        "任务：生成针对性面试策略卡。",
        "JSON schema:",
        '{"summary":"string","highlights":["string"],"preparationPoints":["string"],"focusRatio":[{"label":"string","value":number}],"openingQuestions":["string"],"mentorFit":"string","sourceNote":"string"}',
        "要求：preparationPoints 使用“重点准备建议”语气，不使用恐吓式措辞；openingQuestions 必须具体到科研/项目/基础课追问。",
        `输入：${JSON.stringify(body)}`,
      ].join("\n"),
    };
  }

  if (route === "interview") {
    return {
      system: shared,
      user: [
        "任务：扮演顶尖高校计算机复试面试官，基于上一轮回答生成下一问。",
        "JSON schema:",
        '{"question":"string","focusTag":"string","rationale":"string"}',
        "要求：每次只问一个问题；优先追问上一轮回答里的空泛、缺证据或逻辑跳跃；语气专业克制。",
        `输入：${JSON.stringify(body)}`,
      ].join("\n"),
    };
  }

  if (route === "report") {
    return {
      system: shared,
      user: [
        "任务：生成导师视角复盘报告。",
        "JSON schema:",
        '{"summary":"string","scores":[{"label":"string","score":number,"reason":"string","evidence":["string"]}],"questionReviews":[{"index":number,"question":"string","studentAnswer":"string","issue":"string","refinedAnswer":"string","nextAction":"string"}],"nextPlan":["string"],"sourceNote":"string"}',
        "要求：评分必须说明依据；逐题复盘要可执行；不要泄露或推断真实个人身份。",
        `输入：${JSON.stringify(body)}`,
      ].join("\n"),
    };
  }

  return null;
}

async function callModel(apiKey, prompt) {
  const responsePayload = {
    model: apiModel,
    input: [
      { role: "system", content: prompt.system },
      { role: "user", content: prompt.user },
    ],
    reasoning: { effort: reasoningEffort },
    store: false,
    max_output_tokens: 2200,
  };

  const response = await requestJson(`${apiBaseUrl}/responses`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: responsePayload,
  });

  if (response.ok) {
    return extractText(response.json);
  }

  const responsesError = response.text;
  const chatResponse = await requestJson(`${apiBaseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: {
      model: apiModel,
      messages: [
        { role: "system", content: prompt.system },
        { role: "user", content: prompt.user },
      ],
      temperature: 0.4,
      max_tokens: 2200,
    },
  });

  if (!chatResponse.ok) {
    const chatError = chatResponse.text;
    throw new Error(`llm_request_failed responses=${response.status}:${responsesError} chat=${chatResponse.status}:${chatError}`);
  }

  return extractText(chatResponse.json);
}

function requestJson(targetUrl, options) {
  return new Promise((resolve, reject) => {
    const url = new URL(targetUrl);
    const transport = url.protocol === "http:" ? http : https;
    const body = JSON.stringify(options.body || {});
    const request = transport.request(
      {
        method: options.method || "GET",
        hostname: url.hostname,
        port: url.port || (url.protocol === "http:" ? 80 : 443),
        path: `${url.pathname}${url.search}`,
        headers: Object.assign({}, options.headers, {
          "Content-Length": Buffer.byteLength(body),
        }),
      },
      (response) => {
        let text = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          text += chunk;
        });
        response.on("end", () => {
          let json = null;
          try {
            json = text ? JSON.parse(text) : null;
          } catch {
            json = null;
          }
          resolve({
            ok: response.statusCode >= 200 && response.statusCode < 300,
            status: response.statusCode,
            text,
            json,
          });
        });
      },
    );
    request.on("error", reject);
    request.write(body);
    request.end();
  });
}

function extractText(payload) {
  if (typeof payload.output_text === "string") return payload.output_text;
  if (Array.isArray(payload.output)) {
    const parts = [];
    for (const item of payload.output) {
      if (Array.isArray(item.content)) {
        for (const content of item.content) {
          if (typeof content.text === "string") parts.push(content.text);
          if (typeof content.output_text === "string") parts.push(content.output_text);
        }
      }
    }
    if (parts.length) return parts.join("\n");
  }
  const choice =
    payload &&
    payload.choices &&
    payload.choices[0] &&
    payload.choices[0].message &&
    payload.choices[0].message.content;
  if (typeof choice === "string") return choice;
  return JSON.stringify(payload);
}

function parseModelJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

if (require.main === module) {
  const server = createServer();

  server.on("error", (error) => {
    console.error(`研镜本地服务启动失败：${error.message}`);
    process.exitCode = 1;
  });

  server.listen(port, () => {
    console.log(`研镜本地服务已启动：http://localhost:${port}`);
  });
}

module.exports = { createServer };
