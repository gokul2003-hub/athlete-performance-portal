import { describe, expect, it } from "vitest";
import { buildParticipantId, SEQUENCE_DIGITS } from "@/lib/id-generator";

describe("buildParticipantId", () => {
  it("matches ATH-<CODE>-<5 digits>", () => {
    expect(buildParticipantId("CHN", 1)).toBe("ATH-CHN-00001");
    expect(buildParticipantId("CHN", 12)).toBe("ATH-CHN-00012");
    expect(buildParticipantId("CGP", 99999)).toBe("ATH-CGP-99999");
  });

  it("uppercases and strips invalid characters from the code", () => {
    expect(buildParticipantId("chn", 5)).toBe("ATH-CHN-00005");
    expect(buildParticipantId("c-b_e", 5)).toBe("ATH-CBE-00005");
    expect(buildParticipantId(" CBE ", 7)).toBe("ATH-CBE-00007");
  });

  it("pads beyond the digit width without truncating", () => {
    expect(buildParticipantId("CHN", 123456)).toBe("ATH-CHN-123456");
  });

  it("rejects invalid sequences", () => {
    expect(() => buildParticipantId("CHN", 0)).toThrow(/positive integer/);
    expect(() => buildParticipantId("CHN", -3)).toThrow(/positive integer/);
    expect(() => buildParticipantId("CHN", 1.5)).toThrow(/positive integer/);
  });

  it("rejects an empty district code", () => {
    expect(() => buildParticipantId("!!!", 1)).toThrow(/must not be empty/);
    expect(() => buildParticipantId("   ", 1)).toThrow(/must not be empty/);
  });

  it("uses 5-digit padding", () => {
    expect(SEQUENCE_DIGITS).toBe(5);
    expect(buildParticipantId("MDU", 42).split("-")[2]).toHaveLength(5);
  });

  it("produces unique strings for consecutive sequences", () => {
    const ids = new Set(
      Array.from({ length: 500 }, (_, i) => buildParticipantId("CBE", i + 1))
    );
    expect(ids.size).toBe(500);
  });
});
