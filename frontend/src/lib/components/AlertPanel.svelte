<script>
  import { onMount } from "svelte";
  import { num } from "../utils/format.js";

  let { weather, forecast, tides } = $props();
  const STORAGE_KEY = "clima-comarca:alerts";
  let wind = $state(40);
  let rain = $state(5);
  let wave = $state(1.5);
  let tide = $state(1.5);
  let enabled = $state(true);

  onMount(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved) {
        wind = Number(saved.wind) || wind;
        rain = Number(saved.rain) || rain;
        wave = Number(saved.wave) || wave;
        tide = Number(saved.tide) || tide;
        enabled = saved.enabled !== false;
      }
    } catch {}
  });

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ wind, rain, wave, tide, enabled }));
    } catch {}
  }

  let alerts = $derived.by(() => {
    if (!enabled) return [];
    const items = [];
    const gust = weather?.rafaga_kmh ?? weather?.viento_kmh ?? 0;
    if (gust >= wind) items.push(`Ráfagas o viento sostenido de ${num(gust, 0)} km/h`);
    const nextRain = forecast?.horas?.find((hour) => Number(hour.lluvia_mm) >= rain || Number(hour.prob_lluvia) >= 70);
    if (nextRain) items.push(`Precipitación próxima: ${num(nextRain.lluvia_mm, 1)} mm · ${num(nextRain.prob_lluvia, 0)} %`);
    if (tides?.oleaje?.altura_m != null && tides.oleaje.altura_m >= wave)
      items.push(`Oleaje previsto de ${num(tides.oleaje.altura_m, 1)} m`);
    const highTide = tides?.mareas?.find((item) => item.tipo === "pleamar");
    if (highTide?.altura_m != null && highTide.altura_m >= tide)
      items.push(`Pleamar alta: ${num(highTide.altura_m, 1)} m`);
    return items;
  });
</script>

<section class="alerts" aria-labelledby="alerts-title">
  <h2 id="alerts-title">Alertas regionales</h2>
  <label class="toggle"><input type="checkbox" bind:checked={enabled} onchange={save} /> Activar avisos en esta página</label>
  <div class="thresholds">
    <label>Viento km/h <input type="number" min="10" max="150" bind:value={wind} onchange={save} /></label>
    <label>Lluvia mm/h <input type="number" min="1" max="100" step="0.5" bind:value={rain} onchange={save} /></label>
    <label>Oleaje m <input type="number" min="0.5" max="10" step="0.1" bind:value={wave} onchange={save} /></label>
    <label>Pleamar m <input type="number" min="0" max="5" step="0.1" bind:value={tide} onchange={save} /></label>
  </div>
  {#if alerts.length}
    <div class="warnings" role="status">
      {#each alerts as alert}<p>{alert}</p>{/each}
    </div>
  {:else}
    <p class="note">No hay umbrales superados ahora.</p>
  {/if}
</section>

<style>
  .alerts { border: 1px solid var(--line); border-radius: 10px; padding: 1rem; margin-top: 1.25rem; }
  .alerts h2 { font-size: 1.25rem; margin-bottom: 0.75rem; }
  .toggle { display: inline-flex; gap: 0.5rem; align-items: center; }
  .thresholds { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 0.75rem; margin-top: 0.75rem; }
  .thresholds label { display: grid; gap: 0.25rem; font-size: 0.85rem; color: var(--muted); }
  .thresholds input { width: 100%; font: inherit; color: var(--ink); background: var(--bg); border: 1px solid var(--line); border-radius: 5px; padding: 0.4rem; }
  .warnings { margin-top: 0.75rem; border-left: 4px solid #c47a00; padding-left: 0.75rem; }
  .warnings p { margin: 0.2rem 0; font-weight: 700; }
</style>
