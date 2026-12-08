import type { DocTeam, Team } from "../types.js";

export function teamsVisibleTo(caller: Team): DocTeam[] {
  switch (caller) {
    case "hr":
      return ["hr", "all"];
    case "finance":
      return ["finance", "all"];
    case "general":
      return ["all"];
    default:
      return [];
  }
}

export function canAccessDoc(caller: Team, docTeam: DocTeam): boolean {
  return teamsVisibleTo(caller).includes(docTeam);
}

/** Same message for missing and forbidden — do not leak existence. */
export const NOT_FOUND_MESSAGE = "Section not found";