import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api/client.js';
import SearchBar from './SearchBar.svelte';

const locations = [
  { slug: 'viedma', nombre: 'Viedma', lat: -40.8135, lon: -62.9967, tipo: 'ciudad' },
  { slug: 'el-condor', nombre: 'El Cóndor', lat: -41.0617, lon: -62.8183, tipo: 'playa' },
];

describe('SearchBar', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('filters locations and selects a matching place', async () => {
    const onselect = vi.fn();
    const user = userEvent.setup();
    render(SearchBar, { locations, selectedSlug: 'viedma', onselect });

    await user.type(screen.getByRole('searchbox'), 'condor');
    await user.click(screen.getByRole('button', { name: 'El Cóndor' }));

    expect(onselect).toHaveBeenCalledWith(locations[1]);
  });

  it('shows a message when no location matches', async () => {
    const user = userEvent.setup();
    render(SearchBar, { locations, selectedSlug: 'viedma', onselect: vi.fn() });

    await user.type(screen.getByRole('searchbox'), 'Bahía inexistente');

    expect(screen.getByText(/No hay resultados/)).toBeInTheDocument();
  });

  it('sends browser coordinates to the backend to select the nearest place', async () => {
    const onselect = vi.fn();
    vi.spyOn(api, 'getNearestLocation').mockResolvedValue(locations[1]);
    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: (resolve) =>
          resolve({ coords: { latitude: -41.06, longitude: -62.82 } }),
      },
    });
    const user = userEvent.setup();
    render(SearchBar, { locations, selectedSlug: 'viedma', onselect });

    await user.click(screen.getByRole('button', { name: 'Elegir localidad más cercana' }));

    expect(api.getNearestLocation).toHaveBeenCalledWith(-41.06, -62.82);
    expect(onselect).toHaveBeenCalledWith(locations[1]);
  });

  it('shows errors from the nearest-location API', async () => {
    vi.spyOn(api, 'getNearestLocation').mockRejectedValue(new Error('Coordenadas inválidas'));
    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: (resolve) =>
          resolve({ coords: { latitude: -41.06, longitude: -62.82 } }),
      },
    });
    const user = userEvent.setup();
    render(SearchBar, { locations, selectedSlug: 'viedma', onselect: vi.fn() });

    await user.click(screen.getByRole('button', { name: 'Elegir localidad más cercana' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Coordenadas inválidas');
  });
});
