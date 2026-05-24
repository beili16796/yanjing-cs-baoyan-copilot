const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const appDir = path.join(root, "app");
const requiredFiles = ["index.html", "styles.css", "data.js", "app.js"];

for (const file of requiredFiles) {
  const filePath = path.join(appDir, file);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing required file: ${file}`);
  }
}

const context = {
  window: {},
  document: {
    getElementById() {
      return createElementMock();
    },
    querySelectorAll() {
      return [];
    },
    querySelector() {
      return null;
    },
    createElement() {
      return {
        click() {},
      };
    },
  },
  localStorage: {
    getItem() {
      return null;
    },
    setItem() {},
    removeItem() {},
  },
  Blob: function Blob() {},
  URL: {
    createObjectURL() {
      return "";
    },
    revokeObjectURL() {},
  },
  alert(message) {
    throw new Error(`Unexpected alert: ${message}`);
  },
  requestAnimationFrame(callback) {
    callback();
  },
  setInterval,
  clearInterval,
  console,
};

function createElementMock() {
  return {
    innerHTML: "",
    value: "",
    textContent: "",
    parentElement: {
      querySelector() {
        return createElementMock();
      },
    },
    addEventListener() {},
    setAttribute() {},
    appendChild() {},
    click() {},
  };
}

vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(appDir, "data.js"), "utf8"), context);
vm.runInContext(fs.readFileSync(path.join(appDir, "app.js"), "utf8"), context);

const api = context.window.YANJING_TEST_API;
if (!api) {
  throw new Error("Test API was not exposed");
}

const config = {
  resumeText: context.window.YANJING_DATA.sampleResumes[0].text,
  targetSchool: context.window.YANJING_DATA.sampleResumes[0].targetSchool,
  mentorDirection: "多模态学习 / 机器学习",
  mode: "weak_com",
  durationMinutes: 8,
};

const strategy = api.generateStrategy(config);
if (!strategy.highlights.length || !strategy.risks.length || !strategy.openingQuestions.length) {
  throw new Error("Strategy generation did not produce enough content");
}

api.getState().config = config;
api.getState().strategy = strategy;
api.getState().messages = [
  { role: "interviewer", content: strategy.openingQuestions[0], focusTag: "科研深挖" },
  { role: "student", content: "模型可以自动学习不同模态的互补信息，所以效果更好。" },
];
api.getState().currentQuestion = strategy.openingQuestions[0];
api.getState().turn = 1;

const followUp = api.pickNextQuestion();
if (!followUp.includes("具体") && !followUp.includes("实验") && !followUp.includes("机制")) {
  throw new Error(`Unexpected follow-up question: ${followUp}`);
}

const report = api.generateReport();
if (!report.scores.length || !report.questionReviews.length || !report.nextPlan.length) {
  throw new Error("Report generation did not produce enough content");
}

console.log("Smoke test passed: strategy, follow-up, and report generation are working.");
