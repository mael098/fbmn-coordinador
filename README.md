# Coordinador FBMN

Primer servicio del coordinador. Guarda las campañas en Redis y expone una API HTTP.

## Ejecutar

1. Instala y arranca Redis en el servidor.
2. Configura `REDIS_URL` en el `.env` del proyecto o en `servidor/.env`.
3. Ejecuta `npm run dev`.

Para permitir conexiones de la red local, configura `HOST=0.0.0.0` y abre el puerto elegido en el firewall del servidor. Durante las pruebas locales usa `127.0.0.1`.

## Coolify

Selecciona este repositorio como aplicación y usa `Dockerfile` como método de construcción. El Dockerfile ya escucha en el puerto `3000`; configura ese puerto en Coolify y agrega `REDIS_URL` como variable de entorno. No subas las credenciales de Redis al repositorio.

## Rutas actuales

- `GET /` comprueba que el servicio responde.
- `POST /campanas` registra una campaña.
- `GET /campanas` lista las campañas.
- `GET /campanas/:id` consulta una campaña.
- `PATCH /campanas/:id` modifica `metaTotal`, `inicioUtc` o `finUtc` mientras trabaja.

La memoria se usa solamente durante la ejecución para tipos y validación. Redis conserva los registros después de reiniciar el proceso.
