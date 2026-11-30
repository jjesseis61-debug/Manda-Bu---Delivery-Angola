/// <reference types="jest" />
import { Platform } from 'react-native';

import { modoInstalar } from '@/lib/instalar';

const osOriginal = Platform.OS;
beforeAll(() => Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true }));
afterAll(() => Object.defineProperty(Platform, 'OS', { value: osOriginal, configurable: true }));

const g = globalThis as unknown as { window: Record<string, unknown>; navigator: Record<string, unknown> };
const originais = { window: g.window, navigator: g.navigator };
afterAll(() => Object.assign(g, originais));

function simular(ua: string, { standalone = false, convite = false } = {}) {
  g.navigator = { userAgent: ua, maxTouchPoints: /iPhone/.test(ua) ? 5 : 0 };
  g.window = {
    matchMedia: () => ({ matches: standalone }),
    __mbInstalar: convite ? { prompt: jest.fn() } : null,
  };
}

const ANDROID = 'Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const FACEBOOK = `${ANDROID} [FBAN/EMA;FBLC/pt_PT;FBAV/400.0]`;
const COMPUTADOR = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

test('Android com o convite do Chrome pronto: botão Instalar', () => {
  simular(ANDROID, { convite: true });
  expect(modoInstalar()).toBe('botao');
});

test('Android sem convite: explica o menu ⋮', () => {
  simular(ANDROID);
  expect(modoInstalar()).toBe('android_menu');
});

test('iPhone: Partilhar → Adicionar ao ecrã principal', () => {
  simular(IPHONE);
  expect(modoInstalar()).toBe('iphone');
});

test('já instalada (aberta pelo ícone): não convida', () => {
  simular(ANDROID, { standalone: true, convite: true });
  expect(modoInstalar()).toBe('instalada');
});

test('dentro do Facebook: pede para abrir no navegador', () => {
  simular(FACEBOOK, { convite: true });
  expect(modoInstalar()).toBe('dentro_de_app');
});

test('computador sem convite: não incomoda', () => {
  simular(COMPUTADOR);
  expect(modoInstalar()).toBe('nenhum');
});
