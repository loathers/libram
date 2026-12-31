import { setProperty } from "kolmafia";
import { describe, expect, it } from "vitest";

import { rufusTarget } from "./ClosedCircuitPayphone.js";

describe("rufusTarget", () => {
  it("returns the item Rufus wants", () => {
    setProperty("rufusQuestType", "items");
    setProperty("rufusQuestTarget", "shadow sinew");
    expect(rufusTarget()).toHaveProperty("name", "shadow sinew");
  });

  it("returns null when mafia has a quest type but no target", () => {
    setProperty("rufusQuestType", "items");
    setProperty("rufusQuestTarget", "");
    expect(rufusTarget()).toBeNull();
  });
});
