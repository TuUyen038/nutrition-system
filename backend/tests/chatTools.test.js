const test = require("node:test");
const assert = require("node:assert/strict");
const { CHAT_TOOLS, getGeminiToolsForIntent } = require("../services/chatTools.definition");

const names = (intent) => getGeminiToolsForIntent(intent)[0].functionDeclarations.map((t) => t.name);

test("mọi nhóm đều có rag_retrieve, đúng một lần", () => {
  for (const intent of ["knowledge", "mixed", "personal", "ambiguous", undefined]) {
    assert.equal(names(intent).filter((n) => n === "rag_retrieve").length, 1, String(intent));
  }
});

test("personal và mixed có đủ tool dữ liệu", () => {
  for (const intent of ["personal", "mixed"]) {
    assert.equal(names(intent).length, CHAT_TOOLS.length + 1);
  }
});

test("knowledge chỉ có RAG và tool tra cứu, không có tool ghi dữ liệu", () => {
  assert.deepEqual(names("knowledge").sort(), [
    "get_daily_menu",
    "get_recipe_detail",
    "rag_retrieve",
    "search_ingredients",
    "search_recipes",
  ]);
});
