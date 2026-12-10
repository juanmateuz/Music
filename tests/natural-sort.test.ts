import { describe, expect, it } from "vitest";

import { naturalCompare } from "../lib/natural-sort";

const sorted = (values: string[]) => [...values].sort(naturalCompare);

describe("naturalCompare", () => {
  it("ordena los números como números", () => {
    expect(sorted(["10 Final", "2 Intro", "1 Inicio"])).toEqual(["1 Inicio", "2 Intro", "10 Final"]);
  });

  it("ordena capítulos con punto (9.3 antes que 10.1)", () => {
    expect(sorted(["10.3_encuentra", "9.3_Desmiente", "10.1_algo", "7.1 tema"])).toEqual(["7.1 tema", "9.3_Desmiente", "10.1_algo", "10.3_encuentra"]);
  });

  it("ignora mayúsculas y tildes", () => {
    expect(sorted(["Ómnibus", "avión", "Bote"])).toEqual(["avión", "Bote", "Ómnibus"]);
  });

  it("pone los que empiezan con número antes que los de letras", () => {
    expect(sorted(["Akon", "3 Pausa"])).toEqual(["3 Pausa", "Akon"]);
  });

  it("es estable con textos iguales", () => {
    expect(naturalCompare("Tema 1", "tema 1")).toBe(0);
  });
});
