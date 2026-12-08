import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import type { AskResponse } from "../src/types.js";

/**
 * Terminal chat client for POST /ask. Start the API first: npm run start:api
 *
 *   SKA_API_KEY=<your team token from config/keys.yaml> npm run chat
 *   SKA_API_URL=http://127.0.0.1:8000   (default)
 *
 * The token decides the team; there is no default. Each question is independent:
 * the API keeps no conversation history. Type "exit" to quit.
 */

const API_URL = process.env.SKA_API_URL ?? "http://127.0.0.1:8000";
const API_KEY = process.env.SKA_API_KEY;
if (!API_KEY) {
  console.error("Set SKA_API_KEY to a team token from config/keys.yaml (see README).");
  process.exit(1);
}

async function ask(question: string): Promise<AskResponse> {
  const res = await fetch(`${API_URL}/ask`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ question }),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as AskResponse;
}

function printAnswer(res: AskResponse): void {
  console.log(`\nBot: ${res.answer}`);
  if (res.citations.length > 0) {
    console.log("Sources:");
    for (const c of res.citations) {
      console.log(`  - ${c.title} > ${c.section} (${c.doc_id})`);
    }
  }
  console.log();
}

async function main(): Promise<void> {
  const rl = readline.createInterface({ input, output });
  console.log(`Chat started at ${API_URL} (team from SKA_API_KEY). Type "exit" to quit.\n`);
  output.write("Aap: ");
  for await (const line of rl) {
    const question = line.trim();
    if (question === "exit") break;
    if (question) {
      try {
        printAnswer(await ask(question));
      } catch (err) {
        if (err instanceof TypeError) {
          console.error(
            "Error: API se connect nahi ho paa raha. Kya `npm run start:api` chal raha hai?\n"
          );
        } else {
          console.error(`Error: ${(err as Error).message}\n`);
        }
      }
    }
    output.write("Aap: ");
  }
  rl.close();
}

main();
