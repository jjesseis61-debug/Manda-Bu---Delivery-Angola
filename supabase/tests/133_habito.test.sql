-- Hábito: lembrete à hora escolhida, pratos guardados, surpresa da cozinha e métricas de hábito
begin;
\ir _helpers.psql
select plan(22);

with z as (insert into zonas (nome, tipo, taxa) values ('Zona HB', 'Própria', 500) returning id) select testes.def('zona', id) from z;
with c as (insert into cozinhas (nome, responsavel) values ('Cozinha Hábito', 'Ana') returning id) select testes.def('k', id) from c;
update cozinhas set estado = 'activa', aberta = true where id = testes.u('k');
with m as (insert into cardapio (cozinha_id, nome, preco) values (testes.u('k'), 'Funge HB', 3000) returning id) select testes.def('funge', id) from m;
select testes.def('ana', testes.cliente('Ana Hábito'));
select testes.def('bia', testes.cliente('Bia Hábito'));
select testes.def('casa', testes.ponto('residencial', -8.83, 13.24, testes.u('zona')));
insert into enderecos_cliente (cliente_id, ponto_entrega_id) values (testes.u('ana'), testes.u('casa')), (testes.u('bia'), testes.u('casa'));

-- 1. Hora do lembrete: só de meia em meia hora, entre as 10:00 e as 13:30
select lives_ok(format($$update preferencias_notificacao set lembrete_hora = '12:30' where cliente_id = %L$$, testes.v('ana')),
                'hora do lembrete às 12:30');
select throws_ok(format($$update preferencias_notificacao set lembrete_hora = '12:15' where cliente_id = %L$$, testes.v('ana')),
                 '23514', null, 'só de meia em meia hora');
select throws_ok(format($$update preferencias_notificacao set lembrete_hora = '18:00' where cliente_id = %L$$, testes.v('ana')),
                 '23514', null, 'só antes do almoço');

-- O lembrete sai à hora escolhida (12:30), não às 11:00, e só uma vez no dia (só em dias úteis)
select testes.funcionalidade('indicacao', true);
select testes.entrar(testes.u('ana'));
select registar_partilha();
select testes.sair();
select job_n5_lembrete((hoje_luanda() + time '11:00') at time zone 'Africa/Luanda');
select is((select count(*)::int from notificacoes_fila where codigo = 'N5' and cliente_id = testes.u('ana')), 0,
          'às 11:00 não: escolheu as 12:30');
select job_n5_lembrete((hoje_luanda() + time '12:30') at time zone 'Africa/Luanda');
select is((select count(*)::int from notificacoes_fila where codigo = 'N5' and cliente_id = testes.u('ana')), case when extract(isodow from hoje_luanda()) between 1 and 5 then 1 else 0 end,
          'às 12:30 sai o lembrete (dias úteis)');
select job_n5_lembrete((hoje_luanda() + time '12:45') at time zone 'Africa/Luanda');
select is((select count(*)::int from notificacoes_fila where codigo = 'N5' and cliente_id = testes.u('ana')), case when extract(isodow from hoje_luanda()) between 1 and 5 then 1 else 0 end,
          'na mesma meia hora não se repete');
delete from notificacoes_fila where codigo = 'N5';

-- 2. Pratos guardados: cada um vê só os seus; no máximo 10
select testes.entrar(testes.u('ana'));
set local role authenticated;
select testes.def('g1', guardar_prato(testes.u('funge'), '  O meu prato da segunda ', '{}', '{}'));
select is((select nome from meus_pratos_guardados() where id = testes.u('g1')), 'O meu prato da segunda', 'guarda com o nome limpo');
select is((select disponivel from meus_pratos_guardados() where id = testes.u('g1')), true, 'diz se ainda se pode pedir');
select testes.def('e_nome', testes.erro(format($$select guardar_prato(%L, '', '{}', '{}')$$, testes.v('funge'))));
select count(*) from generate_series(1, 11) i, lateral (select guardar_prato(testes.u('funge'), 'Prato ' || i, '{}', '{}')) x;
select testes.def('n_ana', (select count(*) from meus_pratos_guardados())::text);
reset role;
select is(testes.v('e_nome'), 'P0001:nome_invalido', 'sem nome não se guarda');
select is(testes.v('n_ana')::int, 10, 'no máximo 10 (o mais antigo sai)');
select testes.entrar(testes.u('bia'));
set local role authenticated;
select testes.def('n_bia', (select count(*) from meus_pratos_guardados())::text);
select apagar_prato_guardado(testes.u('g1'));  -- não é dela: não apaga nada
reset role;
select is(testes.v('n_bia')::int, 0, 'a Bia não vê os pratos da Ana');
select is((select count(*)::int from pratos_guardados where cliente_id = testes.u('ana')), 10, 'e não os apaga');
select testes.sair();

-- 3. Surpresa da cozinha: 1 por dar hoje, a primeira confirmação leva-a e o cliente é avisado
select testes.funcionalidade('surpresa_cozinha', true);
select testes.def('ger', testes.funcionario('Gil Hábito', array['pedidos.gerir', 'cozinhas.gerir']));
select testes.entrar_funcionario(testes.u('ger'));
set local role authenticated;
select definir_surpresa(testes.u('k'), 'Mousse de maracujá', 1);
reset role;
select testes.sair();

with x as (insert into pedidos (cliente_id, ponto_entrega_id, cozinha_id, itens)
           values (testes.u('ana'), testes.u('casa'), testes.u('k'), jsonb_build_array(jsonb_build_object('cardapio_id', testes.u('funge'), 'qtd', 1)))
           returning id) select testes.def('pa', id) from x;
with x as (insert into pedidos (cliente_id, ponto_entrega_id, cozinha_id, itens)
           values (testes.u('bia'), testes.u('casa'), testes.u('k'), jsonb_build_array(jsonb_build_object('cardapio_id', testes.u('funge'), 'qtd', 1)))
           returning id) select testes.def('pb', id) from x;
update pedidos set estado = 'confirmado' where id = testes.u('pa');
update pedidos set estado = 'confirmado' where id = testes.u('pb');
select is((select surpresa from pedidos where id = testes.u('pa')), 'Mousse de maracujá', 'a primeira confirmação leva a surpresa');
select is((select surpresa from pedidos where id = testes.u('pb')), null, 'acabou: a segunda não leva');
select ok(exists (select 1 from notificacoes_fila where cliente_id = testes.u('ana') and codigo = 'N31'
                   and dados ->> 'link' = '/pedido/' || testes.v('pa')), 'a cliente é avisada e o aviso abre o pedido');

-- No mesmo dia há mais surpresas, mas a Ana já recebeu uma nos últimos 14 dias
update surpresas_cozinha set quantidade = 5 where cozinha_id = testes.u('k');
with x as (insert into pedidos (cliente_id, ponto_entrega_id, cozinha_id, itens)
           values (testes.u('ana'), testes.u('casa'), testes.u('k'), jsonb_build_array(jsonb_build_object('cardapio_id', testes.u('funge'), 'qtd', 1)))
           returning id) select testes.def('pa2', id) from x;
update pedidos set estado = 'confirmado' where id = testes.u('pa2');
select is((select surpresa from pedidos where id = testes.u('pa2')), null, 'no máximo uma surpresa a cada 14 dias');

select testes.entrar(testes.u('ana'));
set local role authenticated;
select testes.def('sp', coalesce(surpresa_do_pedido(testes.u('pa')), '-'));
select testes.def('e_def', testes.erro(format($$select definir_surpresa(%L, 'Bolo', 3)$$, testes.v('k'))));
reset role;
select testes.sair();
select is(testes.v('sp'), 'Mousse de maracujá', 'a cliente vê a surpresa no seu pedido');
select is(testes.v('e_def'), '42501:sem_permissao', 'só a cozinha marca a surpresa');
select testes.entrar_funcionario(testes.u('ger'));
set local role authenticated;
select testes.def('cozinha_ve', (select count(*) from surpresas_dos_pedidos() where pedido_id = testes.u('pa'))::text);
reset role;
select testes.sair();
select is(testes.v('cozinha_ve')::int, 1, 'a cozinha vê que pedido leva a surpresa');

-- 4. Métricas de hábito (só para quem analisa)
-- (histórico de pedidos entregues: sem gatilhos, só para o cenário)
set local session_replication_role = replica;
update pedidos set estado = 'entregue_pago', entregue_em = now() - interval '20 days' where id = testes.u('pa');
update pedidos set estado = 'entregue_pago', entregue_em = now() - interval '13 days' where id = testes.u('pa2');
set local session_replication_role = origin;
select testes.entrar_funcionario(testes.u('ger'));
set local role authenticated;
select testes.def('e_met', testes.erro($$select metricas_habito()$$));
reset role;
select testes.sair();
select is(testes.v('e_met'), '42501:sem_permissao', 'as métricas pedem permissão de análise');
select testes.def('anal', testes.funcionario('Ivo Análise', array['analista.usar']));
select testes.entrar_funcionario(testes.u('anal'));
set local role authenticated;
select testes.def('met', metricas_habito()::text);
reset role;
select testes.sair();
select is(jsonb_array_length(testes.v('met')::jsonb -> 'semanas'), 8, 'oito semanas na série');
select is((testes.v('met')::jsonb ->> 'segundo_14')::int, 1, 'a Ana fez o 2.º pedido em menos de 14 dias');

select * from finish();
rollback;
