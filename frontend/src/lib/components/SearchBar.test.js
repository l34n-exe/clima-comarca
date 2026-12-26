import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import SearchBar from './SearchBar.svelte';

const locations = [
  { slug: 'viedma', nombre: 'Viedma', lat: -40.8135, lon: -62.9967, tipo: 'ciudad' },
  { slug: 'el-condor', nombre: 'El Cóndor', lat: -41.0617, lon: -62.8183, tipo: 'playa' },
];

describe('SearchBar', () => {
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
});
