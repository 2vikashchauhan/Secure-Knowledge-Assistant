import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { splitSections } from "./parse.js";

const BODY = [
  "# Title",
  "",
  "## 1. Flat",
  "",
  "Flat text.",
  "",
  "## 5. Remote and Hybrid Working",
  "",
  "Chapter intro.",
  "",
  "### 5.3 Working From Another Country",
  "",
  "Up to 20 working days.",
  "",
  "### 5.4 Home Office Stipend",
  "",
  "500 USD once.",
].join("\n");

describe("splitSections", () => {
  it("section level keeps subsection text inside its chapter", () => {
    const s = splitSections(BODY, "section");
    assert.deepEqual(
      s.map((x) => x.section),
      ["1. Flat", "5. Remote and Hybrid Working"]
    );
    assert.match(s[1].text, /Up to 20 working days/);
    assert.match(s[1].text, /500 USD once/);
  });

  it("subsection level labels chunks with chapter and subsection", () => {
    const s = splitSections(BODY, "subsection");
    assert.deepEqual(
      s.map((x) => x.section),
      [
        "1. Flat",
        "5. Remote and Hybrid Working",
        "5. Remote and Hybrid Working › 5.3 Working From Another Country",
        "5. Remote and Hybrid Working › 5.4 Home Office Stipend",
      ]
    );
    assert.match(s[2].text, /Remote and Hybrid Working/);
    assert.match(s[2].text, /Up to 20 working days/);
    assert.doesNotMatch(s[2].text, /500 USD once/);
  });

  it("subsection level keeps documents without ### as one chunk per ##", () => {
    const s = splitSections("## A\n\nOne.\n\n## B\n\nTwo.", "subsection");
    assert.deepEqual(
      s.map((x) => x.section),
      ["A", "B"]
    );
  });
});
