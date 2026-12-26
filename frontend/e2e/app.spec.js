import { test, expect } from '@playwright/test';

const locations = [
  { slug: 'viedma', nombre: 'Viedma', lat: -40.8135, lon: -62.9967, tipo: 'ciudad', estacion: 'SAVV' },
  { slug: 'el-condor', nombre: 'El Cóndor', lat: -41.0617, lon: -62.8183, tipo: 'playa' },
];

const weather = {
  localidad: 'Viedma',
  temp: 21,
  sensacion: 20,
  humedad: 63,
  viento_kmh: 14,
  viento_dir: 90,
  codigo: 1,
  descripcion: 'Mayormente despejado',
  hora: '2026-12-26T14:35',
  fuente: 'open-meteo',
  stale: false,
};

const forecast = {
  localidad: 'Viedma',
  dias: [
    {
      fecha: '2026-12-26',
      max: 24,
      min: 16,
      lluvia_mm: 0,
      prob_lluvia: 10,
      viento_max_kmh: 20,
      rafaga_max_kmh: 32,
      amanecer: '2026-12-26T05:59',
      atardecer: '2026-12-26T20:10',
      codigo: 1,
      descripcion: 'Despejado',
    },
  ],
  horas: [],
  fuente: 'open-meteo',
  stale: false,
};

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    let body = {};

    if (path.endsWith('/locations/nearest')) body = locations[0];
    else if (path.endsWith('/locations')) body = locations;
    else if (path.includes('/weather/')) body = weather;
    else if (path.includes('/forecast/')) body = forecast;
    else if (path.includes('/models/')) body = { localidad: 'Viedma', modelos: [], fuente: 'open-meteo' };
    else if (path.includes('/observation/')) body = { estacion: 'SAVV', temp: 20 };
    else if (path.includes('/accuracy/')) body = { localidad: 'Viedma', muestras: 0 };
    else if (path.includes('/tides/')) body = { localidad: 'El Cóndor', pleamares: [], bajamares: [], serie: [], stale: false };

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  });
});

test('loads the initial location and can change it', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Viedma' })).toBeVisible();
  await expect(page.getByText('Mayormente despejado')).toBeVisible();

  await page.getByRole('button', { name: 'El Cóndor' }).click();

  await expect(page).toHaveURL(/#el-condor$/);
  await expect(page.getByRole('heading', { name: 'El Cóndor' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mareas' })).toBeVisible();
});

test('selects the nearest location through the backend API', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -40.8135, longitude: -62.9967 });
  await page.goto('/');

  await page.getByRole('button', { name: 'Elegir localidad más cercana' }).click();

  await expect(page.getByRole('heading', { name: 'Viedma' })).toBeVisible();
});

test('shows provider error and retry action', async ({ page }) => {
  await page.route('**/api/v1/weather/viedma', async (route) => {
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'No se pudo obtener el clima por ahora' }),
    });
  });

  await page.goto('/');

  await expect(page.getByRole('alert')).toContainText('No se pudo obtener el clima');
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
});

test('loads model comparison on demand and retries only that request', async ({ page }) => {
  let modelsRequests = 0;
  let weatherRequests = 0;
  let forecastRequests = 0;
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path === '/api/v1/models/viedma') modelsRequests += 1;
    if (path === '/api/v1/weather/viedma') weatherRequests += 1;
    if (path === '/api/v1/forecast/viedma') forecastRequests += 1;
  });
  await page.route('**/api/v1/models/viedma', async (route) => {
    await route.fulfill({
      status: 429,
      contentType: 'application/json',
      headers: { 'Retry-After': '120' },
      body: JSON.stringify({
        code: 'provider_rate_limited',
        error: 'El proveedor está limitando temporalmente las consultas',
      }),
    });
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Viedma' })).toBeVisible();
  expect(modelsRequests).toBe(0);

  await page.getByRole('button', { name: 'Comparar modelos' }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Open-Meteo está limitando temporalmente las consultas',
  );
  await expect.poll(() => modelsRequests).toBe(1);
  await page.getByRole('button', { name: 'Reintentar comparación' }).click();
  await expect.poll(() => modelsRequests).toBe(2);
  expect(weatherRequests).toBe(1);
  expect(forecastRequests).toBe(1);
});

test('labels stale model data with its saved time', async ({ page }) => {
  await page.route('**/api/v1/models/viedma', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        localidad: 'Viedma',
        modelos: [
          { id: 'ecmwf_ifs025', nombre: 'ECMWF' },
          { id: 'gfs_global', nombre: 'GFS (NOAA)' },
        ],
        dias: [{
          fecha: '2026-12-26',
          modelos: [
            { modelo: 'ecmwf_ifs025', max: 24, min: 16 },
            { modelo: 'gfs_global', max: 23, min: 15 },
          ],
        }],
        stale: true,
        actualizado_en: '2026-12-26T15:00:00+00:00',
      }),
    });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Comparar modelos' }).click();

  await expect(page.getByText(/Se muestran datos guardados el/)).toBeVisible();
});
