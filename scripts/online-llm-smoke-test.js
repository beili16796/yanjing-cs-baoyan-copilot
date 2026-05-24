const baseUrl = process.env.YANJING_PUBLIC_URL || "http://152.136.100.178";

const sampleResume = `同学 A｜计算机科学与技术｜某双一流高校

目标方向：机器学习、多模态学习、可信 AI

成绩与课程：
- GPA 排名前 5%，核心课程包括数据结构、操作系统、机器学习、深度学习、概率论和线性代数

科研经历：
- 多模态情感识别项目：负责文本、音频、视觉特征融合，尝试 early fusion、late fusion 和 attention fusion，使用消融实验分析不同模态贡献
- 熟悉 Transformer、对比学习、跨模态注意力机制

工程与竞赛：
- 推荐系统课程项目：实现召回、排序与重排流程
- 程序设计竞赛校赛一等奖，熟悉图算法、动态规划、并查集和最短路`;

async function post(path, body) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`${path} returned non-json: ${text.slice(0, 300)}`);
  }
  if (!response.ok) {
    throw new Error(`${path} failed: ${response.status} ${text.slice(0, 500)}`);
  }
  return json;
}

async function main() {
  const healthResponse = await fetch(`${baseUrl}/api/health`);
  const health = await healthResponse.json();
  console.log("health", health);
  if (!health.hasKey) throw new Error("Server has no API key configured");

  const config = {
    resumeText: sampleResume,
    targetSchool: "清华大学计算机系 / 交叉信息院",
    mentorDirection: "机器学习 / 多模态学习",
    mode: "weak_com",
    durationMinutes: 8,
  };

  const strategy = await post("/api/strategy", {
    config,
    localStrategy: {
      summary: "本地兜底策略",
      highlights: [],
      preparationPoints: [],
      focusRatio: [],
      openingQuestions: [],
    },
  });
  console.log("strategy ok", strategy.ok, strategy.model, strategy.data && strategy.data.summary);
  if (!strategy.ok || !strategy.data || !Array.isArray(strategy.data.openingQuestions)) {
    throw new Error(`Bad strategy response: ${JSON.stringify(strategy).slice(0, 800)}`);
  }

  const firstQuestion = strategy.data.openingQuestions[0];
  const messages = [
    { role: "interviewer", content: firstQuestion, focusTag: "科研深挖" },
    { role: "student", content: "模型可以自动学习不同模态的互补信息，所以效果更好。" },
  ];

  const interview = await post("/api/interview", {
    config,
    strategy: strategy.data,
    messages,
    currentQuestion: firstQuestion,
    turn: 1,
    fallbackQuestion: "请具体说明这个效果提升由什么机制或实验支撑？",
  });
  console.log("interview ok", interview.ok, interview.data && interview.data.question);
  if (!interview.ok || !interview.data || !interview.data.question) {
    throw new Error(`Bad interview response: ${JSON.stringify(interview).slice(0, 800)}`);
  }

  const report = await post("/api/report", {
    config,
    strategy: strategy.data,
    messages: messages.concat([{ role: "interviewer", content: interview.data.question, focusTag: interview.data.focusTag || "追问" }]),
    localReport: {
      summary: "本地兜底报告",
      scores: [],
      questionReviews: [],
      nextPlan: [],
    },
  });
  console.log("report ok", report.ok, report.data && report.data.summary);
  if (!report.ok || !report.data || !Array.isArray(report.data.scores)) {
    throw new Error(`Bad report response: ${JSON.stringify(report).slice(0, 800)}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
