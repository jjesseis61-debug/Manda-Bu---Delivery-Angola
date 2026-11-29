/// <reference types="jest" />
import { act, fireEvent, renderRouter, waitFor } from 'expo-router/testing-library';
import { Platform } from 'react-native';

import { CartaoLigarAvisos } from '@/components/LigarAvisos';
import { avisoDeTeste, estadoPushWeb, ligarPushWeb } from '@/lib/pushWeb';

jest.mock('@/lib/pushWeb', () => ({ estadoPushWeb: jest.fn(), ligarPushWeb: jest.fn(), avisoDeTeste: jest.fn() }));

const osOriginal = Platform.OS;
beforeAll(() => Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true }));
afterAll(() => Object.defineProperty(Platform, 'OS', { value: osOriginal, configurable: true }));

const ecra = () => renderRouter({ index: () => <CartaoLigarAvisos contexto="pedido" /> }, { initialUrl: '/' });

test('no pedido, com avisos desligados: «Avisa-me quando sair para entrega» e liga com um toque', async () => {
  (estadoPushWeb as jest.Mock).mockResolvedValue('desligado');
  (ligarPushWeb as jest.Mock).mockResolvedValue('ligado');
  const e = ecra();
  await waitFor(() => expect(e.getByText(/Avisa-me quando sair para entrega/)).toBeTruthy());
  (estadoPushWeb as jest.Mock).mockResolvedValue('ligado');
  await act(async () => {
    fireEvent.press(e.getByText('Ligar avisos'));
  });
  expect(ligarPushWeb).toHaveBeenCalled();
  expect(avisoDeTeste).toHaveBeenCalled(); // recompensa imediata: o aviso de teste chega logo
  await waitFor(() => expect(e.queryByText(/Avisa-me quando sair/)).toBeNull());
});

test('bloqueado: explica como voltar a permitir', async () => {
  (estadoPushWeb as jest.Mock).mockResolvedValue('bloqueado');
  const e = ecra();
  await waitFor(() => expect(e.getByText(/estão bloqueados neste navegador/)).toBeTruthy());
  expect(e.getByText(/Notificações/)).toBeTruthy();
  expect(e.queryByText('Ligar avisos')).toBeNull();
});

test('iPhone sem a app no ecrã principal: primeiro o «Adicionar ao ecrã principal»', async () => {
  (estadoPushWeb as jest.Mock).mockResolvedValue('instalar_no_iphone');
  const e = ecra();
  await waitFor(() => expect(e.getByText(/Adicionar ao ecrã principal/)).toBeTruthy());
});

test('já ligados: não mostra nada', async () => {
  (estadoPushWeb as jest.Mock).mockResolvedValue('ligado');
  const e = ecra();
  await waitFor(() => expect(estadoPushWeb).toHaveBeenCalled());
  expect(e.queryByText(/Avisa-me/)).toBeNull();
});

test('logo a seguir a instalar: «Último passo», com «Agora não»', async () => {
  (estadoPushWeb as jest.Mock).mockResolvedValue('desligado');
  const fechar = jest.fn();
  const e = renderRouter({ index: () => <CartaoLigarAvisos contexto="instalada" aoFechar={fechar} /> }, { initialUrl: '/' });
  await waitFor(() => expect(e.getByText(/Último passo: liga os avisos/)).toBeTruthy());
  expect(e.getByText(/É grátis/)).toBeTruthy();
  await act(async () => {
    fireEvent.press(e.getByText('Agora não'));
  });
  expect(fechar).toHaveBeenCalled();
});
