import { descricaoDoCartao, legendaDoPrato } from '../legenda';

test('a legenda escrita ganha; sem ela, a primeira frase boa da descrição (como na base de dados)', () => {
  expect(legendaDoPrato('  Choco panado em farinha de trigo, com molho de salsa. ', 'x')).toBe('Choco panado em farinha de trigo, com molho de salsa');
  expect(legendaDoPrato(null, 'Carne a soltar-se do osso e as batatas no molho. Servido com arroz.')).toBe('Carne a soltar-se do osso e as batatas no molho');
  expect(legendaDoPrato(null, '100 g de flocos de aveia\n60 ml de iogurte')).toBeNull();
  expect(legendaDoPrato(null, 'Sabores... Experimente esta ...')).toBeNull();
  expect(legendaDoPrato('', null)).toBeNull();
});

test('o cartão mostra o que é o prato antes do preço', () => {
  expect(descricaoDoCartao('Choco panado', '9.000 Kz')).toBe('Choco panado · 9.000 Kz 🍲');
  expect(descricaoDoCartao(null, '9.000 Kz')).toBe('9.000 Kz · Comida de casa, entregue quente 🍲');
});
