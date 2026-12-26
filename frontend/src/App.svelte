<script>
  import { onMount } from "svelte";
  import {
    getLocations,
    getWeather,
    getForecast,
    getTides,
    getModels,
    getObservation,
    getAccuracy,
    onRetry,
  } from "./lib/api/client.js";
  import CurrentWeather from "./lib/components/CurrentWeather.svelte";
  import ForecastList from "./lib/components/ForecastList.svelte";
  import ModelSpread from "./lib/components/ModelSpread.svelte";
  import Observation from "./lib/components/Observation.svelte";
  import Accuracy from "./lib/components/Accuracy.svelte";
  import SearchBar from "./lib/components/SearchBar.svelte";
  import Hero from "./lib/components/Hero.svelte";
  import AlertPanel from "./lib/components/AlertPanel.svelte";
  import BeachInfo from "./lib/components/BeachInfo.svelte";
  // El gráfico de mareas (LayerChart) pesa mucho: se descarga recién
  // cuando se elige una playa, no al abrir la página
  const loadTideChart = () => import("./lib/components/TideChart.svelte");
  const loadHourlyForecast = () => import("./lib/components/HourlyForecast.svelte");

  let locations = $state([]);
  let locationsLoaded = $state(false);
  let selected = $state(null);
  let weather = $state(null);
  let forecast = $state(null);
  let tides = $state(null);
  let models = $state(null);
  let observation = $state(null);
  let accuracy = $state(null);
  let errors = $state({});
  let loading = $state(false);
  let modelsLoading = $state(false);
  let loadError = $state("");
  let reintentando = $state(false);
  let reintento = $state(0);
  let requestId = 0;
  let popstateHandler;
  const STORAGE_KEY = "clima-comarca:location";

  function remember(slug) {
    try {
      localStorage.setItem(STORAGE_KEY, slug);
    } catch {
      // Sin almacenamiento disponible (modo privado, etc.)
    }
  }

  $effect(() => {
    document.title = selected
      ? `Clima en ${selected.nombre} · Comarca Weather`
      : "Comarca Weather";
  });

  const FUENTES = {
    "open-meteo": "Open-Meteo",
    "met-norway": "MET Norway (respaldo)",
  };
  let fuenteTexto = $derived.by(() => {
    const names = [weather?.fuente, forecast?.fuente]
      .map((f) => FUENTES[f])
      .filter(Boolean);
    return [...new Set(names)].join(" / ");
  });

  const value = (r) => (r.status === "fulfilled" ? r.value : null);
  const failure = (r) => (r.status === "rejected" ? r.reason.message : "");

  async function select(location) {
    selected = location;
    if (location) remember(location.slug);
    const id = ++requestId;
    weather = null;
    forecast = null;
    tides = null;
    models = null;
    observation = null;
    accuracy = null;
    errors = {};
    modelsLoading = false;
    if (!location) {
      loading = false;
      return;
    }
    loading = true;
    // Se empieza a descargar el gráfico en paralelo con los datos, así está
    // listo cuando llegan. Si falla, el bloque {#await} de abajo lo informa.
    if (location.tipo === "playa") loadTideChart().catch(() => {});
    const [w, f, t, ob, ac] = await Promise.allSettled([
      getWeather(location.slug),
      getForecast(location.slug),
      location.tipo === "playa"
        ? getTides(location.slug)
        : Promise.resolve(null),
      location.observacion
        ? getObservation(location.slug)
        : Promise.resolve(null),
      location.observacion
        ? getAccuracy(location.slug)
        : Promise.resolve(null),
    ]);
    if (id !== requestId) return; // llegó tarde: ya se eligió otra localidad
    weather = value(w);
    forecast = value(f);
    tides = value(t);
    observation = value(ob);
    accuracy = value(ac);
    errors = {
      weather: failure(w),
      forecast: failure(f),
      tides: failure(t),
      observation: failure(ob),
      accuracy: failure(ac),
    };
    loading = false;
    reintentando = false;
  }

  async function loadModels(location) {
    if (!location || modelsLoading) return;
    const id = requestId;
    modelsLoading = true;
    errors = { ...errors, models: "" };
    try {
      const result = await getModels(location.slug);
      if (id === requestId) models = result;
    } catch (e) {
      if (id === requestId) {
        errors = {
          ...errors,
          models:
            e.code === "provider_rate_limited"
              ? "Open-Meteo está limitando temporalmente las consultas. La comparación no está disponible; el clima y el pronóstico siguen funcionando. Probá de nuevo en unos minutos."
              : e.message,
        };
      }
    } finally {
      if (id === requestId) modelsLoading = false;
    }
  }

  onRetry((attempt) => {
    reintentando = true;
    reintento = attempt;
  });

  function navigate(location) {
    if (window.location.hash !== `#${location.slug}`) {
      window.history.pushState(null, "", `#${location.slug}`);
    }
    return select(location);
  }

  onMount(() => {
    popstateHandler = () => {
      const location = locations.find(
        (item) => item.slug === window.location.hash.slice(1),
      );
      if (location) select(location);
    };
    window.addEventListener("popstate", popstateHandler);

    return () => window.removeEventListener("popstate", popstateHandler);
  });

  async function boot() {
    loadError = "";
    reintentando = false;
    reintento = 0;
    try {
      locations = await getLocations();
      locationsLoaded = true;
      reintentando = false;
      if (locations.length === 0) return;
      const slug = window.location.hash.slice(1);
      let stored = null;
      try {
        stored = localStorage.getItem(STORAGE_KEY);
      } catch {
        // Sin almacenamiento disponible
      }
      const fromHash = locations.find((location) => location.slug === slug);
      const initial =
        fromHash ??
        locations.find((l) => l.slug === stored) ??
        locations.find((l) => l.slug === "viedma") ??
        locations[0];
      if (!fromHash) {
        window.history.replaceState(null, "", `#${initial.slug}`);
      }
      await select(initial);
    } catch (e) {
      reintentando = false;
      loadError = e.message;
    }
  }

  onMount(boot);
</script>

<header>
  <Hero/>
  <SearchBar {locations} selectedSlug={selected?.slug} onselect={navigate} />
</header>

<main aria-busy={loading}>
  {#if reintentando && !loadError}
    <p class="note" role="status">
      El servidor está despertando, reintentando (intento {reintento})…
    </p>
  {/if}
  {#if loadError}
    <div class="status">
      <p class="error" role="alert">{loadError}</p>
      <p class="note">
        Puede ser que el servidor esté despertando o reiniciándose.
      </p>
      <button type="button" onclick={boot}>Reintentar</button>
    </div>
  {:else if locationsLoaded && locations.length === 0}
    <p class="note" role="status">No hay localidades disponibles.</p>
  {:else if selected}
    <section class="place">
      <h2>{selected.nombre}</h2>
      {#if errors.weather}
        <p class="error" role="alert">{errors.weather}</p>
        <button type="button" onclick={() => select(selected)}
          >Reintentar</button
        >
      {:else if weather}<CurrentWeather data={weather} />
      {:else}
        <div class="skel-card" aria-hidden="true">
          <div class="skel skel-temp"></div>
          <div class="skel-stats">
            {#each [0, 1, 2, 3] as i (i)}
              <div class="skel-stat">
                <div class="skel skel-line"></div>
                <div class="skel skel-line"></div>
              </div>
            {/each}
          </div>
        </div>
        <span class="sr">Cargando el clima…</span>
      {/if}

      {#if observation}
        <Observation data={observation} modelTemp={weather?.temp} />
      {:else if errors.observation}
        <p class="error" role="alert">{errors.observation}</p>
        <button type="button" onclick={() => select(selected)}>Reintentar</button>
      {/if}
      {#if models}
        <ModelSpread data={models} />
      {:else if modelsLoading}
        <p class="note" role="status">Cargando la comparación de modelos…</p>
      {:else if errors.models}
        <p class="error" role="alert">{errors.models}</p>
        <button type="button" onclick={() => loadModels(selected)}>Reintentar comparación</button>
      {:else}
        <button type="button" onclick={() => loadModels(selected)}>Comparar modelos</button>
      {/if}
      <AlertPanel {weather} {forecast} {tides} />
    </section>

    {#if selected.tipo === "playa"}
      <section class="tides">
        <h2>Mareas</h2>
        <BeachInfo {weather} {tides} {forecast} stale={weather?.stale || tides?.stale || forecast?.stale} />
        {#if errors.tides}
          <p class="error" role="alert">{errors.tides}</p>
          <button type="button" onclick={() => select(selected)}
            >Reintentar</button
          >
        {:else if tides}
          {#await loadTideChart()}
            <div class="skel skel-chart" aria-hidden="true"></div>
            <span class="sr">Cargando el gráfico…</span>
          {:then module}
            {@const Chart = module.default}
            <Chart {tides} />
          {:catch}
            <p class="error" role="alert">
              No se pudo cargar el gráfico. Recargá la página para reintentar.
            </p>
            <button type="button" onclick={() => select(selected)}>Reintentar</button>
          {/await}
        {:else}
          <div class="skel skel-chart" aria-hidden="true"></div>
          <span class="sr">Cargando las mareas…</span>
        {/if}
      </section>
    {/if}

    <section class="hourly">
      <h2>Próximas 24 horas</h2>
      {#if errors.forecast}
        <p class="error" role="alert">{errors.forecast}</p>
        <button type="button" onclick={() => select(selected)}>Reintentar</button>
      {:else if forecast}
        {#await loadHourlyForecast()}
          <div class="skel skel-chart skel-chart-sm" aria-hidden="true"></div>
          <div class="skel skel-chart skel-chart-sm" aria-hidden="true"></div>
          <span class="sr">Cargando el gráfico…</span>
        {:then module}
          {@const HourlyForecast = module.default}
          <HourlyForecast hours={forecast.horas} />
        {:catch}
          <p class="error" role="alert">No se pudo cargar el gráfico horario.</p>
          <button type="button" onclick={() => select(selected)}>Reintentar</button>
        {/await}
      {:else}
        <div class="skel skel-chart skel-chart-sm" aria-hidden="true"></div>
        <div class="skel skel-chart skel-chart-sm" aria-hidden="true"></div>
        <span class="sr">Cargando el pronóstico horario…</span>
      {/if}
    </section>

    <section class="forecast">
      <h2>Próximos 7 días</h2>
      {#if errors.forecast}
        <p class="error" role="alert">{errors.forecast}</p>
        <button type="button" onclick={() => select(selected)}
          >Reintentar</button
        >
      {:else if forecast}<ForecastList days={forecast.dias} stale={forecast.stale} />
      {:else}
        <div class="skel-rows" aria-hidden="true">
          {#each [0, 1, 2, 3, 4, 5, 6] as i (i)}
            <div class="skel skel-row"></div>
          {/each}
        </div>
        <span class="sr">Cargando el pronóstico…</span>
      {/if}
    </section>

    {#if selected?.observacion}
      <section class="accuracy-section">
        {#if accuracy}
          <Accuracy data={accuracy} />
        {:else if errors.accuracy}
          <p class="note">No se pudo cargar la precisión del modelo.</p>
        {/if}
      </section>
    {/if}
  {/if}
</main>

<footer class="attribution">
  Datos:
  <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>
  (pronóstico y mareas) ·
  <a href="https://api.met.no/" target="_blank" rel="noopener">MET Norway</a>
  (respaldo) ·
  <a href="https://tgftp.nws.noaa.gov/" target="_blank" rel="noopener">NOAA</a>
  (observaciones METAR)
  {#if selected}
    <br />Fuente actual del pronóstico: {fuenteTexto || "sin datos todavía"}
  {/if}
</footer>
