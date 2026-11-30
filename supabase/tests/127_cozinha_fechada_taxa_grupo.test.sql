-- A) Cozinha fechada com agendados: o cliente e os gerentes são avisados, o alerta aparece nos Agendados
--    e o operador passa o pedido para outra cozinha (mesmo preço) — ou não, se não houver o mesmo prato.
-- B) O grupo fecha (e reparte a taxa) quando a cozinha começa a preparar, mesmo antes do prazo.
begin;
\ir _helpers.psql
select plan(19);

select testes.funcionalidade('pedidos_grupo', true);
with z as (insert into zonas (nome, tipo, taxa, modo_calculo) values ('Zona CF', 'Própria', 900, 'Fixo') returning id)
  select testes.def('zona', id) from z;
with c as (insert into cozinhas (nome, responsavel) values ('Cozinha Um CF', 'Ana') returning id) select testes.def('k1', id) from c;
with c as (insert into cozinhas (nome, responsavel) values ('Cozinha Dois CF', 'Bia') returning id) select testes.def('k2', id) from c;
with c as (insert into cozinhas (nome, responsavel) values ('Cozinha Tres CF', 'Cid') returning id) select testes.def('k3', id) from c;
update cozinhas set estado = 'activa', aberta = true where id in (testes.u('k1'), testes.u('k2'), testes.u('k3'));
with m as (insert into cardapio (cozinha_id, nome, preco) values (testes.u('k1'), 'Funge CF', 3000) returning id) select testes.def('f1', id) from m;
with m as (insert into cardapio (cozinha_id, nome, preco) values (testes.u('k2'), 'funge cf ', 3500) returning id) select testes.def('f2', id) from m;
with m as (insert into cardapio (cozinha_id, nome, preco) values (testes.u('k3'), 'Arroz CF', 2000) returning id) select testes.def('a3', id) from m;

select testes.def('cli', testes.cliente('Carla Fecho'));
select testes.def('casa', testes.ponto('residencial', -8.83, 13.24, testes.u('zona')));
insert into enderecos_cliente (cliente_id, ponto_entrega_id) values (testes.u('cli'), testes.u('casa'));

-- Dois agendados na Cozinha Um: amanhã ao almoço e daqui a 5 dias
with x as (insert into pedidos (cliente_id, ponto_entrega_id, cozinha_id, itens)
           values (testes.u('cli'), testes.u('casa'), testes.u('k1'), jsonb_build_array(jsonb_build_object('cardapio_id', testes.u('f1'), 'qtd', 2)))
           returning id) select testes.def('ped', id) from x;
with x as (insert into pedidos (cliente_id, ponto_entrega_id, cozinha_id, itens)
           values (testes.u('cli'), testes.u('casa'), testes.u('k1'), jsonb_build_array(jsonb_build_object('cardapio_id', testes.u('f1'), 'qtd', 1)))
           returning id) select testes.def('ped_tarde', id) from x;
update pedidos set agendado_para = now() + interval '1 day', estado = 'confirmado' where id = testes.u('ped');
update pedidos set agendado_para = now() + interval '5 days', estado = 'confirmado' where id = testes.u('ped_tarde');
select testes.def('subtotal', (select subtotal from pedidos where id = testes.u('ped')));

select testes.def('ger', testes.funcionario('Gil Gerente CF', array['pedidos.gerir', 'cozinhas.gerir']));
select testes.def('est', testes.funcionario('Edu Estafeta CF', array['entregas.registar']));

-- A cozinha fecha por 2 dias: só o pedido de amanhã fica preso
select testes.entrar_funcionario(testes.u('ger'));
set local role authenticated;
select abrir_fechar_cozinha(testes.u('k1'), false, now() + interval '2 days');
select testes.def('alertas', (select coalesce(jsonb_agg(a), '[]') from alertas_agendados(testes.hoje(), testes.hoje() + 7, null) a
                               where a.tipo = 'cozinha_fechada')::text);
reset role;
select testes.sair();

select is((select count(*)::int from notificacoes_fila where cliente_id = testes.u('cli') and dados ->> 'tipo' = 'cozinha_fechada'),
          1, 'o cliente do pedido de amanhã é avisado');
select ok((select dados ->> 'corpo' from notificacoes_fila where cliente_id = testes.u('cli') and dados ->> 'tipo' = 'cozinha_fechada')
            like 'A Cozinha Um CF fechou e o teu pedido de % pode não sair.%', 'o aviso diz qual cozinha e que pedido');
select ok(not exists (select 1 from notificacoes_fila where dados ->> 'pedido_id' = testes.v('ped_tarde') and dados ->> 'tipo' = 'cozinha_fechada'),
          'o pedido de depois da reabertura não é avisado');
select ok(exists (select 1 from notificacoes_fila where funcionario_id = testes.u('ger') and codigo = 'N46' and (dados ->> 'n')::int = 1),
          'os gerentes recebem o N46');
select is((select titulo from texto_notificacao('N46', '{"cozinha_nome": "Cozinha Um CF", "n": 1, "primeiro": "01/01 às 12:00"}')),
          'Cozinha fechada com pedidos marcados', 'título do N46');
select ok((select corpo from texto_notificacao('N46', '{"cozinha_nome": "Cozinha Um CF", "n": 1, "primeiro": "01/01 às 12:00"}'))
            like 'A Cozinha Um CF fechou e tem 1 agendado(s)%', 'texto do N46');
select is(jsonb_array_length(testes.v('alertas')::jsonb), 1, 'alerta «cozinha fechada» nos Agendados');
select ok(testes.v('alertas')::jsonb -> 0 ->> 'detalhe' like 'Cozinha Um CF fechada até %', 'o alerta diz até quando');

-- Adiar a reabertura não repete o aviso ao cliente; o pedido de daqui a 5 dias continua de fora
select testes.entrar_funcionario(testes.u('ger'));
set local role authenticated;
select abrir_fechar_cozinha(testes.u('k1'), false, now() + interval '3 days');
reset role;
select testes.sair();
select is((select count(*)::int from notificacoes_fila where cliente_id = testes.u('cli') and dados ->> 'tipo' = 'cozinha_fechada'),
          1, 'adiar a reabertura não repete o aviso');

-- Passar para outra cozinha: sem permissão não; cozinha sem o prato não; fechada não; a Cozinha Dois sim
select testes.entrar_funcionario(testes.u('est'));
set local role authenticated;
select testes.def('e_perm', testes.erro(format($$select passar_pedido_cozinha(%L, %L)$$, testes.v('ped'), testes.v('k2'))));
reset role;
select testes.sair();
update cozinhas set estado = 'pausada' where id = testes.u('k2');
select testes.entrar_funcionario(testes.u('ger'));
set local role authenticated;
select testes.def('e_fechada', testes.erro(format($$select passar_pedido_cozinha(%L, %L)$$, testes.v('ped'), testes.v('k2'))));
select testes.def('e_prato', testes.erro(format($$select passar_pedido_cozinha(%L, %L)$$, testes.v('ped'), testes.v('k3'))));
reset role;
select testes.sair();
update cozinhas set estado = 'activa' where id = testes.u('k2');
select testes.entrar_funcionario(testes.u('ger'));
set local role authenticated;
select passar_pedido_cozinha(testes.u('ped'), testes.u('k2'));
reset role;
select testes.sair();

select is(testes.v('e_perm'), '42501:sem_permissao', 'só quem gere pedidos muda a cozinha');
select is(testes.v('e_fechada'), 'P0001:cozinha_indisponivel', 'não passa para uma cozinha fechada');
select is(testes.v('e_prato'), 'P0001:prato_sem_equivalente', 'não passa para uma cozinha sem o mesmo prato');
select ok((select cozinha_id = testes.u('k2') and itens -> 0 ->> 'cardapio_id' = testes.v('f2') and (itens -> 0 ->> 'qtd')::int = 2
             from pedidos where id = testes.u('ped')), 'o pedido passa para a Cozinha Dois, com o prato dela');
select is((select subtotal from pedidos where id = testes.u('ped')), testes.v('subtotal')::int, 'o cliente paga o mesmo preço');
select ok(exists (select 1 from notificacoes_fila where cliente_id = testes.u('cli') and dados ->> 'tipo' = 'mudou_de_cozinha'
                    and dados ->> 'corpo' like 'A Cozinha Dois CF vai fazer o teu pedido%'), 'o cliente sabe que mudou de cozinha');

-- Pausar a cozinha (estado) também avisa
update cozinhas set estado = 'pausada' where id = testes.u('k2');
select ok(exists (select 1 from notificacoes_fila where cliente_id = testes.u('cli') and dados ->> 'tipo' = 'cozinha_fechada'
                    and dados ->> 'corpo' like 'A Cozinha Dois CF fechou%'), 'pausar a cozinha também avisa o cliente');
update cozinhas set estado = 'activa' where id = testes.u('k2');

-- B) Grupo de família com o prazo ainda longe: ao começar a preparar, o grupo fecha e a taxa reparte-se
with m as (insert into cardapio (nome, preco) values ('Funge Grupo CF', 3000) returning id) select testes.def('fg', id) from m;
select testes.def('bia', testes.cliente('Bia Grupo CF'));
insert into enderecos_cliente (cliente_id, ponto_entrega_id) values (testes.u('bia'), testes.u('casa'));
select testes.entrar(testes.u('cli'));
set local role authenticated;
with g as (insert into pedidos_grupo (ponto_entrega_id, cozinha_id, hora_entrega, prazo_adesao, modo_pagamento, tipo)
           values (testes.u('casa'), cozinha_padrao(), now() + interval '4 hours', now() + interval '3 hours', 'individual', 'familia') returning id)
select testes.def('grupo', id) from g;
with x as (insert into pedidos (cliente_id, grupo_id, itens)
           values (testes.u('cli'), testes.u('grupo'), jsonb_build_array(jsonb_build_object('cardapio_id', testes.u('fg'), 'qtd', 1)))
           returning id) select testes.def('g1', id) from x;
reset role;
select testes.entrar(testes.u('bia'));
set local role authenticated;
with x as (insert into pedidos (cliente_id, grupo_id, itens)
           values (testes.u('bia'), testes.u('grupo'), jsonb_build_array(jsonb_build_object('cardapio_id', testes.u('fg'), 'qtd', 1)))
           returning id) select testes.def('g2', id) from x;
reset role;
select testes.entrar_funcionario(testes.u('ger'));
set local role authenticated;
select mudar_estado_grupo(testes.u('grupo'), 'confirmado');
select testes.def('aberto_apos_confirmar', (select estado from pedidos_grupo where id = testes.u('grupo')));
select mudar_estado_grupo(testes.u('grupo'), 'em_preparacao');
reset role;
select testes.sair();
select is(testes.v('aberto_apos_confirmar'), 'aberto', 'confirmar ainda deixa o grupo aberto');
select isnt((select estado from pedidos_grupo where id = testes.u('grupo')), 'aberto', 'a preparar: o grupo fecha antes do prazo');
select is((select sum(taxa_entrega)::int from pedidos where grupo_id = testes.u('grupo')), 900, 'a entrega (900 Kz) fica repartida pelos dois');

select * from finish();
rollback;
