<script>
  import { num, compass } from "../utils/format.js";
  let { weather, tides, forecast, stale } = $props();
  const timeOf = (value) => value ? String(value).slice(11, 16) : "Sin datos";
  let uv = $derived(forecast?.dias?.[0]?.uv_index_max);
</script>

<div class="beach-info">
  <div><span>Viento</span><strong>{weather ? `${compass(weather.viento_dir)} · ${num(weather.viento_kmh, 0)} km/h` : "Sin datos"}</strong></div>
  <div><span>Oleaje</span><strong>{tides?.oleaje?.altura_m != null ? `${num(tides.oleaje.altura_m, 1)} m` : "Sin datos"}{#if tides?.oleaje?.direccion_deg != null} · {compass(tides.oleaje.direccion_deg)}{/if}</strong></div>
  <div><span>UV máximo</span><strong>{uv != null ? num(uv, 1) : "Sin datos"}</strong></div>
  <div><span>Visibilidad</span><strong>{weather?.visibility_km != null ? `${num(weather.visibility_km, 1)} km` : "Sin datos"}</strong></div>
  <div><span>Amanecer / puesta</span><strong>{timeOf(forecast?.dias?.[0]?.amanecer)} / {timeOf(forecast?.dias?.[0]?.atardecer)}</strong></div>
  <div><span>Estado del dato</span><strong>{stale ? "Desactualizado" : "Actualizado"}</strong></div>
</div>

<style>
  .beach-info { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 0.65rem; margin-bottom: 1rem; }
  .beach-info div { display: grid; border-top: 1px solid var(--line); padding-top: 0.5rem; }
  .beach-info span { color: var(--muted); font-size: 0.82rem; }
  .beach-info strong { margin-top: 0.15rem; }
</style>
