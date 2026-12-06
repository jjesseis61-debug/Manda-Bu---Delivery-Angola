/// <reference types="jest" />
import { render } from '@testing-library/react-native';
import { act, fireEvent, renderRouter, waitFor } from 'expo-router/testing-library';

import Habito from '@/app/habito';
import { SurpresaDoDia } from '@/components/SurpresaDoDia';
import { definirSurpresa, metricasHabito, surpresaHoje } from '@/lib/api';

jest.mock('@/lib/api', () => ({
  metricasHabito: jest.fn(),
  surpresaHoje: jest.fn(),
  definirSurpresa: jest.fn(),
}));
const mockSessao = { carregado: true, sessao: {}, funcionario: { id: 'f1', cozinhas_equipa: [] }, pode: () => true };
jest.mock('@/lib/sessao', () => ({ useSessao: () => mockSessao }));

beforeEach(() => jest.clearAllMocks());

test('hábito: percentagens semanais, 2.º pedido em 14 dias e a série de 8 semanas', async () => {
  (metricasHabito as jest.Mock).mockResolvedValue({
    semanas: [{ semana: '2026-11-30', activos: 40, dois_mais: 10 }],
    activos_4: 80, semanais_4: 20, seguidas_media: 2.5, primeiros: 50, segundo_14: 15, dias_ate_segundo: 6.4,
  });
  const ecra = renderRouter({ habito: Habito }, { initialUrl: '/habito' });
  await waitFor(() => expect(ecra.getByText('20 · 25%')).toBeTruthy());
  expect(ecra.getByText('15 · 30%')).toBeTruthy();
  expect(ecra.getByText('6')).toBeTruthy();
  expect(ecra.getByText('Semana de 30/11')).toBeTruthy();
  expect(ecra.getByText(/10 com 2\+/)).toBeTruthy();
});

test('surpresa do dia: marca a surpresa e mostra quantas já foram', async () => {
  (surpresaHoje as jest.Mock).mockResolvedValueOnce(null).mockResolvedValue({ descricao: 'Mousse', quantidade: 5, dadas: 2 });
  (definirSurpresa as jest.Mock).mockResolvedValue(undefined);
  const ecra = render(<SurpresaDoDia cozinhaId="k1" />);
  await waitFor(() => expect(ecra.getByText('🎁 Surpresa de hoje')).toBeTruthy());
  fireEvent.changeText(ecra.getByLabelText('O que se oferece (ex.: Mousse de maracujá)'), 'Mousse');
  fireEvent.changeText(ecra.getByLabelText('Quantas hoje'), '5');
  await act(async () => {
    fireEvent.press(ecra.getByText('Guardar a surpresa'));
  });
  expect(definirSurpresa).toHaveBeenCalledWith('k1', 'Mousse', 5);
  await waitFor(() => expect(ecra.getByText('2 de 5 já foram (Mousse)')).toBeTruthy());
  await act(async () => {
    fireEvent.press(ecra.getByText('Acabou por hoje'));
  });
  expect(definirSurpresa).toHaveBeenLastCalledWith('k1', 'Mousse', 0);
});

test('surpresa do dia: sem a funcionalidade no servidor não aparece', async () => {
  (surpresaHoje as jest.Mock).mockRejectedValue(new Error('function does not exist'));
  const ecra = render(<SurpresaDoDia cozinhaId="k1" />);
  await act(async () => {});
  expect(ecra.queryByText('🎁 Surpresa de hoje')).toBeNull();
});
