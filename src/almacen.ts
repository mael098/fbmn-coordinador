import { createClient } from "redis";
import type { Campana } from "./campanas.js";

const prefijo = "fbmn:coordinador:campana:";

export async function crearAlmacen() {
  const cliente = createClient({ url: process.env.REDIS_URL ?? "redis://127.0.0.1:6379" });
  cliente.on("error", (error) => console.error("Redis:", error.message));
  await cliente.connect();

  return {
    async listar(): Promise<Campana[]> {
      const ids = await cliente.sMembers(`${prefijo}ids`);
      const valores = await Promise.all(ids.map((id) => cliente.get(prefijo + id)));
      return valores.filter((valor): valor is string => valor !== null)
        .map((valor) => JSON.parse(valor) as Campana);
    },
    async obtener(id: string): Promise<Campana | null> {
      const valor = await cliente.get(prefijo + id);
      return valor === null ? null : JSON.parse(valor) as Campana;
    },
    async guardar(campana: Campana): Promise<"creada" | "igual" | "conflicto"> {
      const clave = prefijo + campana.id;
      const anterior = await cliente.get(clave);
      if (anterior !== null) {
        return JSON.stringify(JSON.parse(anterior)) === JSON.stringify(campana) ? "igual" : "conflicto";
      }
      // El registro y el índice se guardan como una sola operación Redis.
      await cliente.multi().set(clave, JSON.stringify(campana)).sAdd(`${prefijo}ids`, campana.id).exec();
      return "creada";
    },
    async cerrar(): Promise<void> { await cliente.quit(); },
  };
}
