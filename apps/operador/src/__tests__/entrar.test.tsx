/// <reference types="jest" />
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, renderRouter, waitFor } from 'expo-router/testing-library';
import { Text } from 'react-native';

import Entrar from '@/app/entrar';
import { marcarSaida, numeroComEspacos, numeroLocal } from '@/lib/entrada';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
const mockOtp = jest.fn(async (..._a: unknown[]) => ({ error: null }));
const mockVerificar = jest.fn(async (..._a: unknown[]) => ({ error: null }));
jest.mock('@/lib/supabase', () => ({
  supabase: { auth: { signInWithOtp: (...a: unknown[]) => mockOtp(...a), verifyOtp: (...a: unknown[]) => mockVerificar(...a) } },
}));

const rotas = { entrar: Entrar, index: () => <Text>Painel</Text> };

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

test('número: só os 9 dígitos, com espaços; o +244 colado sai', () => {
  expect(numeroLocal('+244 923 456 789')).toBe('923456789');
  expect(numeroComEspacos('923456789')).toBe('923 456 789');
  expect(numeroComEspacos('9234')).toBe('923 4');
});

test('1.ª entrada: +244 fixo, explica o número e lembra-o depois de entrar', async () => {
  const ecra = renderRouter(rotas, { initialUrl: '/entrar' });
  await act(async () => undefined);
  expect(ecra.getByText('🇦🇴 +244')).toBeTruthy();
  expect(ecra.getByText('Usa o número que a tua cozinha registou.')).toBeTruthy();
  expect(ecra.queryByText('A tua sessão terminou')).toBeNull();
  fireEvent.changeText(ecra.getByLabelText('Telefone'), '923456789');
  await act(async () => {
    fireEvent.press(ecra.getByText('Receber código'));
  });
  expect(mockOtp).toHaveBeenCalledWith({ phone: '+244923456789' });
  fireEvent.changeText(ecra.getByLabelText('Código do SMS'), '123456');
  await act(async () => {
    fireEvent.press(ecra.getByText('Entrar'));
  });
  expect(ecra.getByText('Painel')).toBeTruthy();
  expect(JSON.parse((await AsyncStorage.getItem('mb_operador_entrada')) as string)).toEqual({ numero: '923456789', saiu: false });
});

test('sessão terminou sem sair: explica porquê e traz o número preenchido', async () => {
  await AsyncStorage.setItem('mb_operador_entrada', JSON.stringify({ numero: '923456789', saiu: false }));
  const ecra = renderRouter(rotas, { initialUrl: '/entrar' });
  await waitFor(() => expect(ecra.getByText('A tua sessão terminou')).toBeTruthy());
  expect(ecra.getByLabelText('Telefone').props.value).toBe('923 456 789');
  fireEvent.press(ecra.getByText('Usar outro número'));
  expect(ecra.getByLabelText('Telefone').props.value).toBe('');
  expect(ecra.queryByText('A tua sessão terminou')).toBeNull();
});

test('saiu de propósito: o número vem preenchido, sem o aviso', async () => {
  await AsyncStorage.setItem('mb_operador_entrada', JSON.stringify({ numero: '923456789', saiu: false }));
  await marcarSaida();
  const ecra = renderRouter(rotas, { initialUrl: '/entrar' });
  await waitFor(() => expect(ecra.getByLabelText('Telefone').props.value).toBe('923 456 789'));
  expect(ecra.queryByText('A tua sessão terminou')).toBeNull();
  expect(ecra.getByText('O mesmo número que a tua cozinha registou.')).toBeTruthy();
});
