# Coordinador FBMN

Primer servicio del coordinador. Guarda las campañas en Redis y expone una API HTTP.

## Ejecutar

1. Instala y arranca Redis en el servidor.
2. Configura `REDIS_URL` en el `.env` del proyecto o en `servidor/.env`.
3. Ejecuta `npm run dev`.

Para permitir conexiones de la red local, configura `HOST=0.0.0.0` y abre el puerto elegido en el firewall del servidor. Durante las pruebas locales usa `127.0.0.1`.

## Rutas actuales

- `GET /` comprueba que el servicio responde.
- `POST /campanas` registra una campaña.
- `GET /campanas` lista las campañas.
- `GET /campanas/:id` consulta una campaña.

La memoria se usa solamente durante la ejecución para tipos y validación. Redis conserva los registros después de reiniciar el proceso.
