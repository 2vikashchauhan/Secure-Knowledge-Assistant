import { z } from "zod";

const RouteDecision = z.object({
  route: z.enum(["policy", "out_of_scope"]),
});

// Defaults to "policy": a wrong "out_of_scope" refuses a real question, so it is used only
// for greetings, thanks, and clearly off-topic questions. Short keyword queries are policy.
export const ROUTE_PROMPT =
  'You route employee messages. Reply with JSON only: {"route": "policy"} or {"route": "out_of_scope"}. ' +
  'Use "policy" for anything that could be a question about the company or workplace: policies, leave, pay, salary, benefits, expenses, travel and flights, hours, holidays, security, equipment such as laptops, offices and facilities, safety, training, onboarding, or procedures, including short keyword queries. ' +
  'Questions about what an employee can, may or must do, or when and how (for example "when can I ...", "how soon must I ..."), are policy. ' +
  'Use "out_of_scope" ONLY for greetings, thanks, small talk, or questions clearly unrelated to a company (like weather or general trivia). ' +
  'Examples: "hi" -> out_of_scope; "thanks" -> out_of_scope; "what is the weather today" -> out_of_scope; "team lead salary" -> policy; "annual leave entitlement" -> policy; "where is the first aid kit" -> policy; "how do I request a new monitor" -> policy.';

/**
 * Reads the router's JSON reply. Unreadable output counts as "policy": search and
 * grounding still decide the answer, so a wrong guess only costs one search.
 */
export function isPolicyQuestion(raw: string): boolean {
  try {
    return RouteDecision.parse(JSON.parse(raw)).route === "policy";
  } catch {
    return true;
  }
}
