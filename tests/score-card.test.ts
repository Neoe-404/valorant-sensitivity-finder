import { describe, it, expect } from "vitest";
import { SCORE_CARD_TONES } from "../components/results/ScoreCard";
import type { ScoreCardTone } from "../components/results/ScoreCard";

describe("SCORE_CARD_TONES", () => {
  const tones: ScoreCardTone[] = ["accent", "good", "warn", "default"];

  it("covers every tone with structured text/border/bar fields", () => {
    for (const tone of tones) {
      const style = SCORE_CARD_TONES[tone];
      expect(style).toEqual({
        text: expect.any(String),
        border: expect.any(String),
        bar: expect.any(String),
      });
    }
  });

  it("uses single Tailwind classes per field, never a concatenated string to split", () => {
    for (const tone of tones) {
      const style = SCORE_CARD_TONES[tone];
      for (const field of [style.text, style.border, style.bar] as const) {
        expect(field).not.toContain(" ");
      }
      expect(style.text).toMatch(/^text-/);
      expect(style.border).toMatch(/^border-/);
      expect(style.bar).toMatch(/^bg-/);
    }
  });

  it("keeps the default tone visually unchanged", () => {
    expect(SCORE_CARD_TONES.default).toEqual({
      text: "text-fg",
      border: "border-line",
      bar: "bg-accent/60",
    });
  });

  it("gives each non-default tone matching text, border and bar colors", () => {
    expect(SCORE_CARD_TONES.accent).toEqual({
      text: "text-accent",
      border: "border-accent/40",
      bar: "bg-accent/60",
    });
    expect(SCORE_CARD_TONES.good).toEqual({
      text: "text-good",
      border: "border-good/40",
      bar: "bg-good/60",
    });
    expect(SCORE_CARD_TONES.warn).toEqual({
      text: "text-warn",
      border: "border-warn/40",
      bar: "bg-warn/60",
    });
  });
});
