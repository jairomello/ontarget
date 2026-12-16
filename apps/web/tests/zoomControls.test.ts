import { describe, expect, it } from "bun:test";
import { fromSlider, toSlider } from "../src/ui/ZoomControls";

/**
 * Slider de zoom (docs/Design.md §7.1): a escala logarítmica precisa ser
 * consistente nos dois sentidos — a posição do cursor tem de refletir exato
 * o zoom mostrado no gráfico.
 */

describe("slider de zoom", () => {
  it("mapeia os extremos para 0 e 1000", () => {
    expect(toSlider(1.5)).toBe(0);
    expect(toSlider(4000)).toBe(1000);
    expect(fromSlider(0)).toBeCloseTo(1.5, 5);
    expect(fromSlider(1000)).toBeCloseTo(4000, 5);
  });

  it("o valor do slider fica sempre dentro do range do input (0–1000)", () => {
    for (const px of [1.5, 2, 12, 26, 150, 500, 4000]) {
      const position = toSlider(px);
      expect(position).toBeGreaterThanOrEqual(0);
      expect(position).toBeLessThanOrEqual(1000);
      // arredondamento para posição inteira do controle
      expect(Number.isInteger(position)).toBe(true);
    }
  });

  it("ida e volta preservam o zoom (coerência entre cursor e gráfico)", () => {
    for (const px of [1.5, 2, 12, 26, 150, 500, 1000, 4000]) {
      const roundTrip = fromSlider(toSlider(px));
      // erro máximo de meio passo do slider (1/1000 da faixa log)
      const tolerance = Math.exp(Math.log(4000 / 1.5) / 2000) - 1;
      expect(Math.abs(roundTrip - px) / px).toBeLessThanOrEqual(tolerance);
    }
  });

  it("é monótona: mais posição = mais px/dia", () => {
    let previous = 0;
    for (let step = 0; step <= 1000; step += 50) {
      const px = fromSlider(step);
      expect(px).toBeGreaterThan(previous);
      previous = px;
    }
  });

  it("presets conhecidos caem em posições coerentes", () => {
    // dias (150 px/dia) fica acima da metade do slider; anos (2 px/dia), perto do fim inferior
    expect(toSlider(150)).toBeGreaterThan(500);
    expect(toSlider(2)).toBeLessThan(50);
    expect(toSlider(12)).toBeLessThan(toSlider(150));
  });
});
