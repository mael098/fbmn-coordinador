import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { config } from "dotenv";
import { existsSync } from "node:fs";
const archivosEntorno = [".env", "../FBMN/.env", "../.env"];
config({ path: archivosEntorno.find((archivo) => existsSync(archivo)) ?? ".env" });
import { validarCampana, validarCambiosCampana } from "./campanas.js";
import { crearAlmacen } from "./almacen.js";

const puerto = Number(process.env.PORT ?? 3000);
// En producción el contenedor debe aceptar conexiones desde fuera.
const host = process.env.HOST ?? "0.0.0.0";

function responder(respuesta: ServerResponse, estado: number, datos: unknown): void {
  respuesta.writeHead(estado, { "Content-Type": "application/json; charset=utf-8" });
  respuesta.end(JSON.stringify(datos));
}

async function leerJson(peticion: IncomingMessage): Promise<unknown> {
  const partes: Buffer[] = [];
  let bytes = 0;
  for await (const parte of peticion) {
    bytes += parte.length;
    if (bytes > 16_384) throw new Error("El cuerpo supera el límite de 16 KB.");
    partes.push(parte);
  }
  try { return JSON.parse(Buffer.concat(partes).toString("utf8")); }
  catch { throw new Error("El cuerpo no contiene JSON válido."); }
}

const almacen = await crearAlmacen();

const servidor = createServer(async (peticion, respuesta) => {
  const ruta = (peticion.url ?? "/").split("?")[0];

  if (peticion.method === "GET" && ruta === "/") {
    responder(respuesta, 200, { mensaje: "Hola, el coordinador está funcionando" });
    return;
  }

  if (peticion.method === "GET" && ruta === "/campanas") {
    responder(respuesta, 200, await almacen.listar());
    return;
  }

  if (peticion.method === "GET" && ruta.startsWith("/campanas/")) {
    const campana = await almacen.obtener(ruta.slice("/campanas/".length));
    responder(respuesta, campana ? 200 : 404, campana ?? { error: "Campaña no encontrada." });
    return;
  }

  if (peticion.method === "PATCH" && ruta.startsWith("/campanas/")) {
    try {
      const cambios = validarCambiosCampana(await leerJson(peticion));
      responder(respuesta, 200, await almacen.actualizar(ruta.slice("/campanas/".length), cambios));
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : "Petición inválida.";
      responder(respuesta, mensaje === "Campaña no encontrada." ? 404 : 400, { error: mensaje });
    }
    return;
  }

  const rutaCuota = ruta.match(/^\/campanas\/([^/]+)\/cuotas$/);
  if (peticion.method === "POST" && rutaCuota) {
    try {
      const entrada = await leerJson(peticion) as Record<string, unknown>;
      const locacionId = typeof entrada.locacionId === "string" ? entrada.locacionId : "";
      const capacidad = typeof entrada.capacidad === "number" ? entrada.capacidad : 0;
      const cuota = await almacen.solicitarCuota(rutaCuota[1], locacionId, capacidad);
      responder(respuesta, 200, cuota ?? { espera: true, mensaje: "Aún no hay cuota liberada." });
    } catch (error) { responder(respuesta, 400, { error: error instanceof Error ? error.message : "Petición inválida." }); }
    return;
  }

  if (peticion.method === "POST" && ruta === "/cuotas") {
    try {
      const entrada = await leerJson(peticion) as Record<string, unknown>;
      const liga = typeof entrada.liga === "string" ? entrada.liga : "";
      const actor = typeof entrada.actor === "string" ? entrada.actor : "";
      const locacionId = typeof entrada.locacionId === "string" ? entrada.locacionId : "";
      const capacidad = typeof entrada.capacidad === "number" ? entrada.capacidad : 0;
      const cuota = await almacen.solicitarCuotaPorLiga(liga, actor, locacionId, capacidad);
      responder(respuesta, 200, cuota ?? { espera: true, mensaje: "No hay campaña activa o cuota liberada." });
    } catch (error) { responder(respuesta, 400, { error: error instanceof Error ? error.message : "Petición inválida." }); }
    return;
  }

  const rutaResultado = ruta.match(/^\/asignaciones\/([^/]+)\/resultado$/);
  if (peticion.method === "POST" && rutaResultado) {
    try {
      const entrada = await leerJson(peticion) as Record<string, unknown>;
      const completadas = typeof entrada.completadas === "number" ? entrada.completadas : -1;
      const fallidas = typeof entrada.fallidas === "number" ? entrada.fallidas : -1;
      responder(respuesta, 200, await almacen.reportarResultado(rutaResultado[1], completadas, fallidas));
    } catch (error) { responder(respuesta, 400, { error: error instanceof Error ? error.message : "Petición inválida." }); }
    return;
  }

  if (peticion.method === "POST" && ruta === "/campanas") {
    if (peticion.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json") {
      responder(respuesta, 415, { error: "Usa Content-Type: application/json." });
      return;
    }
    try {
      const campana = validarCampana(await leerJson(peticion));
      const estado = await almacen.guardar(campana);
      if (estado !== "creada") {
        const coincide = estado === "igual";
        responder(respuesta, coincide ? 200 : 409,
          coincide ? campana : { error: "Ese id ya pertenece a una campaña con otros datos." });
        return;
      }
      responder(respuesta, 201, campana);
    } catch (error) {
      responder(respuesta, 400, { error: error instanceof Error ? error.message : "Petición inválida." });
    }
    return;
  }

  responder(respuesta, 404, { error: "Ruta no encontrada." });
});

// Por ahora escuchamos solamente en esta computadora.
servidor.listen(puerto, host, () => {
  console.log(`Servidor listo en http://${host}:${puerto}`);
});
