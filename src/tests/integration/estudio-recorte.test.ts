import { describe, expect, it } from "vitest";
import { duracionEscuchable, finDelSonido, normalizarFin, ondaEnBarras } from "@/lib/estudio-recorte";

const CUADROS = 30;
/** `suena` segundos con volumen y después `silencio` segundos callado. */
const tema = (suena: number, silencio: number) => [...Array(suena * CUADROS).fill(0.6), ...Array(silencio * CUADROS).fill(0)];

describe("recorte del final", () => {
  it("propone cortar donde termina el sonido, con una cola corta", () => {
    expect(finDelSonido(tema(180, 14), CUADROS)).toBe(180.6);
  });

  it("no propone nada si el tema suena hasta el final", () => {
    expect(finDelSonido(tema(180, 0), CUADROS)).toBeNull();
    expect(finDelSonido(tema(180, 1), CUADROS)).toBeNull();
  });

  it("no propone nada con un archivo vacío o todo en silencio", () => {
    expect(finDelSonido([], CUADROS)).toBeNull();
    expect(finDelSonido(tema(0, 20), CUADROS)).toBeNull();
  });

  it("un silencio en el medio no cuenta: mira solo el final", () => {
    const conPausa = [...tema(60, 10), ...tema(60, 8)];
    expect(finDelSonido(conPausa, CUADROS)).toBe(130.6);
  });

  it("un corte pegado al final es lo mismo que no cortar", () => {
    expect(normalizarFin(199.9, 200)).toBeNull();
    expect(normalizarFin(250, 200)).toBeNull();
    expect(normalizarFin(null, 200)).toBeNull();
  });

  it("guarda el corte a décimas y nunca deja el tema en menos de 5 s", () => {
    expect(normalizarFin(123.456, 200)).toBe(123.5);
    expect(normalizarFin(1, 200)).toBe(5);
  });

  it("la duración que se muestra es hasta el corte", () => {
    expect(duracionEscuchable({ duracionSeg: 200, finSeg: 180.6 })).toBe(181);
    expect(duracionEscuchable({ duracionSeg: 200, finSeg: null })).toBe(200);
    expect(duracionEscuchable({ duracionSeg: null, finSeg: null })).toBeNull();
  });

  it("la onda se achica a las barras pedidas con el pico de cada tramo", () => {
    expect(ondaEnBarras([0.1, 0.9, 0.2, 0.3], 2)).toEqual([0.9, 0.3]);
    expect(ondaEnBarras([], 10)).toEqual([]);
  });
});
