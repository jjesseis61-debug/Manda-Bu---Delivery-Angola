/// <reference types="jest" />
import { fireEvent, render } from '@testing-library/react-native';

import { EditorPrato } from '../EditorPrato';

jest.mock('@/lib/api', () => ({ guardarPrato: jest.fn(), definirFotoPrato: jest.fn() }));
jest.mock('@/lib/fotos', () => ({ enviarFotoPublica: jest.fn(), escolherFoto: jest.fn() }));
jest.mock('../FotoEditavel', () => ({ FotoEditavel: () => null }));

const prato = {
  id: 'p', cozinha_id: 'k', nome: 'Choco frito', descricao: 'O choco frito é um petisco que muitos não dispensam', legenda: null,
  categoria: null, preco: 9000, disponivel: true, do_dia: false, ordem: 0,
};

test('a legenda aparece na pré-visualização do cartão do WhatsApp, antes do preço', () => {
  const e = render(<EditorPrato cozinhaId="k" pratoInicial={prato} categorias={[]} ehAdmin aoGuardado={jest.fn()} aoFechar={jest.fn()} />);
  // Sem legenda escrita: a primeira frase da descrição
  expect(e.getByText('O choco frito é um petisco que muitos não dispensam · 9.000 Kz 🍲')).toBeTruthy();
  expect(e.getByText(/usa-se a primeira frase da descrição/)).toBeTruthy();
  fireEvent.changeText(e.getByLabelText(/Legenda para partilhar/), 'Choco panado em farinha de trigo, com molho de salsa');
  expect(e.getByText('Choco panado em farinha de trigo, com molho de salsa · 9.000 Kz 🍲')).toBeTruthy();
  expect(e.getByLabelText('Legenda para partilhar no WhatsApp (52/110)')).toBeTruthy();
});
