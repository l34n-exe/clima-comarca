<script>
  import { getNearestLocation } from '../api/client.js';

  let { locations, selectedSlug, onselect } = $props();
  let query = $state('');
  let locating = $state(false);
  let locationError = $state('');

  const norm = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  let matches = $derived(locations.filter((l) => norm(l.nombre).includes(norm(query))));

  async function selectNearest() {
    locationError = '';
    if (!navigator.geolocation) {
      locationError = 'Este navegador no permite obtener tu ubicación.';
      return;
    }

    locating = true;
    try {
      const position = await new Promise((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          maximumAge: 300000,
          timeout: 10000,
        }),
      );
      const { latitude, longitude } = position.coords;
      const nearest = await getNearestLocation(latitude, longitude);
      onselect(nearest);
    } catch (error) {
      locationError = error.code === 1
        ? 'No se autorizó el acceso a la ubicación.'
        : error.code === 3
          ? 'La ubicación tardó demasiado. Intentá nuevamente.'
          : error.code
            ? 'No se pudo determinar tu ubicación.'
            : error.message || 'No se pudo determinar la localidad más cercana.';
    } finally {
      locating = false;
    }
  }
</script>

<div class="search">
  <label for="q">Buscar ciudad o playa</label>
  <input id="q" type="search" bind:value={query} placeholder="Viedma, El Cóndor…" autocomplete="off" />
  <ul>
    {#each matches as loc (loc.slug)}
      <li>
        <button type="button" class:active={loc.slug === selectedSlug}
          aria-pressed={loc.slug === selectedSlug} onclick={() => onselect(loc)}>
          {loc.nombre}
        </button>
      </li>
    {/each}
  </ul>
  {#if locations.length > 0 && norm(query) !== '' && matches.length === 0}
    <p class="none">No hay resultados para “{query}”. Probá con otro nombre.</p>
  {/if}
  <button
    class="nearby"
    type="button"
    onclick={selectNearest}
    disabled={locating || locations.length === 0}
  >
    {locating ? 'Buscando ubicación…' : 'Elegir localidad más cercana'}
  </button>
  {#if locationError}
    <p class="geo-error" role="alert">{locationError}</p>
  {/if}
</div>
