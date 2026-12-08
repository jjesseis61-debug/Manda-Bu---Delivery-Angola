-- Correcções do teste com 5 000 clientes:
-- montáveis passam de cozinha (opções do mesmo nome); cozinha fechada sem data avisa só as próximas 48 h;
-- os estímulos mensais continuam a sair (agora com as métricas calculadas uma vez).
begin;
\ir _helpers.psql
select plan(10);

with z as (insert into zonas (nome, tipo, taxa, modo_calculo) values ('Zona CE', 'Própria', 800, 'Fixo') returning id)
  select testes.def('zona', id) from z;
with c as (insert into cozinhas (nome, responsavel) values ('Cozinha Um CE', 'Ana') returning id) select testes.def('k1', id) from c;
with c as (insert into cozinhas (nome, responsavel) values ('Cozinha Dois CE', 'Bia') returning id) select testes.def('k2', id) from c;
with c as (insert into cozinhas (nome, responsavel) values ('Cozinha Tres CE', 'Cid') returning id) select testes.def('k3', id) from c;
update cozinhas set estado = 'activa', aberta = true where id in (testes.u('k1'), testes.u('k2'), testes.u('k3'));

-- O mesmo prato montável nas três cozinhas; a Três não tem «Peixe»
with m as (insert into cardapio (cozinha_id, nome, preco) values (testes.u('k1'), 'Monta CE', 0) returning id) select testes.def('m1', id) from m;
with m as (insert into cardapio (cozinha_id, nome, preco) values (testes.u('k2'), 'Monta CE', 0) returning id) select testes.def('m2', id) from m;
with m as (insert into cardapio (cozinha_id, nome, preco) values (testes.u('k3'), 'Monta CE', 0) returning id) select testes.def('m3', id) from m;
with g as (insert into opcoes_grupos (cardapio_id, nome, minimo, maximo) values (testes.u('m1'), 'Base', 1, 1) returning id) select testes.def('g1', id) from g;
with g as (insert into opcoes_grupos (cardapio_id, nome, minimo, maximo) values (testes.u('m2'), 'base ', 1, 1) returning id) select testes.def('g2', id) from g;
with g as (insert into opcoes_grupos (cardapio_id, nome, minimo, maximo) values (testes.u('m3'), 'Base', 1, 1) returning id) select testes.def('g3', id) from g;
with o as (insert into opcoes (grupo_id, nome, preco_extra) values (testes.u('g1'), 'Peixe', 2200) returning id) select testes.def('o1', id) from o;
with o as (insert into opcoes (grupo_id, nome, preco_extra) values (testes.u('g2'), 'peixe', 2500) returning id) select testes.def('o2', id) from o;
insert into opcoes (grupo_id, nome, preco_extra) values (testes.u('g3'), 'Frango', 2000);

select testes.def('cli', testes.cliente('Carla Escala'));
select testes.def('casa', testes.ponto('residencial', -8.83, 13.24, testes.u('zona')));
insert into enderecos_cliente (cliente_id, ponto_entrega_id) values (testes.u('cli'), testes.u('casa'));

with x as (insert into pedidos (cliente_id, ponto_entrega_id, cozinha_id, itens)
           values (testes.u('cli'), testes.u('casa'), testes.u('k1'),
                   jsonb_build_array(jsonb_build_object('cardapio_id', testes.u('m1'), 'qtd', 1, 'opcoes', jsonb_build_array(testes.v('o1')))))
           returning id) select testes.def('ped', id) from x;
update pedidos set agendado_para = now() + interval '1 day', estado = 'confirmado' where id = testes.u('ped');
select testes.def('subtotal', (select subtotal from pedidos where id = testes.u('ped')));
-- Agendado para daqui a 5 dias (fora das 48 h)
with x as (insert into pedidos (cliente_id, ponto_entrega_id, cozinha_id, itens)
           values (testes.u('cli'), testes.u('casa'), testes.u('k1'),
                   jsonb_build_array(jsonb_build_object('cardapio_id', testes.u('m1'), 'qtd', 1, 'opcoes', jsonb_build_array(testes.v('o1')))))
           returning id) select testes.def('longe', id) from x;
update pedidos set agendado_para = now() + interval '5 days', estado = 'confirmado' where id = testes.u('longe');

select testes.def('ger', testes.funcionario('Gil Escala', array['pedidos.gerir', 'cozinhas.gerir']));

-- Fecho sem hora de reabrir: só o pedido de amanhã é avisado
select testes.entrar_funcionario(testes.u('ger'));
set local role authenticated;
select abrir_fechar_cozinha(testes.u('k1'), false, null);
select testes.def('alertas', (select count(*) from alertas_agendados(testes.hoje(), testes.hoje() + 7, testes.u('k1')) a
                               where a.tipo = 'cozinha_fechada'));
reset role;
select testes.sair();
select ok(exists (select 1 from notificacoes_fila where dados ->> 'pedido_id' = testes.v('ped') and dados ->> 'tipo' = 'cozinha_fechada'),
          'fecho sem data: o agendado de amanhã é avisado');
select ok(not exists (select 1 from notificacoes_fila where dados ->> 'pedido_id' = testes.v('longe') and dados ->> 'tipo' = 'cozinha_fechada'),
          'o agendado de daqui a 5 dias ainda não é avisado');
select is(testes.v('alertas')::int, 2, 'o operador vê os dois nos Agendados');

-- Quando o de daqui a 5 dias entra nas 48 h, a tarefa avisa-o (uma vez)
update pedidos set agendado_para = now() + interval '30 hours' where id = testes.u('longe');
select is(job_cozinhas_fechadas(), 1, 'a tarefa avisa o agendado que entrou nas 48 h');
select is(job_cozinhas_fechadas(), 0, 'e não repete');

-- Montável: não passa para a Cozinha Três (sem «Peixe»); passa para a Dois com a opção dela, ao mesmo preço
select testes.entrar_funcionario(testes.u('ger'));
set local role authenticated;
select testes.def('e_op', testes.erro(format($$select passar_pedido_cozinha(%L, %L)$$, testes.v('ped'), testes.v('k3'))));
select passar_pedido_cozinha(testes.u('ped'), testes.u('k2'));
reset role;
select testes.sair();
select is(testes.v('e_op'), 'P0001:prato_sem_equivalente', 'sem a mesma opção, não passa');
select ok((select cozinha_id = testes.u('k2') and itens -> 0 ->> 'cardapio_id' = testes.v('m2')
             and coalesce(itens #>> '{0,opcoes,0,id}', itens #>> '{0,opcoes,0}') = testes.v('o2') from pedidos where id = testes.u('ped')),
          'o montável passa com o prato e a opção da cozinha nova');
select is((select subtotal from pedidos where id = testes.u('ped')), testes.v('subtotal')::int, 'o cliente paga o mesmo preço');

-- Estímulos mensais continuam a funcionar com a tabela temporária (duas vezes na mesma sessão)
select lives_ok($$select gerar_estimulos_mes(2026, 1)$$, 'os estímulos do mês saem');
select lives_ok($$select gerar_estimulos_mes(2026, 2)$$, 'e uma segunda vez na mesma sessão');

select * from finish();
rollback;
