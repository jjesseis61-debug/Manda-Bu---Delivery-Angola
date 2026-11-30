import { cozinhaAoAbrir } from '../balcao';
import type { CozinhaParaPedir } from '../tipos';

jest.mock('expo-location', () => ({}));
jest.mock('../supabase', () => ({ supabase: {} }));

const k = (id: string, nome: string, km: number | null): CozinhaParaPedir =>
  ({ cozinha_id: id, nome, publica: false, foto_url: null, historia: null, pratos: 2, distancia_km: km }) as CozinhaParaPedir;
// Lista já ordenada pela distância ao telemóvel (no Zango)
const noZango = [k('zango', 'Zango 8000', 0.6), k('kk', 'Kilamba (KK 5000)', 9.1), k('viana', 'Viana', 15.2)];

test('carrinho vazio: passa para a cozinha mais perto de onde o cliente está', () => {
  expect(cozinhaAoAbrir(noZango, 'viana', true)?.nome).toBe('Zango 8000');
  expect(cozinhaAoAbrir(noZango, null, true)?.nome).toBe('Zango 8000');
});

test('já é a mais perto: não muda nada', () => {
  expect(cozinhaAoAbrir(noZango, 'zango', true)).toBeNull();
});

test('com pratos no carrinho: não troca sozinha (o aviso «há um mais perto» pergunta)', () => {
  expect(cozinhaAoAbrir(noZango, 'viana', false)).toBeNull();
});

test('sem distâncias (cozinhas sem localização): não decide', () => {
  expect(cozinhaAoAbrir([k('a', 'A', null)], 'viana', true)).toBeNull();
  expect(cozinhaAoAbrir([], 'viana', true)).toBeNull();
});
