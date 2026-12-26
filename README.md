# Clima Comarca

[![CI](https://github.com/l34n-exe/clima-comarca/actions/workflows/ci.yml/badge.svg)](https://github.com/l34n-exe/clima-comarca/actions/workflows/ci.yml)

Plataforma para consultar el clima de la Comarca Patagónica: Viedma, Carmen de Patagones y playas cercanas.

**Demo:** <https://clima-comarca.onrender.com> (alojada en Render, plan gratis; ver [Limitaciones conocidas](#limitaciones-conocidas) por el tiempo de arranque).

**Stack:** Flask + Redis (caché) en el backend; Svelte + Vite servido por nginx en el frontend.

| Escritorio | Móvil |
| ---------- | ----- |
| ![Vista escritorio](docs/screenshots/desktop.png) | ![Vista móvil](docs/screenshots/mobile.png) |

## Qué hace

- Clima actual, ráfagas de viento, probabilidad de lluvia y salida/puesta del sol.
- Pronóstico horario de 24 horas y tabla de 7 días.
- Mareas estimadas para las playas.
- Selección de localidad por búsqueda o ubicación cercana; la elección queda en el fragmento de URL (`#el-condor`), se conserva al compartir el enlace y se recuerda en el navegador.
- Título de pestaña por localidad, máximos y mínimos marcados en los gráficos, esqueletos de carga y botones de reintento ante errores.
- Pie de página que acredita las fuentes con enlaces y muestra cuál responde en ese momento: Open-Meteo (pronóstico y mareas), MET Norway/yr.no (respaldo) y NOAA (observaciones METAR).

## Inicio rápido

```bash
cp .env.example .env
docker compose up --build
```

- API: <http://localhost:5000/api/v1>
- Web: <http://localhost:8080> (nginx sirve el build de producción y reenvía `/api` al backend)

Para desarrollar el frontend con recarga en caliente:

```bash
cd frontend && npm install && npm run dev
```

Queda en <http://localhost:5173> y el proxy de Vite manda `/api` a Flask (sin conflicto con el 8080 de Docker).

Compose espera a que Redis y la API estén saludables antes de iniciar los servicios que dependen de ellos. El contenedor del backend corre como usuario sin privilegios (`appuser`).

## Endpoints

| Método | Ruta                             | Descripción                                        |
| ------ | -------------------------------- | -------------------------------------------------- |
| GET    | `/api/v1/locations?q=`           | Lista o busca localidades                          |
| POST   | `/api/v1/locations/nearest`        | Localidad más cercana a coordenadas válidas    |
| GET    | `/api/v1/weather/<slug>`         | Clima actual                                       |
| GET    | `/api/v1/forecast/<slug>`        | Pronóstico a 7 días                                |
| GET    | `/api/v1/tides/<slug>`           | Pleamares, bajamares y serie horaria (solo playas) |
| GET    | `/api/v1/models/<slug>`          | Comparación de temperaturas entre modelos          |
| GET    | `/api/v1/observation/<slug>`     | Observación METAR/NOAA de una estación             |
| GET    | `/api/v1/accuracy/<slug>?dias=7` | Error promedio del modelo vs. observación METAR    |
| POST   | `/api/v1/accuracy/<slug>/sample` | Registra una muestra; requiere token interno       |
| GET    | `/api/v1/health`                 | Estado de Flask y Redis                            |

La API limita a 120 peticiones por minuto por IP real del cliente (nginx la resuelve con `realip`, saltando Cloudflare y la red interna de Render) y registra cada request con un `X-Request-ID`.

## Arquitectura

```mermaid
flowchart LR
    user([Navegador]) -->|HTTPS| svc[Web service<br/>nginx + Flask/Gunicorn<br/>mismo contenedor]
    svc -->|/api interno| flask[Flask<br/>validación y esquemas]
    flask --> redis[(Redis Key Value<br/>caché + locks + precisión)]
    flask -->|pronóstico y mareas| openmeteo[Open-Meteo API]
    flask -->|respaldo| metno[MET Norway yr.no]
    flask -->|observaciones| noaa[NOAA METAR<br/>SAVV]
```

El frontend nunca habla directo con los proveedores: todo pasa por la API, que valida las respuestas con esquemas antes de servirlas.

### Decisiones de diseño

- **Redis como caché**: las APIs externas tienen límites y latencia; cachear por tipo de dato (clima actual 10 min, pronóstico 1 h, comparación de modelos y mareas 6 h) hace la app rápida y amable con los proveedores. El dato viejo se guarda `CACHE_STALE_EXTRA` (24 h) como respaldo.
- **`stale` explícito**: cuando el proveedor falla y se sirve un dato viejo, la respuesta lo marca con `stale: true` y la UI lo indica. Es preferible mostrar información vencida y señalada que un error vacío.
- **Candado anti-stampede**: al vencer una clave, un `SET NX EX` en Redis hace que un solo request salga a buscar el dato; el resto espera y lee el caché.
- **Localidad cercana en backend**: el navegador envía las coordenadas autorizadas por la persona como JSON en `POST /locations/nearest`; el backend valida rangos y calcula la distancia sin guardarlas.
- **CSP en nginx**: scripts, conexiones, imágenes y fuentes se limitan al mismo origen; los estilos inline siguen permitidos porque los gráficos usan atributos de estilo dinámicos.
- **Proveedor de respaldo**: si Open-Meteo falla (rate limit, caída), el clima actual y el pronóstico se piden a MET Norway (yr.no). Un 429 no se reintenta (reintentar contra un limitador empeora el bloqueo), así que el respaldo toma el control de inmediato. El respaldo no tiene comparación de modelos, probabilidad de lluvia oficial ni ráfagas: la probabilidad se estima por la precipitación prevista y las ráfagas quedan en `null` (la UI las oculta). Cada respuesta indica su `fuente` y el pie de página la muestra. Si ambos proveedores fallan, se sirve el último dato cacheado marcado como `stale`.
- **Mareas como estimación**: salen del modelo marino global de Open-Meteo, no de tablas locales (ver [Sobre las mareas](#sobre-las-mareas)).
- **Precisión medida, no prometida**: en vez de decir "el modelo es bueno", la app compara contra la observación METAR real y muestra el error promedio de los últimos días (ver [Sobre la precisión del modelo](#sobre-la-precisión-del-modelo)).

## Sobre la precisión del modelo

`GET /api/v1/accuracy/<slug>` solo devuelve estadísticas y no consulta proveedores ni modifica Redis. El workflow programado `accuracy-sampler` ejecuta un `POST /api/v1/accuracy/<slug>/sample` autenticado para guardar una muestra por hora UTC: la temperatura estimada por Open-Meteo y la observada por el METAR de la estación. La fusión por hora evita duplicados.

Para habilitar el muestreo, configura el mismo token aleatorio de al menos 32 caracteres como variable `ACCURACY_SAMPLER_TOKEN` en Render y como secreto `ACCURACY_SAMPLER_TOKEN` en GitHub Actions. Sin el secreto, el workflow falla explícitamente y el muestreo no queda expuesto a visitantes.

- Solo se registran estimaciones de Open-Meteo: si el respaldo MET Norway está respondiendo, la muestra guarda la observación pero no la estimación, para no mezclar dos modelos en el promedio.
- Los datos viejos se descartan solos al leer: el hash tiene TTL y las estadísticas (`?dias=`, hasta 30) solo usan los últimos días pedidos.
- Devuelve error absoluto promedio (MAE), error máximo, sesgo (si el modelo sobreestima o subestima) y el detalle por día.
- Solo aplica a localidades con estación (`estacion` en `locations.json`, hoy Viedma/SAVV).
- Además del registro al consultar la app, el workflow `accuracy-sampler` llama al endpoint una vez por hora para que el historial crezca sin depender de visitas.

**Qué mide**: compara la temperatura **actual** del modelo contra el termómetro, no el pronóstico con horas de anticipación. La estimación "actual" de Open-Meteo ya viene ajustada con observaciones, así que un error bajo no prueba que el modelo pronostique bien: solo muestra que se parece al termómetro en el presente.

## Sobre las mareas

Salen del modelo marino global de Open-Meteo (variable `sea_level_height_msl`, resolución ~8 km). Las pleamares y bajamares se calculan en el backend buscando máximos y mínimos de la serie horaria. Es una estimación: puede diferir de las tablas oficiales y no sirve para navegar. La respuesta incluye un campo `aviso` con esto.

## Configuración

Variables de entorno configurables en `.env` (ver `.env.example`):

| Variable                  | Qué hace                                                      | Valor por defecto                                      |
|---------------------------|---------------------------------------------------------------|--------------------------------------------------------|
| `REDIS_URL`               | Conexión a Redis (caché, locks, precisión, rate limit)        | `redis://localhost:6379/0`                             |
| `CORS_ORIGINS`            | Orígenes permitidos, separados por comas                      | `http://localhost:5173`                                |
| `CACHE_TTL_CURRENT`       | Frescura del clima actual (segundos)                          | `600`                                                  |
| `CACHE_TTL_FORECAST`      | Frescura del pronóstico (segundos)                            | `3600`                                                 |
| `CACHE_TTL_MODELS`        | Frescura de la comparación de modelos (segundos)              | `21600`                                                |
| `CACHE_TTL_TIDES`         | Frescura de las mareas (segundos)                             | `21600`                                                |
| `CACHE_TTL_OBSERVATION`   | Frescura de la observación METAR (segundos)                   | `600`                                                  |
| `CACHE_STALE_EXTRA`       | Retención extra del dato viejo para `stale` (segundos)        | `86400`                                                |
| `HTTP_TIMEOUT`            | Timeout por request a los proveedores (segundos)              | `8`                                                    |
| `HTTP_RETRIES`            | Reintentos ante 5xx o fallos de red (un 429 no reintenta)     | `3`                                                    |
| `HTTP_RETRY_BACKOFF`      | Backoff base exponencial entre reintentos (segundos)          | `0.5`                                                  |
| `WEATHER_MODELS`          | Modelos comparados en `/models` (mínimo 2, por comas)         | `ecmwf_ifs025,gfs_global,icon_global,gem_global`       |
| `METAR_URL`               | Endpoint METAR decodificado; debe contener `{station}`        | `https://tgftp.nws.noaa.gov/.../decoded/{station}.TXT` |
| `OBSERVATION_MAX_AGE_MIN` | Antigüedad máxima aceptable de la observación (min)           | `180`                                                  |
| `RATE_LIMIT_STORAGE_URI`  | Storage del límite de peticiones; vacío = memoria por proceso | —                                                      |
| `ACCURACY_SAMPLER_TOKEN`  | Bearer token del workflow que registra muestras de precisión | — (muestreo deshabilitado)                              |

Los TTL pueden ser cero para desactivar la frescura del caché, pero no negativos. `RATE_LIMIT_STORAGE_URI` con una URL `redis://` comparte el límite entre todos los workers (en Render se setea solo desde la Key Value).

## Tests

```bash
cd backend
pip install -r requirements-dev.txt
pytest

cd ../frontend
npm ci
npm test
npm run build
npm run test:e2e
```

Los tests del backend usan `fakeredis` y clientes simulados. Las pruebas Vitest verifican utilidades y componentes aislados; Playwright prueba el flujo principal con respuestas API simuladas. Ninguna suite necesita Docker ni acceso a proveedores externos.

El workflow de CI ejecuta `pytest -q` (incluye validación del catálogo geográfico y límites de solicitudes), `npm test` y `npm run test:e2e`; los nuevos casos se incorporan a esos comandos.

## Publicar

### Render (plan gratis)

`render.yaml` es un blueprint listo para usar:

1. Subí el repo a GitHub.
2. En Render: **New → Blueprint** y elegí el repo. Detecta 2 servicios: un web service único (nginx + Flask en el mismo contenedor) y la Key Value de Redis.
3. Generá un token (por ejemplo, `openssl rand -hex 32`) y configura el mismo valor como `ACCURACY_SAMPLER_TOKEN` en el entorno de Render y como secreto homónimo del repositorio de GitHub.
4. Esperá el deploy (~5-10 min la primera vez) y entrá a `https://clima-comarca.onrender.com`.

Se usa la variante de **contenedor único** (el `Dockerfile` de la raíz: nginx + gunicorn adentro, `/api` por `127.0.0.1`): un solo servicio free entra en las 750 horas mensuales del plan gratis, dos servicios despiertos no. Además hay un solo "despertar" en vez de la espera encadenada frontend→backend, y el frontend reintenta automáticamente durante ~2.5 minutos mientras tanto.

**Mantenerlo despierto (opcional)**: el repo incluye `.github/workflows/keepalive.yml`, que hace un ping cada 5 minutos a `https://clima-comarca.onrender.com/api/v1/health` desde GitHub Actions, sin configurar nada. Ese endpoint solo hace ping a Redis, así que no gasta cuota de los proveedores. Requisito: tiene que ser el único servicio free del workspace, o las horas no alcanzan.

- Los cron de GitHub son best-effort: bajo carga pueden demorarse más de los 15 minutos que Render tolera antes de dormir. En un repo público sin actividad por 60 días, GitHub desactiva los workflows programados (se rehabilitan con un commit o a mano).
- Si se necesita garantía, usar UptimeRobot o cron-job.org. Ojo: no apuntar a `/robots.txt`, porque Render lo intercepta y nunca despierta el servicio.
- La [AUP de Render](https://render.com/legal/acceptable-use) prohíbe "bypass restrictions" y no dice explícitamente si un ping de keep-alive cuenta: es zona gris. Si el proyecto crece, lo correcto es un plan pago.

### VPS u otro host con Docker

```bash
docker compose -f docker-compose.prod.yml --env-file .env up -d --build
```

`docker-compose.prod.yml` despliega la variante **multi-contenedor** (frontend nginx + backend Flask + Redis como servicios separados), pensada para VPS propios o plataformas que despliegan cada servicio por separado. No expone Redis ni el backend al exterior: solo nginx queda en el puerto 80 y reenvía `/api` al backend por la red interna. Los servicios reinician solos y Redis guarda sus datos en un volumen.

Para un VPS también se puede usar la imagen de contenedor único:

```bash
docker build -t clima-comarca . && docker run -p 8080:8080 --env-file .env clima-comarca
```

## Limitaciones conocidas

- **Plan gratis de Render**:
  - El sitio duerme tras 15 minutos sin tráfico. Normalmente está despierto gracias al ping automático; si ese ping falla, el primer request puede tardar hasta ~1 minuto (medido: 12–14 s en 4 muestras; Render documenta hasta ~1 minuto).
  - La Key Value gratuita guarda los datos solo en memoria: se pierden en cada reinicio de la instancia, que Render puede hacer en cualquier momento. El caché se regenera solo, pero el historial de precisión puede volver a empezar de cero sin aviso.
- **Keep-awake opcional**: depende de un servicio externo y de sus cron (ver [Publicar](#render-plan-gratis)). Es comodidad, no garantía.
- **Precisión**: mide la temperatura actual vs. METAR, no el pronóstico con anticipación. Si el cron `accuracy-sampler` falla o el repo queda 60 días sin actividad, el historial deja de crecer hasta que vuelva a correr.
- **Muestreo de precisión**: depende del workflow de GitHub Actions y de que el mismo secreto `ACCURACY_SAMPLER_TOKEN` esté configurado en GitHub y Render. `GET /accuracy` es de solo lectura; el endpoint de muestreo rechaza requests sin autenticación.
- **Mareas**: estimación del modelo marino global (~8 km), no tablas oficiales; en comparaciones puntuales los horarios difirieron en alrededor de una hora y las alturas no coinciden con las tablas. No sirve para navegar.
- **Respaldo MET Norway**: sin ráfagas, sin comparación de modelos y con probabilidad de lluvia estimada; el pie de página avisa cuándo está activo.
- **Comparación de modelos**: depende de Open-Meteo. Si el proveedor limita las consultas y no hay un resultado anterior en caché, la comparación informa que está temporalmente no disponible; el clima y el pronóstico siguen funcionando.
- **Rate limit**: 120 req/min por IP; si se supera, la API responde 429 y el frontend muestra el error hasta que se libera la ventana.

## Fuentes de datos

- [Open-Meteo](https://open-meteo.com/): pronóstico, comparación de modelos y mareas (gratuita, sin API key).
- [MET Norway](https://api.met.no/): proveedor de respaldo para clima actual y pronóstico (gratuita; pide User-Agent identificable, que el cliente envía).
- [NOAA](https://tgftp.nws.noaa.gov/): observaciones METAR de la estación SAVV (Viedma), servidas desde el servidor de datos del National Weather Service.

Condiciones de uso verificadas en noviembre de 2026 (cada servicio puede cambiarlas):

- **[Open-Meteo](https://open-meteo.com/en/terms)**: datos CC BY 4.0, exige atribución con enlace visible ("Weather data by Open-Meteo.com"). La API gratuita es solo para uso no comercial y limita a ~10.000 llamadas/día, 5.000/hora y 600/minuto por IP; de ahí el caché y el respaldo del diseño.
- **[MET Norway](https://api.met.no/doc/TermsOfService)**: también CC BY 4.0 y exige un User-Agent identificable (el cliente envía `clima-comarca/1.0` con el enlace al repo), tope de ~20 req/s y coordenadas truncadas a 4 decimales; ambas reglas ya están implementadas.
- **[NOAA/NWS](https://www.weather.gov/disclaimer/)**: dominio público, sin atribución obligatoria (basta no presentarlo como propio ni insinuar afiliación); la app la incluye igual.

## Licencia

El código es [MIT](LICENSE) (Copyright (c) 2026 Leandro Hidalgo). Ojo: la licencia CC BY 4.0 que se menciona en "Fuentes de datos" aplica a los **datos** de los proveedores, no al código de este proyecto.
