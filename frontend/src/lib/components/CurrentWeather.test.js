import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import CurrentWeather from './CurrentWeather.svelte';

describe('CurrentWeather', () => {
  it('shows the main weather values', () => {
    render(CurrentWeather, {
      data: {
        temp: 21,
        sensacion: 20,
        viento_dir: 90,
        viento_kmh: 14,
        rafaga_kmh: 28,
        humedad: 63,
        descripcion: 'Mayormente despejado',
        hora: '2026-12-26T14:35',
        stale: false,
      },
    });

    expect(screen.getByText('Mayormente despejado')).toBeInTheDocument();
    expect(screen.getByText('E a 14 km/h')).toBeInTheDocument();
    expect(screen.getByText('63 %')).toBeInTheDocument();
  });

  it('shows stale-data feedback', () => {
    render(CurrentWeather, {
      data: {
        temp: 21,
        sensacion: 20,
        viento_dir: 90,
        viento_kmh: 14,
        humedad: 63,
        descripcion: 'Despejado',
        hora: null,
        stale: true,
      },
    });

    expect(
      screen.getByText('No se pudo actualizar. Estos datos son de la última consulta exitosa.'),
    ).toBeInTheDocument();
  });
});
