const { createServer } = require("../server");

const server = createServer();

async function main() {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const home = await fetch(baseUrl);
  const homeText = await home.text();
  if (home.status !== 200 || !homeText.includes("研镜")) {
    throw new Error(`Unexpected home response: ${home.status}`);
  }

  const appJs = await fetch(`${baseUrl}/app.js`);
  const appText = await appJs.text();
  if (appJs.status !== 200 || !appText.includes("generateStrategy")) {
    throw new Error(`Unexpected app.js response: ${appJs.status}`);
  }

  const health = await fetch(`${baseUrl}/api/health`);
  const healthJson = await health.json();
  if (
    health.status !== 200 ||
    !healthJson.ok ||
    healthJson.model !== "gpt-5.4" ||
    healthJson.reasoningEffort !== "medium" ||
    healthJson.timeoutMs !== 45000
  ) {
    throw new Error(`Unexpected api health response: ${health.status}`);
  }

  console.log(`Server smoke test passed: ${baseUrl}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    server.close();
  });
