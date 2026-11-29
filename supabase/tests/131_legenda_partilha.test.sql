-- Legenda de partilha: a escrita pela cozinha, ou a primeira frase boa da descrição
begin;
\ir _helpers.psql
select plan(7);

select is(legenda_do_prato('  Choco panado em farinha de trigo, com molho de salsa. ', 'Outra coisa.'),
          'Choco panado em farinha de trigo, com molho de salsa', 'a legenda escrita ganha (sem espaços nem ponto final)');
select is(legenda_do_prato(null, 'Carne a soltar-se do osso e as batatas no molho. Servido com arroz.'),
          'Carne a soltar-se do osso e as batatas no molho', 'sem legenda: a primeira frase da descrição');
select is(legenda_do_prato(null, E'100 g de flocos de aveia\n60 ml de iogurte'), null, 'uma lista de ingredientes não serve');
select is(legenda_do_prato(null, 'Sabores... Experimente esta ...'), null, 'frase curta ou cortada não serve');
select throws_ok($$insert into cardapio (nome, preco, legenda) values ('X', 1, repeat('a', 111))$$, '23514', null, 'a legenda tem no máximo 110 letras');

with m as (insert into cardapio (nome, preco, descricao) values ('Choco LP', 9000, 'Choco frito na hora, com limão.') returning id) select testes.def('p', id) from m;
select set_config('mb.prato', testes.v('p'), true);
set local role anon;
select is(legenda_partilha(current_setting('mb.prato')::uuid), 'Choco frito na hora, com limão', 'qualquer pessoa lê a legenda de um prato visível');
reset role;
update cardapio set visivel_online = false where id = testes.u('p');
select is(legenda_partilha(testes.u('p')), null, 'prato escondido: sem legenda');

select * from finish();
rollback;
