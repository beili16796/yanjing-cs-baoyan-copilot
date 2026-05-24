(function () {
  const data = window.YANJING_DATA;
  const storageKey = "yanjing-session-v1";
  const maxTurns = 6;

  const state = loadState() || createInitialState();
  const app = document.getElementById("app");

  function createInitialState() {
    return {
      view: "onboarding",
      config: {
        resumeText: "",
        targetSchool: data.targetPresets[0]?.label || "",
        mentorDirection: data.directionPresets[0],
        mode: "weak_com",
        durationMinutes: 8,
      },
      sampleIndex: 0,
      strategy: null,
      messages: [],
      currentQuestion: "",
      turn: 0,
      report: null,
      engineStatus: "checking",
      engineMessage: "正在检测 LLM 后端",
      engineModel: "",
      engineOnline: false,
      isAnalyzing: false,
      analysisStage: "",
      coverDismissed: false,
      startedAt: null,
      deadline: null,
      timerId: null,
      privacyAccepted: true,
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const hasExistingWork = Boolean(parsed.strategy) || (Array.isArray(parsed.messages) && parsed.messages.length > 0) || Boolean(parsed.report);
      return {
        ...createInitialState(),
        ...parsed,
        coverDismissed: parsed.coverDismissed || hasExistingWork,
        timerId: null,
      };
    } catch {
      return null;
    }
  }

  function saveState() {
    const { timerId, ...safeState } = state;
    localStorage.setItem(storageKey, JSON.stringify(safeState));
  }

  function setState(next) {
    Object.assign(state, next);
    saveState();
    render();
  }

  async function callBackend(route, payload) {
    try {
      const response = await fetch(`/api/${route}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      return await response.json();
    } catch (error) {
      return { ok: false, error: "network_error", message: error.message };
    }
  }

  async function checkEngine() {
    try {
      const response = await fetch("/api/health");
      const health = await response.json();
      state.engineStatus = health.hasKey ? "llm" : "fallback";
      state.engineOnline = Boolean(health.hasKey);
      state.engineModel = health.model || "";
      state.engineMessage = health.hasKey
        ? `${health.model}${health.reasoningEffort ? ` · ${health.reasoningEffort}` : ""} 已连接`
        : "未配置 API Key，使用本地兜底引擎";
    } catch {
      state.engineStatus = "static";
      state.engineOnline = false;
      state.engineMessage = "静态模式，使用本地兜底引擎";
    }
    saveState();
  }

  function setLlmSuccess(message) {
    state.engineStatus = "llm";
    state.engineOnline = true;
    state.engineMessage = message || `${state.engineModel || "LLM"} 已连接`;
  }

  function setLlmConnected(model) {
    state.engineStatus = "llm";
    state.engineOnline = true;
    if (model) state.engineModel = model;
    state.engineMessage = `${state.engineModel || "LLM"} 已连接`;
  }

  function setRouteFallback(message) {
    if (state.engineOnline || state.engineStatus === "llm") {
      state.engineStatus = "llm";
      state.engineMessage = `${state.engineModel || "LLM"} 已连接；本次使用本地兜底`;
      return;
    }
    state.engineStatus = "fallback";
    state.engineMessage = message || "未配置 API Key，使用本地兜底引擎";
  }

  function escapeHtml(value) {
    return String(value || "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function formatMarkdown(text) {
    const escaped = escapeHtml(text);
    const withCode = escaped.replace(/```([\s\S]*?)```/g, (_, code) => {
      return `<pre><code>${code.trim()}</code></pre>`;
    });
    return withCode
      .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\n- /g, "\n<li>")
      .replace(/\n/g, "<br />")
      .replace(/<br \/><li>/g, "<li>")
      .replace(/(<li>.*?)(?=<li>|$)/gs, "$1</li>");
  }

  function normalizeText(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function countMatches(text, keywords) {
    return keywords.reduce((count, keyword) => {
      return count + (text.toLowerCase().includes(keyword.toLowerCase()) ? 1 : 0);
    }, 0);
  }

  function hasAny(text, keywords) {
    return countMatches(text, keywords) > 0;
  }

  function clampScore(score) {
    return Math.max(40, Math.min(96, Math.round(score)));
  }

  function getResumeSignals(resumeText) {
    const resume = normalizeText(resumeText);
    return {
      research: countMatches(resume, ["论文", "paper", "科研", "实验", "ablation", "消融", "baseline", "多模态", "transformer", "对比学习"]),
      foundation: countMatches(resume, ["数据结构", "操作系统", "计算机网络", "数据库", "概率", "线性代数", "机器学习", "深度学习", "算法"]),
      engineering: countMatches(resume, ["项目", "pytorch", "python", "c++", "stl", "github", "系统", "推荐"]),
      contest: countMatches(resume, ["竞赛", "acm", "程序设计", "数学建模", "一等奖", "奖"]),
      riskWords: countMatches(resume, ["熟悉", "了解", "掌握", "负责", "参与"]),
      aiDirection: countMatches(resume, ["机器学习", "深度学习", "多模态", "nlp", "cv", "大模型", "llm", "可信"]),
    };
  }

  function generateStrategy(config) {
    const signals = getResumeSignals(config.resumeText);
    const mode = config.mode;
    const highlights = [];
    const risks = [];
    const openingQuestions = [];

    if (signals.foundation >= 4) {
      highlights.push("课程与基础覆盖较完整，适合在强 COM 场景中展示扎实的 CS 基础。");
    } else {
      risks.push("简历中基础课信号偏少，强 COM 面试可能会集中抽查 408、数学和算法。");
    }

    if (signals.research >= 3) {
      highlights.push("科研或项目描述包含方法、实验、论文阅读等信息，适合做弱 COM 导师面深挖。");
      risks.push("科研经历会被追问 motivation、baseline、ablation、limitation，不能只停留在“做过项目”。");
      openingQuestions.push(data.researchQuestions[0], data.researchQuestions[1]);
    } else {
      risks.push("科研表达素材偏弱，需要把课程项目包装成问题定义、方法选择和实验验证的完整故事。");
      openingQuestions.push("请选一个你最熟悉的项目，说明它解决了什么问题、你负责哪一部分、如何验证有效。");
    }

    if (signals.engineering >= 3) {
      highlights.push("工程经历能够支撑代码能力与实现能力，可与 PyTorch、C++ STL、系统设计追问结合。");
      openingQuestions.push(data.projectQuestions[0]);
    }

    if (signals.contest >= 1) {
      highlights.push("竞赛经历可作为算法能力信号，但需要准备复杂度、边界条件和反例追问。");
    }

    if (signals.riskWords >= 3) {
      risks.push("简历中“熟悉/了解/负责”等词较多，面试官容易要求你用机制、代码细节或实验证据证明。");
    }

    if (hasAny(config.mentorDirection, ["多模态", "机器学习", "大模型", "NLP", "视觉", "AI"])) {
      risks.push("目标方向与 AI 相关，需要准备 Transformer、损失函数、泛化、鲁棒性和实验设计。");
      openingQuestions.push(data.conceptBank.ml[2]);
    }

    if (mode === "strong_com") {
      openingQuestions.push(data.conceptBank.os[1], data.conceptBank.network[0], data.conceptBank.algorithm[0]);
    } else if (mode === "mixed") {
      openingQuestions.push(data.researchQuestions[3], data.conceptBank.math[0], data.conceptBank.os[0]);
    } else {
      openingQuestions.push(data.researchQuestions[2], data.researchQuestions[4]);
    }

    return {
      highlights: unique(highlights).slice(0, 5),
      preparationPoints: unique(risks).slice(0, 6),
      risks: unique(risks).slice(0, 6),
      focusRatio: getFocusRatio(mode, signals),
      openingQuestions: unique(openingQuestions).slice(0, 5),
      summary: buildStrategySummary(config, signals),
      mentorFit: buildMentorFit(config, signals),
      source: "local",
      sourceNote: "本地规则基于简历关键词、目标方向和面试模式生成，用于无 API Key 或网络失败时兜底。",
      signals,
    };
  }

  function unique(items) {
    return [...new Set(items.filter(Boolean))];
  }

  function getFocusRatio(mode, signals) {
    if (mode === "strong_com") {
      return [
        { label: "408 与数学基础", value: 48 },
        { label: "简历项目验证", value: 22 },
        { label: "算法复杂度", value: 18 },
        { label: "英语与表达", value: 12 },
      ];
    }

    if (mode === "mixed") {
      return [
        { label: "科研与项目深挖", value: 34 },
        { label: "408 基础抽查", value: 30 },
        { label: "导师方向匹配", value: 22 },
        { label: "抗压表达", value: 14 },
      ];
    }

    return [
      { label: "科研动机与方法", value: signals.research >= 3 ? 42 : 30 },
      { label: "导师方向匹配", value: 24 },
      { label: "实验与证据链", value: 22 },
      { label: "基础课兜底", value: 12 },
    ];
  }

  function buildStrategySummary(config, signals) {
    const modeLabel = data.modes[config.mode].label;
    if (config.mode === "strong_com") {
      return `本轮建议按 ${modeLabel} 准备：先确保 408、数学和算法定义清楚，再用简历项目证明你能把基础知识落到实现。`;
    }
    if (config.mode === "mixed") {
      return `本轮建议按 ${modeLabel} 准备：面试官会在科研项目和基础课之间切换，重点观察真实性、反应速度和逻辑稳定性。`;
    }
    return `本轮建议按 ${modeLabel} 准备：围绕 ${config.mentorDirection || "目标导师方向"} 建立“问题价值、方法机制、实验证据、局限反思”的科研表达链。`;
  }

  function buildMentorFit(config, signals) {
    if (signals.aiDirection >= 2 && hasAny(config.mentorDirection, ["机器学习", "多模态", "大模型", "NLP", "视觉", "AI"])) {
      return "简历经历与目标 AI 方向有明显交集，导师面应突出研究问题、实验设计和长期兴趣的一致性。";
    }
    if (signals.foundation >= 4 && hasAny(config.mentorDirection, ["算法", "系统", "数据库", "网络安全"])) {
      return "基础课程和项目经历能支撑该方向申请，应准备从课程概念过渡到项目实现细节。";
    }
    return "当前方向匹配需要靠表达补强：建议明确为什么选择该方向，以及已有经历如何迁移到目标课题组。";
  }

  function mergeStrategy(local, remote) {
    if (!remote || typeof remote !== "object") return local;
    return {
      ...local,
      summary: remote.summary || local.summary,
      highlights: arrayOr(local.highlights, remote.highlights),
      preparationPoints: arrayOr(local.preparationPoints, remote.preparationPoints),
      risks: arrayOr(local.risks, remote.preparationPoints || remote.risks),
      focusRatio: normalizeRatio(remote.focusRatio) || local.focusRatio,
      openingQuestions: arrayOr(local.openingQuestions, remote.openingQuestions),
      mentorFit: remote.mentorFit || local.mentorFit,
      source: "llm",
      sourceNote: remote.sourceNote || "由后端 LLM 结合脱敏简历、目标院校、导师方向和面试模式生成。",
      signals: local.signals,
    };
  }

  function arrayOr(fallback, value) {
    return Array.isArray(value) && value.length ? value.filter(Boolean).slice(0, 6) : fallback;
  }

  function normalizeRatio(value) {
    if (!Array.isArray(value)) return null;
    const items = value
      .map((item) => ({ label: String(item.label || "").trim(), value: Number(item.value) }))
      .filter((item) => item.label && Number.isFinite(item.value) && item.value > 0);
    return items.length ? items.slice(0, 5) : null;
  }

  function pickNextQuestion() {
    const mode = state.config.mode;
    const usedQuestions = new Set(state.messages.filter((m) => m.role === "interviewer").map((m) => m.content));
    const lastAnswer = [...state.messages].reverse().find((m) => m.role === "student")?.content || "";

    if (lastAnswer) {
      const followUp = buildFollowUp(lastAnswer, state.currentQuestion, mode);
      if (followUp && !usedQuestions.has(followUp)) return followUp;
    }

    const banks = [];
    if (mode === "weak_com") {
      banks.push(data.researchQuestions, data.projectQuestions, data.conceptBank.ml);
    } else if (mode === "strong_com") {
      banks.push(data.conceptBank.algorithm, data.conceptBank.os, data.conceptBank.network, data.conceptBank.math, data.conceptBank.ml);
    } else {
      banks.push(data.researchQuestions, data.conceptBank.os, data.conceptBank.ml, data.projectQuestions, data.conceptBank.algorithm);
    }

    const strategyQuestions = state.strategy?.openingQuestions || [];
    const candidates = [...strategyQuestions, ...banks.flat()];
    return candidates.find((q) => !usedQuestions.has(q)) || "请你用 1 分钟总结一下：如果我是你的目标导师，我为什么应该录取你？";
  }

  function buildFollowUp(answer, previousQuestion, mode) {
    const normalized = normalizeText(answer);
    const isShort = normalized.length < 45;
    const vague = hasAny(normalized, ["更好", "自动", "提升", "鲁棒", "有效", "不错", "比较", "优化", "学习到"]);
    const noEvidence = !hasAny(normalized, ["实验", "指标", "baseline", "消融", "复杂度", "公式", "证明", "数据", "%", "ablation"]);
    const asksResearch = hasAny(previousQuestion, ["多模态", "baseline", "ablation", "motivation", "实验", "论文", "项目", "融合"]);

    if (isShort) {
      return "你的回答还比较短。请补充一个具体机制或例子，并说明它如何支撑你的结论。";
    }

    if (asksResearch && vague) {
      return "你用了比较概括的表述。请具体说明：这个结论是由模型结构、损失函数、实验指标，还是消融结果支撑的？";
    }

    if (asksResearch && noEvidence) {
      return "如果没有实验或对比证据，这个回答很难说服导师。请给出一个你会设计的 baseline 或 ablation。";
    }

    if (mode === "strong_com" && !hasAny(normalized, ["复杂度", "边界", "反例", "定义", "原因"])) {
      return "基础题回答需要更严谨。请补充定义、关键机制，以及一个容易出错的边界情况。";
    }

    if (mode === "mixed" && state.turn % 2 === 1) {
      return "我们切换一下角度。你刚才的项目回答如果落到代码实现，最可能出现的 bug 或性能瓶颈是什么？";
    }

    return null;
  }

  async function startInterview() {
    state.isAnalyzing = true;
    state.analysisStage = "正在生成开场追问";
    render();
    const firstQuestion = await getNextQuestionFromEngine();
    const now = Date.now();
    state.messages = [{ role: "interviewer", content: firstQuestion, focusTag: inferFocus(firstQuestion) }];
    state.currentQuestion = firstQuestion;
    state.turn = 1;
    state.startedAt = now;
    state.deadline = now + state.config.durationMinutes * 60 * 1000;
    state.isAnalyzing = false;
    state.analysisStage = "";
    setState({ view: "interview" });
    startTimer();
  }

  async function submitAnswer(answer) {
    const trimmed = answer.trim();
    if (!trimmed) return;
    state.messages.push({ role: "student", content: trimmed });

    if (state.turn >= maxTurns) {
      state.report = await generateReportFromEngine();
      setState({ view: "report" });
      return;
    }

    state.isAnalyzing = true;
    state.analysisStage = "面试官正在根据上一轮回答追问";
    render();
    const question = await getNextQuestionFromEngine();
    state.messages.push({ role: "interviewer", content: question, focusTag: inferFocus(question) });
    state.currentQuestion = question;
    state.turn += 1;
    state.isAnalyzing = false;
    state.analysisStage = "";
    setState({ messages: state.messages, currentQuestion: question, turn: state.turn });
  }

  async function getNextQuestionFromEngine() {
    const fallback = pickNextQuestion();
    const result = await callBackend("interview", {
      config: state.config,
      strategy: state.strategy,
      messages: state.messages,
      currentQuestion: state.currentQuestion,
      turn: state.turn,
      fallbackQuestion: fallback,
    });
    if (result.ok && result.data?.question) {
      setLlmConnected(result.model || state.engineModel);
      return result.data.question;
    }
    setRouteFallback(result.message || "本轮使用本地追问规则");
    return fallback;
  }

  function inferFocus(question) {
    if (hasAny(question, ["baseline", "ablation", "实验", "motivation", "论文", "融合", "模态"])) return "科研深挖";
    if (hasAny(question, ["TCP", "HTTP", "DNS", "网络"])) return "计算机网络";
    if (hasAny(question, ["进程", "线程", "虚拟内存", "死锁", "内核"])) return "操作系统";
    if (hasAny(question, ["Dijkstra", "动态规划", "复杂度", "哈希", "图"])) return "算法";
    if (hasAny(question, ["矩阵", "梯度", "概率", "特征值"])) return "数学基础";
    if (hasAny(question, ["Transformer", "损失", "过拟合", "BatchNorm", "LayerNorm"])) return "机器学习";
    return "综合表达";
  }

  function generateReport() {
    const pairs = pairMessages(state.messages);
    const answerText = pairs.map((p) => p.answer).join(" ");
    const vagueCount = countMatches(answerText, ["更好", "自动", "比较", "可能", "应该", "感觉", "不错"]);
    const evidenceCount = countMatches(answerText, ["实验", "baseline", "消融", "指标", "复杂度", "公式", "证明", "数据"]);
    const lengthScore = Math.min(18, Math.round(answerText.length / 80));
    const strategy = state.strategy || generateStrategy(state.config);

    const scores = [
      {
        label: "专业基础",
        score: clampScore(62 + strategy.signals.foundation * 4 + evidenceCount * 2 - vagueCount),
        reason: "根据基础课关键词、回答中的定义与复杂度意识估计。",
        evidence: [`基础课信号 ${strategy.signals.foundation}`, `证据词 ${evidenceCount}`, `空泛词 ${vagueCount}`],
      },
      {
        label: "科研深度",
        score: clampScore(58 + strategy.signals.research * 5 + evidenceCount * 3 - vagueCount * 2),
        reason: "重点看是否能讲清 motivation、method、baseline 与 ablation。",
        evidence: [`科研信号 ${strategy.signals.research}`, `实验/指标表达 ${evidenceCount}`, `泛化表述 ${vagueCount}`],
      },
      {
        label: "逻辑表达",
        score: clampScore(60 + lengthScore + evidenceCount * 2 - vagueCount * 2),
        reason: "结构化表达越强，分数越高；空泛词会明显扣分。",
        evidence: [`回答充分度 ${lengthScore}`, `证据链 ${evidenceCount}`, `空泛表述 ${vagueCount}`],
      },
      {
        label: "方向匹配",
        score: clampScore(64 + strategy.signals.aiDirection * 5 + (state.config.mentorDirection ? 6 : 0)),
        reason: "根据目标方向与简历信号的重合程度估计。",
        evidence: [`AI/方向关键词 ${strategy.signals.aiDirection}`, `目标方向：${state.config.mentorDirection || "未填写"}`],
      },
      {
        label: "抗压应变",
        score: clampScore(62 + pairs.length * 3 - Math.max(0, vagueCount - evidenceCount) * 2),
        reason: "连续追问中能补充机制、证据和边界条件则更稳。",
        evidence: [`完成轮次 ${pairs.length}`, `证据词 ${evidenceCount}`, `空泛词 ${vagueCount}`],
      },
    ];

    const questionReviews = pairs.map((pair, index) => reviewPair(pair, index));
    const weak = [...scores].sort((a, b) => a.score - b.score)[0];

    return {
      summary: `本轮完成 ${pairs.length} 轮问答。最低维度是“${weak.label}”，建议下一轮围绕该维度做专项训练。整体上，回答需要继续从“做过什么”升级为“为什么这样做、怎么证明有效、局限在哪里”。`,
      scores,
      questionReviews,
      nextPlan: buildNextPlan(scores, questionReviews),
      source: "local",
      sourceNote: "评分由本地规则根据简历信号、回答长度、证据词、空泛词和追问轮次估算。",
      generatedAt: new Date().toLocaleString("zh-CN"),
    };
  }

  async function generateReportFromEngine() {
    const local = generateReport();
    state.isAnalyzing = true;
    state.analysisStage = "复盘教练正在生成报告";
    render();
    const result = await callBackend("report", {
      config: state.config,
      strategy: state.strategy,
      messages: state.messages,
      localReport: local,
    });
    state.isAnalyzing = false;
    state.analysisStage = "";
    if (result.ok && result.data?.scores && result.data?.questionReviews) {
      state.engineModel = result.model || state.engineModel;
      setLlmSuccess(`${result.model || "LLM"} 复盘已生成`);
      return mergeReport(local, result.data);
    }
    setRouteFallback(result.message || "本次使用本地复盘规则");
    return local;
  }

  function mergeReport(local, remote) {
    return {
      ...local,
      summary: remote.summary || local.summary,
      scores: normalizeScores(remote.scores) || local.scores,
      questionReviews: Array.isArray(remote.questionReviews) && remote.questionReviews.length ? remote.questionReviews : local.questionReviews,
      nextPlan: arrayOr(local.nextPlan, remote.nextPlan),
      source: "llm",
      sourceNote: remote.sourceNote || "由后端 LLM 基于完整问答记录生成，前端保留本地规则兜底。",
      generatedAt: new Date().toLocaleString("zh-CN"),
    };
  }

  function normalizeScores(scores) {
    if (!Array.isArray(scores)) return null;
    const normalized = scores
      .map((score) => ({
        label: String(score.label || "").trim(),
        score: clampScore(Number(score.score)),
        reason: String(score.reason || "").trim(),
        evidence: Array.isArray(score.evidence) ? score.evidence.filter(Boolean).slice(0, 3) : [],
      }))
      .filter((score) => score.label && Number.isFinite(score.score));
    return normalized.length ? normalized.slice(0, 5) : null;
  }

  function pairMessages(messages) {
    const pairs = [];
    for (let i = 0; i < messages.length; i += 1) {
      if (messages[i].role !== "interviewer") continue;
      const next = messages[i + 1];
      pairs.push({
        question: messages[i].content,
        answer: next?.role === "student" ? next.content : "未作答",
      });
    }
    return pairs;
  }

  function reviewPair(pair, index) {
    const answer = normalizeText(pair.answer);
    const asksResearch = hasAny(pair.question, ["多模态", "baseline", "ablation", "motivation", "实验", "融合", "论文", "项目"]);
    const asksBasic = hasAny(pair.question, ["TCP", "Dijkstra", "进程", "线程", "矩阵", "复杂度", "Transformer", "虚拟内存"]);
    const isVague = hasAny(answer, ["更好", "自动", "比较", "可能", "感觉", "不错"]) || answer.length < 60;
    const hasEvidence = hasAny(answer, ["实验", "baseline", "消融", "指标", "复杂度", "公式", "证明", "数据"]);

    let issue = "回答基本覆盖问题，但还可以加入更清晰的结构和边界条件。";
    let refinedAnswer = "建议按“定义/问题 -> 机制 -> 证据 -> 局限”的顺序重写，让面试官能看到你的推理链。";
    let nextAction = "把这一题整理成 90 秒口述版本，并准备 1 个追问分支。";

    if (asksResearch && (isVague || !hasEvidence)) {
      issue = data.reportAdvice.vague;
      refinedAnswer = "高分回答应先说明研究问题和直接 concat 的缺陷，再解释你的融合模块如何建模跨模态关系，最后用 baseline、ablation、缺失模态实验或失败案例证明结论。";
      nextAction = "补一张项目证据表：baseline、指标、消融项、失败样例、局限性各写 1 行。";
    } else if (asksBasic && !hasAny(answer, ["定义", "原因", "复杂度", "边界", "反例", "过程"])) {
      issue = data.reportAdvice.basic;
      refinedAnswer = "高分回答应先给出概念定义，再解释关键机制，最后补充复杂度、边界情况或反例，避免只背结论。";
      nextAction = "用“定义-机制-边界-例子”模板重写这一题。";
    } else if (hasEvidence) {
      issue = "回答中有证据意识，这是加分点；下一步要把证据和结论之间的因果关系讲得更紧。";
      refinedAnswer = "保留实验或复杂度证据，同时明确它证明了哪一个假设，避免数据和观点脱节。";
      nextAction = "为这题准备一个导师追问：如果证据不充分，你会补什么实验或分析？";
    }

    return {
      index: index + 1,
      question: pair.question,
      studentAnswer: pair.answer,
      issue,
      refinedAnswer,
      nextAction,
    };
  }

  function buildNextPlan(scores, reviews) {
    const sorted = [...scores].sort((a, b) => a.score - b.score);
    const plan = [
      `优先补齐最低维度“${sorted[0].label}”：用 30 分钟整理 3 道高频追问的标准回答。`,
      "把简历中每个项目都整理为“背景、方法、贡献、证据、局限”五列，避免只讲过程。",
      "下一轮训练故意选择更高压模式，并要求自己每题至少给出一个机制或证据。",
    ];

    const firstResearchGap = reviews.find((r) => r.issue.includes("空泛") || r.issue.includes("baseline"));
    if (firstResearchGap) {
      plan.push("针对科研项目补充 baseline 与 ablation 设计，这是弱 COM 导师面最容易继续深挖的部分。");
    }

    return plan;
  }

  function startTimer() {
    if (state.timerId) clearInterval(state.timerId);
    state.timerId = setInterval(() => {
      if (state.view !== "interview") {
        clearInterval(state.timerId);
        state.timerId = null;
        return;
      }
      if (state.deadline && Date.now() >= state.deadline) {
        clearInterval(state.timerId);
        state.timerId = null;
        generateReportFromEngine().then((report) => {
          state.report = report;
          setState({ view: "report" });
        });
      } else {
        renderTimer();
      }
    }, 1000);
  }

  function getRemainingTime() {
    if (!state.deadline) return state.config.durationMinutes * 60;
    return Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000));
  }

  function formatTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  }

  function renderTimer() {
    const timer = document.querySelector("[data-timer]");
    if (timer) timer.textContent = formatTime(getRemainingTime());
  }

  function render() {
    if (state.timerId && state.view !== "interview") {
      clearInterval(state.timerId);
      state.timerId = null;
    }

    if (!state.coverDismissed) {
      app.innerHTML = renderCover();
    } else if (state.view === "strategy") {
      app.innerHTML = renderStrategy();
    } else if (state.view === "interview") {
      app.innerHTML = renderInterview();
      requestAnimationFrame(() => {
        const feed = document.querySelector(".chat-feed");
        if (feed) feed.scrollTop = feed.scrollHeight;
      });
      startTimer();
    } else if (state.view === "report") {
      if (!state.report) state.report = generateReport();
      app.innerHTML = renderReport();
    } else {
      app.innerHTML = renderOnboarding();
    }

    bindEvents();
    observeScoreCards();
  }

  function observeScoreCards() {
    const scoreGrid = document.querySelector(".score-grid");
    if (!scoreGrid) return;
    if (!("IntersectionObserver" in window)) {
      scoreGrid.classList.add("in-view");
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("in-view");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.32 },
    );
    observer.observe(scoreGrid);
  }

  function renderCover() {
    return `
      <main class="cover-screen" aria-label="研镜产品封面">
        <section class="cover-hero">
          <div class="cover-copy">
            <p class="eyebrow">AI Interview Studio</p>
            <h1>研镜</h1>
            <p>把脱敏简历、目标导师方向和连续追问合成一轮更像真实复试的训练。</p>
            <div class="cover-actions">
              <button class="primary-action" data-action="enter-app">开始训练</button>
              <button class="secondary-action" data-action="load-sample-and-enter">载入样例</button>
            </div>
          </div>
          <div class="cover-board" aria-hidden="true">
            <div class="cover-lens"><span></span></div>
            <div class="cover-thread">
              <i></i><i></i><i></i><i></i>
            </div>
            <div class="cover-panel floating">
              <strong>LLM 追问</strong>
              <span>baseline · ablation · limitation</span>
            </div>
            <div class="cover-panel floating second">
              <strong>五维复盘</strong>
              <span>基础 / 科研 / 表达 / 匹配 / 应变</span>
            </div>
          </div>
        </section>
      </main>
    `;
  }

  function renderHeader(active) {
    const steps = [
      ["onboarding", "配置"],
      ["strategy", "策略"],
      ["interview", "面试"],
      ["report", "复盘"],
    ];
    return `
      <header class="topbar">
        <div class="brand">
          <span class="brand-mark">研</span>
          <div>
            <h1>研镜</h1>
            <p>CS 保研复试 AI 模拟面试官</p>
          </div>
        </div>
        <nav class="stepper" aria-label="流程">
          ${steps
            .map(
              ([key, label], index) => `
                <button class="step ${active === key ? "active" : ""} ${hasStepData(key) ? "visited" : ""}" data-nav="${key}" ${canNavigate(key) ? "" : "disabled"}>
                  <span>${index + 1}</span>${label}
                </button>
              `,
            )
            .join("")}
        </nav>
        <div class="engine-pill ${state.engineStatus}">
          <span></span>${escapeHtml(state.engineMessage || "本地兜底引擎")}
        </div>
      </header>
    `;
  }

  function canNavigate(view) {
    if (view === "onboarding") return true;
    return hasStepData(view);
  }

  function hasStepData(view) {
    if (view === "onboarding") return true;
    if (view === "strategy") return Boolean(state.strategy);
    if (view === "interview") return state.messages.length > 0;
    if (view === "report") return Boolean(state.report);
    return false;
  }

  function renderOnboarding() {
    const config = state.config;
    return `
      ${renderHeader("onboarding")}
      <main class="layout two-col page-flow">
        <section class="panel input-panel reveal" style="--delay: 0ms">
          <div class="panel-heading">
            <div>
              <p class="eyebrow">Step 1</p>
              <h2>脱敏简历输入</h2>
            </div>
            <button class="icon-button" title="切换虚构样例简历" data-action="load-sample">换样例</button>
          </div>
          ${renderSampleStrip()}
          <textarea id="resumeText" class="resume-box" placeholder="请粘贴脱敏后的简历文本。不要输入真实姓名、手机号、邮箱、身份证号或未公开论文细节。">${escapeHtml(config.resumeText)}</textarea>
          <div class="privacy-note">
            <strong>隐私提示</strong>
            <span>系统会在本地检查常见联系方式格式。若出现提醒，请先替换为“同学 A / 某高校 / 某论文方向”。</span>
          </div>
          <div class="lint-row" id="privacyLint"></div>
        </section>

        <aside class="panel config-panel reveal" style="--delay: 90ms">
          <p class="eyebrow">Step 2</p>
          <h2>目标面试配置</h2>

          <label class="field">
            <span>面试模式</span>
            <div class="segmented" role="group" aria-label="面试模式">
              ${Object.entries(data.modes)
                .map(
                  ([key, mode]) => `
                    <button class="${config.mode === key ? "selected" : ""}" data-mode="${key}" title="${escapeHtml(mode.description)}">
                      ${mode.shortLabel}
                    </button>
                  `,
                )
                .join("")}
            </div>
          </label>

          <label class="field">
            <span>目标院校 / 学院</span>
            <select id="targetSchool">
              ${data.targetPresets
                .map((item) => `<option value="${escapeHtml(item.label)}" ${config.targetSchool === item.label ? "selected" : ""}>${escapeHtml(item.label)}</option>`)
                .join("")}
            </select>
          </label>

          <label class="field">
            <span>导师方向</span>
            <select id="mentorDirection">
              ${getDirectionOptions(config.targetSchool)
                .map((item) => `<option value="${escapeHtml(item)}" ${config.mentorDirection === item ? "selected" : ""}>${escapeHtml(item)}</option>`)
                .join("")}
            </select>
          </label>

          <label class="field">
            <span>面试时长</span>
            <input id="durationMinutes" type="range" min="5" max="12" value="${config.durationMinutes}" />
            <output>${config.durationMinutes} 分钟</output>
          </label>

          <button class="primary-action" data-action="generate-strategy">生成面试策略</button>
          <button class="secondary-action" data-action="reset-session">重置本轮数据</button>
        </aside>
      </main>
    `;
  }

  function renderSampleStrip() {
    const active = state.sampleIndex || 0;
    return `
      <div class="sample-strip" aria-label="样例简历">
        ${data.sampleResumes
          .map(
            (sample, index) => `
              <button class="${active === index ? "active" : ""}" data-sample-index="${index}" title="${escapeHtml(sample.summary)}">
                <strong>${escapeHtml(sample.label)}</strong>
                <span>${escapeHtml(sample.summary)}</span>
              </button>
            `,
          )
          .join("")}
      </div>
    `;
  }

  function getDirectionOptions(targetSchool) {
    const preset = data.targetPresets.find((item) => item.label === targetSchool);
    return unique([...(preset?.directions || []), ...data.directionPresets]);
  }

  function renderStrategy() {
    const strategy = state.strategy;
    return `
      ${renderHeader("strategy")}
      <main class="layout strategy-layout page-flow">
        ${state.isAnalyzing ? renderStageBanner() : ""}
        <section class="panel hero-panel reveal" style="--delay: 0ms">
          <p class="eyebrow">Strategy Brief</p>
          <h2>${escapeHtml(data.modes[state.config.mode].label)} · ${escapeHtml(state.config.mentorDirection || "未填写方向")}</h2>
          <p>${escapeHtml(strategy.summary)}</p>
          <div class="source-note">
            <strong>${strategy.source === "llm" ? "LLM 针对性分析" : "本地兜底分析"}</strong>
            <span>${escapeHtml(strategy.sourceNote || "")}</span>
          </div>
          <div class="action-row">
            <button class="primary-action" data-action="start-interview">进入模拟面试</button>
            <button class="secondary-action" data-action="back-onboarding">修改配置</button>
          </div>
        </section>

        <section class="panel mentor-panel reveal" style="--delay: 90ms">
          <p class="eyebrow">Mentor Fit</p>
          <h3>目标方向匹配判断</h3>
          <p>${escapeHtml(strategy.mentorFit || "建议结合目标导师方向补充一段更明确的申请动机。")}</p>
        </section>

        <section class="grid three reveal-group">
          <article class="panel reveal" style="--delay: 140ms">
            <p class="eyebrow">Highlights</p>
            <h3>简历亮点</h3>
            ${renderList(strategy.highlights)}
          </article>
          <article class="panel risk reveal" style="--delay: 220ms">
            <p class="eyebrow">Focus</p>
            <h3>重点准备建议</h3>
            ${renderList(strategy.preparationPoints || strategy.risks)}
          </article>
          <article class="panel reveal" style="--delay: 300ms">
            <p class="eyebrow">Questions</p>
            <h3>预计开场问题</h3>
            ${renderList(strategy.openingQuestions)}
          </article>
        </section>

        <section class="panel reveal" style="--delay: 380ms">
          <div class="panel-heading">
            <div>
              <p class="eyebrow">Focus Ratio</p>
              <h3>备考精力分配</h3>
            </div>
          </div>
          <div class="ratio-list">
            ${strategy.focusRatio
              .map(
                (item) => `
                  <div class="ratio-item">
                    <div><span>${escapeHtml(item.label)}</span><strong>${item.value}%</strong></div>
                    <div class="bar"><i style="width:${item.value}%"></i></div>
                  </div>
                `,
              )
              .join("")}
          </div>
        </section>
      </main>
    `;
  }

  function renderList(items) {
    if (!items || !items.length) return `<p class="muted">暂无内容。</p>`;
    return `<ul class="clean-list">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
  }

  function renderInterview() {
    return `
      ${renderHeader("interview")}
      <main class="interview-shell">
        <section class="interview-meta">
          <div>
            <p class="eyebrow">Live Interview</p>
            <h2>${escapeHtml(data.modes[state.config.mode].label)}</h2>
          </div>
          <div class="meta-badges">
            <span>第 ${state.turn}/${maxTurns} 轮</span>
            <span data-timer>${formatTime(getRemainingTime())}</span>
            <span>${escapeHtml(state.config.mentorDirection || "综合方向")}</span>
          </div>
        </section>

        <section class="chat-feed" aria-live="polite">
          ${state.messages.map(renderMessage).join("")}
          ${state.isAnalyzing ? renderThinkingMessage() : ""}
        </section>

        <form class="answer-box" data-form="answer">
          <textarea id="answerInput" placeholder="输入你的回答。建议包含定义、机制、证据或边界条件。"></textarea>
          <div class="answer-actions">
            <button type="button" class="secondary-action" data-action="finish-interview">结束并生成复盘</button>
            <button type="submit" class="primary-action">提交回答</button>
          </div>
        </form>
      </main>
    `;
  }

  function renderMessage(message) {
    const isInterviewer = message.role === "interviewer";
    return `
      <article class="message ${isInterviewer ? "interviewer" : "student"}">
        <div class="avatar">${isInterviewer ? "面" : "我"}</div>
        <div class="bubble">
          <div class="message-head">
            <strong>${isInterviewer ? "AI 面试官" : "学生回答"}</strong>
            ${message.focusTag ? `<span>${escapeHtml(message.focusTag)}</span>` : ""}
          </div>
          <div class="markdown">${formatMarkdown(message.content)}</div>
        </div>
      </article>
    `;
  }

  function renderThinkingMessage() {
    return `
      <article class="message interviewer thinking">
        <div class="avatar">析</div>
        <div class="bubble">
          <div class="message-head">
            <strong>${escapeHtml(state.analysisStage || "正在分析")}</strong>
            <span>${state.engineStatus === "llm" ? "LLM" : "Fallback"}</span>
          </div>
          <div class="typing-dots"><i></i><i></i><i></i></div>
        </div>
      </article>
    `;
  }

  function renderStageBanner() {
    return `
      <section class="stage-banner">
        <div class="typing-dots"><i></i><i></i><i></i></div>
        <div>
          <strong>${escapeHtml(state.analysisStage || "正在分析")}</strong>
          <p>${state.engineStatus === "llm" ? "LLM 正在结合上下文生成更针对性的结果。" : "正在尝试调用 LLM；若不可用将自动使用本地兜底规则。"}</p>
        </div>
      </section>
    `;
  }

  function renderReport() {
    const report = state.report || generateReport();
    return `
      ${renderHeader("report")}
      <main class="layout report-layout page-flow">
        ${state.isAnalyzing ? renderStageBanner() : ""}
        <section class="panel report-summary reveal" style="--delay: 0ms">
          <p class="eyebrow">Review Report</p>
          <h2>面试复盘报告</h2>
          <p>${escapeHtml(report.summary)}</p>
          <div class="source-note">
            <strong>${report.source === "llm" ? "LLM 复盘" : "本地评分规则"}</strong>
            <span>${escapeHtml(report.sourceNote || "")}</span>
          </div>
          <div class="action-row">
            <button class="primary-action" data-action="restart-interview">再练一轮</button>
            <button class="secondary-action" data-action="export-report">导出 Markdown</button>
          </div>
          <small>生成时间：${escapeHtml(report.generatedAt)}</small>
        </section>

        <section class="panel reveal" style="--delay: 100ms">
          <p class="eyebrow">Scores</p>
          <h3>五维评分</h3>
          ${renderRadar(report.scores)}
          <div class="score-grid">
            ${report.scores
              .map(
                (score, index) => `
                  <div class="score-card" style="--card-index:${index}">
                    <div class="score-ring" style="--score:${score.score}">
                      <span>${score.score}</span>
                    </div>
                    <div>
                      <strong>${escapeHtml(score.label)}</strong>
                      <p>${escapeHtml(score.reason)}</p>
                      ${renderEvidence(score.evidence)}
                    </div>
                  </div>
                `,
              )
              .join("")}
          </div>
        </section>

        <section class="panel reveal" style="--delay: 190ms">
          <p class="eyebrow">Question Review</p>
          <h3>逐题复盘</h3>
          <div class="review-list">
            ${report.questionReviews
              .map(
                (item) => `
                  <article class="review-item">
                    <span class="review-index">${item.index}</span>
                    <div>
                      <h4>${escapeHtml(item.question)}</h4>
                      <p><strong>你的回答：</strong>${escapeHtml(item.studentAnswer)}</p>
                      <p><strong>导师视角问题：</strong>${escapeHtml(item.issue)}</p>
                      <p><strong>高分回答方向：</strong>${escapeHtml(item.refinedAnswer)}</p>
                      <p><strong>下一步：</strong>${escapeHtml(item.nextAction)}</p>
                    </div>
                  </article>
                `,
              )
              .join("")}
          </div>
        </section>

        <section class="panel reveal" style="--delay: 280ms">
          <p class="eyebrow">Next Round</p>
          <h3>下一轮训练计划</h3>
          ${renderList(report.nextPlan)}
        </section>
      </main>
    `;
  }

  function renderEvidence(evidence) {
    if (!Array.isArray(evidence) || !evidence.length) return "";
    return `<ul class="evidence-list">${evidence.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
  }

  function renderRadar(scores) {
    const size = 340;
    const center = size / 2;
    const radius = 106;
    const axis = scores.slice(0, 5);
    const points = axis.map((score, index) => {
      const angle = -Math.PI / 2 + (index * Math.PI * 2) / axis.length;
      const labelRadius = radius + 44;
      const value = Math.max(0, Math.min(100, Number(score.score))) / 100;
      const labelX = center + Math.cos(angle) * labelRadius;
      const labelY = center + Math.sin(angle) * labelRadius + (index === 0 ? 8 : index >= 3 ? -8 : 0);
      return {
        label: score.label,
        score: score.score,
        x: center + Math.cos(angle) * radius * value,
        y: center + Math.sin(angle) * radius * value,
        ax: center + Math.cos(angle) * radius,
        ay: center + Math.sin(angle) * radius,
        lx: Math.max(12, Math.min(size - 12, labelX)),
        ly: Math.max(18, Math.min(size - 18, labelY)),
        anchor: labelX < center - 18 ? "start" : labelX > center + 18 ? "end" : "middle",
      };
    });
    const polygon = points.map((p) => `${p.x},${p.y}`).join(" ");
    const rings = [0.25, 0.5, 0.75, 1]
      .map((ratio) => {
        const ringPoints = axis
          .map((_, index) => {
            const angle = -Math.PI / 2 + (index * Math.PI * 2) / axis.length;
            return `${center + Math.cos(angle) * radius * ratio},${center + Math.sin(angle) * radius * ratio}`;
          })
          .join(" ");
        return `<polygon points="${ringPoints}" class="radar-ring"></polygon>`;
      })
      .join("");

    return `
      <div class="radar-wrap">
        <svg viewBox="0 0 ${size} ${size}" role="img" aria-label="五维评分雷达图">
          ${rings}
          ${points.map((p) => `<line x1="${center}" y1="${center}" x2="${p.ax}" y2="${p.ay}" class="radar-axis"></line>`).join("")}
          <polygon points="${polygon}" class="radar-area"></polygon>
          ${points.map((p) => `<circle cx="${center}" cy="${center}" r="4" class="radar-dot" style="--tx:${p.x - center}px; --ty:${p.y - center}px"></circle>`).join("")}
          ${points
            .map(
              (p) => `
                <text x="${p.lx}" y="${p.ly}" text-anchor="${p.anchor}" dominant-baseline="middle" class="radar-label">
                  ${escapeHtml(p.label)}
                </text>
              `,
            )
            .join("")}
        </svg>
        <div class="radar-copy">
          <strong>评分依据</strong>
          <p>本地兜底评分会结合简历信号、回答长度、证据词、空泛词和追问轮次；LLM 模式下会优先采用模型给出的导师视角评分，并保留每项依据。</p>
        </div>
      </div>
    `;
  }

  function exportReportMarkdown() {
    const report = state.report || generateReport();
    const lines = [
      "# 研镜模拟面试复盘报告",
      "",
      `生成时间：${report.generatedAt}`,
      "",
      "## 总体结论",
      "",
      report.summary,
      "",
      "## 五维评分",
      "",
      ...report.scores.map((score) => `- ${score.label}: ${score.score}/100。${score.reason}`),
      "",
      "## 逐题复盘",
      "",
      ...report.questionReviews.flatMap((item) => [
        `### ${item.index}. ${item.question}`,
        "",
        `你的回答：${item.studentAnswer}`,
        "",
        `导师视角问题：${item.issue}`,
        "",
        `高分回答方向：${item.refinedAnswer}`,
        "",
        `下一步：${item.nextAction}`,
        "",
      ]),
      "## 下一轮训练计划",
      "",
      ...report.nextPlan.map((item) => `- ${item}`),
    ];

    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "yanjing-interview-report.md";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function updateConfigFromForm() {
    const resumeText = document.getElementById("resumeText")?.value || state.config.resumeText;
    const targetSchool = document.getElementById("targetSchool")?.value || "";
    const mentorDirection = document.getElementById("mentorDirection")?.value || "";
    const durationMinutes = Number(document.getElementById("durationMinutes")?.value || state.config.durationMinutes);
    state.config = {
      ...state.config,
      resumeText,
      targetSchool,
      mentorDirection,
      durationMinutes,
    };
  }

  function loadSample(index) {
    const safeIndex = Number.isFinite(index) ? index : 0;
    const sample = data.sampleResumes[((safeIndex % data.sampleResumes.length) + data.sampleResumes.length) % data.sampleResumes.length];
    state.sampleIndex = data.sampleResumes.indexOf(sample);
    state.config = {
      ...state.config,
      resumeText: sample.text,
      targetSchool: sample.targetSchool,
      mentorDirection: sample.mentorDirection,
      mode: sample.mode,
    };
    state.strategy = null;
    state.messages = [];
    state.report = null;
    saveState();
    render();
  }

  function lintPrivacy() {
    const text = document.getElementById("resumeText")?.value || "";
    const lint = document.getElementById("privacyLint");
    if (!lint) return;
    const warnings = [];
    if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text)) warnings.push("检测到邮箱");
    if (/1[3-9]\d{9}/.test(text)) warnings.push("检测到手机号");
    if (/\d{17}[\dXx]/.test(text)) warnings.push("检测到疑似身份证号");
    lint.innerHTML = warnings.length
      ? `<span class="warn">脱敏建议：${warnings.join("、")}。提交和 Demo 前请删除或替换。</span>`
      : `<span class="ok">脱敏检查通过：未发现手机号、邮箱、身份证号等常见联系方式格式。</span>`;
  }

  function bindEvents() {
    document.querySelectorAll("[data-nav]").forEach((button) => {
      button.addEventListener("click", () => {
        const view = button.getAttribute("data-nav");
        if (canNavigate(view)) setState({ view });
      });
    });

    document.querySelectorAll("[data-mode]").forEach((button) => {
      button.addEventListener("click", () => {
        state.config.mode = button.getAttribute("data-mode");
        saveState();
        render();
      });
    });

    document.querySelectorAll("[data-sample-index]").forEach((button) => {
      button.addEventListener("click", () => {
        loadSample(Number(button.getAttribute("data-sample-index")));
      });
    });

    const targetSchool = document.getElementById("targetSchool");
    if (targetSchool) {
      targetSchool.addEventListener("change", () => {
        const preset = data.targetPresets.find((item) => item.label === targetSchool.value);
        state.config.targetSchool = targetSchool.value;
        if (preset?.directions?.length) state.config.mentorDirection = preset.directions[0];
        if (preset?.modeHint) state.config.mode = preset.modeHint;
        saveState();
        render();
      });
    }

    const duration = document.getElementById("durationMinutes");
    if (duration) {
      duration.addEventListener("input", () => {
        const output = duration.parentElement.querySelector("output");
        if (output) output.textContent = `${duration.value} 分钟`;
      });
    }

    const resume = document.getElementById("resumeText");
    if (resume) {
      resume.addEventListener("input", lintPrivacy);
      lintPrivacy();
    }

    document.querySelectorAll("[data-action]").forEach((button) => {
      button.addEventListener("click", () => handleAction(button.getAttribute("data-action")));
    });

    const answerForm = document.querySelector("[data-form='answer']");
    if (answerForm) {
      answerForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const input = document.getElementById("answerInput");
        submitAnswer(input.value);
      });
    }
  }

  function handleAction(action) {
    if (action === "load-sample") {
      loadSample(((state.sampleIndex || 0) + 1) % data.sampleResumes.length);
      return;
    }

    if (action === "enter-app") {
      setState({ coverDismissed: true });
      return;
    }

    if (action === "load-sample-and-enter") {
      state.coverDismissed = true;
      loadSample(state.sampleIndex || 0);
      return;
    }

    if (action === "reset-session") {
      localStorage.removeItem(storageKey);
      Object.assign(state, createInitialState());
      state.coverDismissed = true;
      render();
      return;
    }

    if (action === "generate-strategy") {
      updateConfigFromForm();
      if (!state.config.resumeText.trim()) {
        alert("请先粘贴脱敏简历，或点击“样例”载入虚构简历。");
        return;
      }
      generateStrategyFlow();
      return;
    }

    if (action === "back-onboarding") {
      setState({ view: "onboarding" });
      return;
    }

    if (action === "start-interview") {
      startInterview();
      return;
    }

    if (action === "finish-interview") {
      generateReportFromEngine().then((report) => {
        state.report = report;
        setState({ view: "report" });
      });
      return;
    }

    if (action === "restart-interview") {
      state.messages = [];
      state.report = null;
      state.turn = 0;
      state.currentQuestion = "";
      startInterview();
      return;
    }

    if (action === "export-report") {
      exportReportMarkdown();
    }
  }

  async function generateStrategyFlow() {
    const local = generateStrategy(state.config);
    state.strategy = local;
    state.messages = [];
    state.report = null;
    state.turn = 0;
    state.isAnalyzing = true;
    state.analysisStage = "策略教练正在分析简历与目标方向";
    setState({ view: "strategy" });
    const result = await callBackend("strategy", { config: state.config, localStrategy: local });
    state.isAnalyzing = false;
    state.analysisStage = "";
    if (result.ok && result.data) {
      state.strategy = mergeStrategy(local, result.data);
      state.engineModel = result.model || state.engineModel;
      setLlmSuccess(`${result.model || "LLM"} 策略已生成`);
    } else {
      state.strategy = local;
      setRouteFallback(result.message || "本次使用本地策略规则");
    }
    setState({ view: "strategy" });
  }

  window.YANJING_TEST_API = {
    createInitialState,
    generateStrategy,
    generateReport: () => generateReport(),
    getState: () => state,
    submitAnswer,
    pickNextQuestion,
  };

  checkEngine().finally(render);
})();
