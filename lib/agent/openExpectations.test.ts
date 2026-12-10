import { describe, expect, it } from "vitest";
import { collectOpenExpectations } from "./openExpectations";
import type { StoryStateV1 } from "@/lib/validation/schemas";

describe("lib/agent/openExpectations", () => {
  it("returns empty array when state is missing", () => {
    expect(collectOpenExpectations(undefined, 10)).toEqual([]);
  });

  it("filters unresolved clues by minAge, sorts oldest first, and caps at limit", () => {
    const state: StoryStateV1 = {
      foreshadowing: [
        { id: "f1", clue: "黑牌暗纹", status: "planted", introduced_in: 1 },
        { id: "f2", clue: "已揭晓伏笔", status: "revealed", introduced_in: 1 },
        { id: "f3", clue: "新埋伏笔", status: "reinforced", introduced_in: 9 },
      ],
      plot_threads: [
        { id: "t1", title: "裂井旧案", status: "open", introduced_in: 3 },
        { id: "t2", title: "已解决线", status: "resolved", introduced_in: 1 },
        { id: "t3", title: "门主密谋", status: "progressing", introduced_in: 2 },
      ],
    };

    expect(collectOpenExpectations(state, 10, { minAge: 2, limit: 2 })).toEqual([
      { title: "黑牌暗纹", kind: "伏笔", ageChapters: 9, status: "planted" },
      { title: "门主密谋", kind: "线索", ageChapters: 8, status: "progressing" },
    ]);
  });
});
