// Describe los datos que aceptamos al registrar una campaña.
export interface Campana {
  id: string;
  liga: string;
  actor: string;
  metaTotal: number;
  conteoInicial: number;
  inicioUtc: string;
  finUtc: string;
}

// Temporal: este almacén se vacía al detener el servidor.
export const campanas = new Map<string, Campana>();

export function validarCambiosCampana(datos: unknown): Partial<Pick<Campana, "metaTotal" | "inicioUtc" | "finUtc">> {
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) throw new Error("El cuerpo debe ser un objeto JSON.");
  const entrada = datos as Record<string, unknown>;
  const cambios: Partial<Pick<Campana, "metaTotal" | "inicioUtc" | "finUtc">> = {};
  if ("metaTotal" in entrada) {
    if (typeof entrada.metaTotal !== "number" || !Number.isSafeInteger(entrada.metaTotal) || entrada.metaTotal < 1) throw new Error("metaTotal debe ser un entero mayor o igual a 1.");
    cambios.metaTotal = entrada.metaTotal;
  }
  for (const campo of ["inicioUtc", "finUtc"] as const) {
    if (!(campo in entrada)) continue;
    const valor = entrada[campo];
    if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(valor) || !Number.isFinite(Date.parse(valor))) throw new Error(`${campo} debe ser una fecha UTC válida.`);
    cambios[campo] = new Date(valor).toISOString();
  }
  if (Object.keys(cambios).length === 0) throw new Error("Indica metaTotal, inicioUtc o finUtc.");
  return cambios;
}

export function validarCampana(datos: unknown): Campana {
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) {
    throw new Error("El cuerpo debe ser un objeto JSON.");
  }

  const entrada = datos as Record<string, unknown>;
  const texto = (campo: string): string => {
    const valor = entrada[campo];
    if (typeof valor !== "string" || !valor.trim() || valor.length > 2048) {
      throw new Error(`${campo} debe ser un texto no vacío de hasta 2048 caracteres.`);
    }
    return valor.trim();
  };
  const entero = (campo: string, minimo: number): number => {
    const valor = entrada[campo];
    if (typeof valor !== "number" || !Number.isSafeInteger(valor) || valor < minimo) {
      throw new Error(`${campo} debe ser un entero mayor o igual a ${minimo}.`);
    }
    return valor;
  };
  const fecha = (campo: string): string => {
    const valor = texto(campo);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(valor)) {
      throw new Error(`${campo} debe usar UTC, por ejemplo 2026-12-14T15:00:00Z.`);
    }
    const milisegundos = Date.parse(valor);
    if (!Number.isFinite(milisegundos)) throw new Error(`${campo} no es una fecha válida.`);
    const normalizada = new Date(milisegundos).toISOString();
    if (normalizada !== valor.replace(/(?<!\.\d{3})Z$/, ".000Z")) {
      throw new Error(`${campo} no es una fecha válida.`);
    }
    return normalizada;
  };

  const id = texto("id");
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) {
    throw new Error("id admite de 1 a 80 letras, números, guiones y guiones bajos.");
  }
  const liga = texto("liga");
  let url: URL;
  try { url = new URL(liga); }
  catch { throw new Error("liga debe ser una URL válida."); }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("liga debe usar HTTPS y no incluir credenciales.");
  }
  const campana: Campana = {
    id,
    liga,
    actor: texto("actor"),
    metaTotal: entero("metaTotal", 1),
    conteoInicial: entero("conteoInicial", 0),
    inicioUtc: fecha("inicioUtc"),
    finUtc: fecha("finUtc"),
  };
  if (campana.finUtc <= campana.inicioUtc) {
    throw new Error("finUtc debe ser posterior a inicioUtc.");
  }
  return campana;
}
