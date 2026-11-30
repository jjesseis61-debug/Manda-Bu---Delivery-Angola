-- O ecrã «Grupos» do operador desconta a conta do mês / da empresa no valor a receber
begin;
\ir _helpers.psql
select plan(2);

select testes.funcionalidade('pedidos_grupo', true);
with z as (insert into zonas (nome, tipo, taxa) values ('Zona GC', 'Própria', 500) returning id) select testes.def('zona', id) from z;
with m as (insert into cardapio (nome, preco) values ('Funge GC', 3000) returning id) select testes.def('funge', id) from m;
select testes.def('ana', testes.cliente('Ana Conta'));
select testes.def('bia', testes.cliente('Bia Dinheiro'));
select testes.def('escritorio', testes.ponto('empresa', -8.83, 13.24, testes.u('zona')));
insert into enderecos_cliente (cliente_id, ponto_entrega_id) values (testes.u('ana'), testes.u('escritorio')), (testes.u('bia'), testes.u('escritorio'));

select testes.entrar(testes.u('ana'));
set local role authenticated;
with g as (insert into pedidos_grupo (ponto_entrega_id, hora_entrega, prazo_adesao, modo_pagamento)
           values (testes.u('escritorio'), now() + interval '3 hours', now() + interval '2 hours', 'individual') returning id)
select testes.def('grupo', id) from g;
with x as (insert into pedidos (cliente_id, grupo_id, itens) values (testes.u('ana'), testes.u('grupo'),
           jsonb_build_array(jsonb_build_object('cardapio_id', testes.u('funge'), 'qtd', 1))) returning id) select testes.def('pa', id) from x;
reset role;
select testes.entrar(testes.u('bia'));
set local role authenticated;
with x as (insert into pedidos (cliente_id, grupo_id, itens) values (testes.u('bia'), testes.u('grupo'),
           jsonb_build_array(jsonb_build_object('cardapio_id', testes.u('funge'), 'qtd', 1))) returning id) select testes.def('pb', id) from x;
reset role;
select testes.sair();
-- O almoço da Ana vai todo para a conta do mês (como numa equipa no trabalho)
update pedidos set valor_empresa = subtotal + taxa_entrega - desconto_indicacao where id = testes.u('pa');

select testes.def('ger', testes.funcionario('Gerente GC', array['pedidos.gerir']));
select testes.entrar_funcionario(testes.u('ger'));
select testes.def('o', grupos_operador((select (hora_entrega at time zone 'Africa/Luanda')::date from pedidos_grupo where id = testes.u('grupo')))::text);
select testes.sair();

select is((select (p ->> 'a_pagar')::int from jsonb_array_elements(testes.v('o')::jsonb -> 0 -> 'pedidos') p
            where p ->> 'pedido_id' = testes.v('pa')), 0, 'na conta do mês: nada a receber na entrega');
select is((testes.v('o')::jsonb -> 0 ->> 'total_a_pagar')::int,
          (select (subtotal + taxa_entrega - desconto_indicacao)::int from pedidos where id = testes.u('pb')),
          'o total a receber é só o da colega que paga na entrega');

select * from finish();
rollback;
