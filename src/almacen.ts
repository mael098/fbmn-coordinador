import { createClient } from "redis";
import type { Campana } from "./campanas.js";

export interface Cuota {
  asignacionId: string;
  campanaId: string;
  locacionId: string;
  cantidad: number;
  creadaUtc: string;
}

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
    async actualizar(id: string, cambios: Partial<Pick<Campana, "metaTotal" | "inicioUtc" | "finUtc">>): Promise<Campana> {
      const actual = await this.obtener(id);
      if (!actual) throw new Error("Campaña no encontrada.");
      const nueva = { ...actual, ...cambios };
      if (Date.parse(nueva.finUtc) <= Date.parse(nueva.inicioUtc)) throw new Error("finUtc debe ser posterior a inicioUtc.");
      await cliente.set(prefijo + id, JSON.stringify(nueva));
      return nueva;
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
    async solicitarCuota(campanaId: string, locacionId: string, capacidad: number): Promise<Cuota | null> {
      const campana = await this.obtener(campanaId);
      if (!campana) throw new Error("Campaña no encontrada.");
      const cantidad = Math.max(0, Math.floor(capacidad));
      if (!locacionId.trim() || cantidad < 1) throw new Error("locacionId y capacidad son obligatorios.");
      const ahora = Date.now();
      const inicio = Date.parse(campana.inicioUtc);
      const fin = Date.parse(campana.finUtc);
      if (ahora < inicio) return null;
      const progreso = Math.min(1, Math.max(0, (ahora - inicio) / (fin - inicio)));
      const objetivoLiberado = Math.floor(campana.conteoInicial +
        (campana.metaTotal - campana.conteoInicial) * progreso);
      const estadoClave = `${prefijo}${campanaId}:estado`;
      const asignacionId = crypto.randomUUID();
      const resultado = await cliente.eval(`
        local reservadas = tonumber(redis.call('HGET', KEYS[1], 'reservadas') or '0')
        local completadas = tonumber(redis.call('HGET', KEYS[1], 'completadas') or '0')
        local disponibles = tonumber(ARGV[1]) - reservadas - completadas
        local cantidad = math.min(tonumber(ARGV[2]), math.max(0, disponibles))
        if cantidad < 1 then return 0 end
        redis.call('HINCRBY', KEYS[1], 'reservadas', cantidad)
        redis.call('HSET', KEYS[2], 'campanaId', ARGV[3], 'locacionId', ARGV[4], 'cantidad', cantidad, 'estado', 'pendiente', 'creadaUtc', ARGV[5])
        redis.call('SADD', KEYS[3], ARGV[6])
        return cantidad
      `, { keys: [estadoClave, `${prefijo}asignacion:${asignacionId}`, `${prefijo}${campanaId}:asignaciones`],
        arguments: [String(objetivoLiberado), String(cantidad), campanaId, locacionId.trim(), new Date(ahora).toISOString(), asignacionId] });
      const entregada = Number(resultado);
      return entregada < 1 ? null : { asignacionId, campanaId, locacionId: locacionId.trim(), cantidad: entregada, creadaUtc: new Date(ahora).toISOString() };
    },
    async solicitarCuotaPorLiga(liga: string, actor: string, locacionId: string, capacidad: number): Promise<Cuota | null> {
      const ahora = Date.now();
      const activa = (await this.listar()).find((campana) =>
        campana.liga.trim().toLowerCase() === liga.trim().toLowerCase() &&
        campana.actor.trim().toLowerCase() === actor.trim().toLowerCase() &&
        ahora >= Date.parse(campana.inicioUtc) && ahora < Date.parse(campana.finUtc));
      return activa ? this.solicitarCuota(activa.id, locacionId, capacidad) : null;
    },
    async reportarResultado(asignacionId: string, completadas: number, fallidas: number) {
      if (!Number.isSafeInteger(completadas) || !Number.isSafeInteger(fallidas) || completadas < 0 || fallidas < 0)
        throw new Error("El resultado debe usar cantidades enteras no negativas.");
      const resultado = await cliente.eval(`
        local estado = redis.call('HGET', KEYS[1], 'estado')
        if not estado then return -1 end
        if estado == 'completada' then return 0 end
        local cantidad = tonumber(redis.call('HGET', KEYS[1], 'cantidad'))
        if tonumber(ARGV[1]) + tonumber(ARGV[2]) > cantidad then return -2 end
        redis.call('HSET', KEYS[1], 'estado', 'completada', 'completadas', ARGV[1], 'fallidas', ARGV[2])
        redis.call('HINCRBY', KEYS[2], 'reservadas', -cantidad)
        redis.call('HINCRBY', KEYS[2], 'completadas', ARGV[1])
        redis.call('HINCRBY', KEYS[2], 'fallidas', ARGV[2])
        return 1
      `, { keys: [`${prefijo}asignacion:${asignacionId}`, `${prefijo}${await cliente.hGet(`${prefijo}asignacion:${asignacionId}`, "campanaId")}:estado`], arguments: [String(completadas), String(fallidas)] });
      if (Number(resultado) === -1) throw new Error("Asignación no encontrada.");
      if (Number(resultado) === -2) throw new Error("El resultado supera la cuota asignada.");
      return { asignacionId, repetido: Number(resultado) === 0 };
    },
    async cerrar(): Promise<void> { await cliente.quit(); },
  };
}
