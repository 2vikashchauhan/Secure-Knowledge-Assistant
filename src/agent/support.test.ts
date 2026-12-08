import assert from "node:assert/strict";
import test from "node:test";
import type { SearchHit } from "../types.js";
import {
  admitsMissingInfo,
  answerFiguresUngrounded,
  citedOnlyViaWithheld,
  citedTextCoversQuestion,
  echoesUnsupportedTerm,
} from "./support.js";

function hit(section: string, text: string): SearchHit {
  return { doc_id: "d", title: "T", section, sectionSlug: "s", text, score: 0.5 };
}

test("answers that say the fact is missing are detected", () => {
  assert.equal(admitsMissingInfo("The dress code is not explicitly stated in the excerpts."), true);
  assert.equal(admitsMissingInfo("Yes, but no stock options are mentioned."), true);
  assert.equal(admitsMissingInfo("The handbook does not provide a figure."), true);
  assert.equal(admitsMissingInfo("There is no information about pets."), true);
});

test("ordinary answers are not flagged", () => {
  assert.equal(admitsMissingInfo("Up to 5 unused leave days can be carried over."), false);
  assert.equal(admitsMissingInfo("Part-time staff are not eligible for the bonus."), false);
  assert.equal(admitsMissingInfo("24 days"), false);
});

test("cited text that covers the question topic passes", () => {
  const cited = [hit("5.4 Home Office Stipend", "A one-time home office stipend of 500 USD.")];
  assert.equal(citedTextCoversQuestion("How much is the home office stipend?", cited), true);
});

test("a section about a different topic does not cover a short question", () => {
  const cited = [hit("18.8 Severance", "Severance is 2 weeks of base salary for every full year.")];
  assert.equal(citedTextCoversQuestion("What is the CEO's salary?", cited), false);
});

test("a misspelt longer word in the question still finds the cited text", () => {
  const cited = [
    hit(
      "Band Structure",
      "| Band | Typical level | Annual base salary |\n| D | Lead or Manager | 130,000 to 180,000 |"
    ),
  ];
  assert.equal(citedTextCoversQuestion("what is team lead sallery", cited), true);
});

test("amounts in the question and verb forms (approve/approval) do not block a correct match", () => {
  const cited = [
    hit(
      "Approval Limits",
      "Purchases from 1,000 to 10,000 USD need department head approval."
    ),
  ];
  assert.equal(
    citedTextCoversQuestion("Who must approve a 7,500 USD purchase?", cited),
    true
  );
});

test("a misspelling does not let an unrelated question through", () => {
  const cited = [
    hit(
      "Band Structure",
      "| Band | Typical level | Annual base salary |\n| D | Lead or Manager | 130,000 to 180,000 |"
    ),
  ];
  assert.equal(citedTextCoversQuestion("what is the CEO sallery", cited), false);
});

test("generic words do not count as topic terms", () => {
  const cited = [hit("23.5 Volunteering", "Employees get 2 paid volunteering days per year.")];
  assert.equal(
    citedTextCoversQuestion("How many days of annual leave do employees get?", cited),
    false
  );
});

test("topic terms spread over two different sections do not count as covered", () => {
  const cited = [
    hit("23.5 Volunteering", "Employees get 2 paid volunteering days per year."),
    hit("14.1 Leave Entitlements", "Leave entitlements are set out in the Leave Policy."),
  ];
  assert.equal(
    citedTextCoversQuestion("How many days of annual leave do employees get?", cited),
    false
  );
});

test("verb forms match", () => {
  const cited = [hit("6. Investigation", "An investigation must be completed within 10 working days.")];
  assert.equal(
    citedTextCoversQuestion("How long does HR have to complete an investigation?", cited),
    true
  );
});

test("an answer repeating a question topic that the cited text lacks is made up", () => {
  const cited = [hit("11. Policy Review", "HR reviews office policies every year.")];
  assert.equal(
    echoesUnsupportedTerm(
      "What is the company's policy on pets in the office?",
      "Pets are not allowed in the office.",
      cited
    ),
    true
  );
});

test("an answer whose repeated topic words are in the cited text is kept", () => {
  const cited = [hit("5.4 Home Office Stipend", "The home office stipend is a one-time 500 USD.")];
  assert.equal(
    echoesUnsupportedTerm("How much is the home office stipend?", "500 USD", cited),
    false
  );
  assert.equal(
    echoesUnsupportedTerm(
      "How much is the home office stipend?",
      "The home office stipend is 500 USD",
      cited
    ),
    false
  );
});

test("a clause that only says a topic is not covered does not count as covering it", () => {
  const cited = [
    hit(
      "26.5 Things This Handbook Does Not Cover",
      "The handbook does not set out the details of leave entitlements, salary bands or the disciplinary process."
    ),
  ];
  assert.equal(citedTextCoversQuestion("What is the salary range for Band C?", cited), false);
  assert.equal(
    citedTextCoversQuestion("What are the stages of the disciplinary process?", cited),
    false
  );
});

test("learning days that are not annual leave do not answer an annual-leave question", () => {
  const cited = [
    hit(
      "7.2 Learning Days",
      "You are encouraged to use up to 5 paid learning days per year. Learning days do not count as annual leave."
    ),
  ];
  assert.equal(
    citedTextCoversQuestion("How many days of annual leave do employees get?", cited),
    false
  );
  assert.equal(citedTextCoversQuestion("How many learning days do I get?", cited), true);
});

test("a pointer that says the handbook does not set the process out is not an answer", () => {
  const cited = [
    hit(
      "17.7 Disciplinary Matters",
      "The process includes a fair investigation and a right of appeal. This handbook does not set out its details."
    ),
  ];
  assert.equal(
    citedOnlyViaWithheld("What are the stages of the disciplinary process?", cited),
    true
  );
});

test("a shutdown note that waives annual leave does not answer an annual-leave question", () => {
  const cited = [
    hit("Year-End Shutdown", "Employees are not charged annual leave for these days."),
  ];
  assert.equal(
    citedTextCoversQuestion("How many days of annual leave do employees get?", cited),
    false
  );
});

test("a figure question whose numbers are not in the cited text is ungrounded", () => {
  const cited = [hit("7.2 Learning Days", "Up to 5 paid learning days per year.")];
  assert.equal(
    answerFiguresUngrounded(
      "How many days of annual leave do employees get?",
      "5-30 days",
      cited
    ),
    true
  );
  assert.equal(
    answerFiguresUngrounded("What is the salary range for Band C?", "Salary bands", cited),
    true
  );
  assert.equal(
    answerFiguresUngrounded("How many days of annual leave do employees get?", "24 days", [
      hit("Annual Leave", "Employees receive 24 days of annual leave."),
    ]),
    false
  );
});

test("plural and singular forms match", () => {
  const cited = [hit("9.2 Laptop Replacement", "Laptops are replaced every 36 months.")];
  assert.equal(citedTextCoversQuestion("How often is a laptop replaced?", cited), true);
});
