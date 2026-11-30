import { dicaDoPasso, gestoDoPasso, iconeDoPasso, passosDoBalcao, regraDoPasso } from '../balcaoPanelas';
import type { GrupoOpcoes } from '../tipos';

const g = (id: string, nome: string, minimo: number, maximo: number): GrupoOpcoes => ({
  id, cardapio_id: 'm', nome, minimo, maximo, ordem: 0, opcoes: [{ id: `${id}1`, nome: 'X', preco_extra: 0, ordem: 0 }],
});

test('cada passo tem o seu ícone, o gesto e a regra em separado (a regra vai num selo)', () => {
  const passos = passosDoBalcao([g('d', 'Bebida', 0, 1), g('b', 'Base', 1, 3), g('p', 'Proteína', 1, 1)], [{ produto_id: 'x', nome: 'Cebola', valor: 0 }] as never);
  expect(passos.map(iconeDoPasso)).toEqual(['🍚', '🍗', '🧂', '🥤']);
  expect(gestoDoPasso(passos[0])).toBe('Toca para servir no prato.');
  expect(regraDoPasso(passos[0])).toBe('De 1 a 3.');
  expect(regraDoPasso(passos[2])).toBeNull();
  expect(dicaDoPasso(passos[0])).toBe('Toca para servir no prato. De 1 a 3.');
  expect(dicaDoPasso(passos[3])).toBe('Toca para pôr no tabuleiro, ao lado do prato. Só uma, se quiseres.');
});
