/// <reference types="jest" />
// Visitante (sem conta) liga os avisos: fica a autorização; a assinatura regista-se ao entrar
import { Platform } from 'react-native';

import { chavePublicaPushWeb, registarPushWeb } from '../api';
import { ligarPushWeb, renovarPushWeb } from '../pushWeb';

jest.mock('../api', () => ({ registarPushWeb: jest.fn(), removerPushWeb: jest.fn(), chavePublicaPushWeb: jest.fn() }));

const CHAVE = 'BAD66DhB2sT_x9jMn3QbqawnSNKpDtjBWbfydGKA3jNgX3lnQDGt0jmm7dc7HAofT39GAQOjqIgxJLJ2lv4W6xU';
const g = globalThis as unknown as Record<string, unknown>;
const originais = { window: g.window, navigator: g.navigator, Notification: g.Notification };
const osOriginal = Platform.OS;
let assinatura: unknown = null;
const subscribe = jest.fn(async () => {
  assinatura = { toJSON: () => ({ endpoint: 'https://push/x', keys: { p256dh: 'p', auth: 'a' } }) };
  return assinatura;
});
const ordem: string[] = [];

beforeAll(() => {
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  const Notificacao = { permission: 'default', requestPermission: jest.fn(async () => { ordem.push('pergunta'); Notificacao.permission = 'granted'; return 'granted'; }) };
  g.Notification = Notificacao;
  g.window = { PushManager: {}, Notification: Notificacao, matchMedia: () => ({ matches: false }) };
  g.navigator = {
    userAgent: 'Android',
    serviceWorker: { ready: Promise.resolve({ pushManager: { getSubscription: async () => assinatura, subscribe } }) },
  };
});
afterAll(() => {
  Object.defineProperty(Platform, 'OS', { value: osOriginal, configurable: true });
  Object.assign(g, originais);
});

test('sem conta: a pergunta vem primeiro e fica a autorização, sem erro', async () => {
  (chavePublicaPushWeb as jest.Mock).mockImplementation(async () => {
    ordem.push('chave');
    throw new Error('sem_sessao');
  });
  expect(await ligarPushWeb()).toBe('ligado');
  expect(ordem[0]).toBe('pergunta'); // o toque não se perde à espera do servidor
  expect(subscribe).not.toHaveBeenCalled();
  expect(registarPushWeb).not.toHaveBeenCalled();
});

test('ao entrar na conta: cria a assinatura e regista-a sem perguntar outra vez', async () => {
  (chavePublicaPushWeb as jest.Mock).mockResolvedValue(CHAVE);
  await renovarPushWeb();
  expect(subscribe).toHaveBeenCalledTimes(1);
  expect(registarPushWeb).toHaveBeenCalledWith('https://push/x', 'p', 'a');
});
