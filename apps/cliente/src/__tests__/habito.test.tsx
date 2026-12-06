/// <reference types="jest" />
import { act, fireEvent, renderRouter, waitFor } from 'expo-router/testing-library';
import { Text } from 'react-native';

import Notificacoes from '@/app/notificacoes';
import { OsTeusPratos } from '@/components/OsTeusPratos';
import { alterarPreferenciasNotificacao, apagarPratoGuardado, lerPreferenciasNotificacao, meusPratosGuardados } from '@/lib/api';

jest.mock('@/lib/api', () => ({
  lerPreferenciasNotificacao: jest.fn(),
  alterarPreferenciasNotificacao: jest.fn().mockResolvedValue(undefined),
  meusPratosGuardados: jest.fn(),
  apagarPratoGuardado: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/lib/sessao', () => ({
  useSessao: () => ({ carregado: true, ligada: () => true, perfil: { cliente_id: 'c1' } }),
}));

beforeEach(() => jest.clearAllMocks());

test('lembrete do almoço: escolhe a hora (de meia em meia hora, antes do almoço)', async () => {
  (lerPreferenciasNotificacao as jest.Mock).mockResolvedValue({ lembrete_almoco: true, destaques: true, lembrete_hora: null });
  const ecra = renderRouter({ notificacoes: Notificacoes }, { initialUrl: '/notificacoes' });
  await waitFor(() => expect(ecra.getByText('Lembra-me às')).toBeTruthy());
  await act(async () => {
    fireEvent.press(ecra.getByText('12:30'));
  });
  expect(alterarPreferenciasNotificacao).toHaveBeenCalledWith('c1', { lembrete_hora: '12:30' });
});

test('lembrete desligado (ou servidor antigo sem a hora): não pergunta a hora', async () => {
  (lerPreferenciasNotificacao as jest.Mock).mockResolvedValue({ lembrete_almoco: true, destaques: true });
  const ecra = renderRouter({ notificacoes: Notificacoes }, { initialUrl: '/notificacoes' });
  await waitFor(() => expect(ecra.getByText('Lembrete do almoço')).toBeTruthy());
  expect(ecra.queryByText('Lembra-me às')).toBeNull();
});

const prato = (id: string, nome: string, disponivel = true) => ({
  id, cardapio_id: 'm', nome, prato: 'Prato da casa', foto_url: null, cozinha_id: 'k', disponivel, opcoes: [], tirados: [],
});

test('os teus pratos: só os que se podem pedir hoje; o ✕ apaga', async () => {
  (meusPratosGuardados as jest.Mock).mockResolvedValue([prato('g1', 'O meu de sexta'), prato('g2', 'Esgotado hoje', false)]);
  const ecra = renderRouter(
    { inicio: () => <OsTeusPratos />, 'montar/[id]': () => <Text>Balcão</Text> },
    { initialUrl: '/inicio' },
  );
  await waitFor(() => expect(ecra.getByText('O meu de sexta')).toBeTruthy());
  expect(ecra.queryByText('Esgotado hoje')).toBeNull();
  fireEvent.press(ecra.getByLabelText('Apagar O meu de sexta'));
  expect(apagarPratoGuardado).toHaveBeenCalledWith('g1');
  expect(ecra.queryByText('⭐ Os teus pratos')).toBeNull();
});

test('os teus pratos: sem pratos (ou sem servidor) a secção não aparece', async () => {
  (meusPratosGuardados as jest.Mock).mockRejectedValue(new Error('rede'));
  const ecra = renderRouter({ inicio: () => <OsTeusPratos /> }, { initialUrl: '/inicio' });
  await act(async () => undefined);
  expect(ecra.queryByText('⭐ Os teus pratos')).toBeNull();
});
