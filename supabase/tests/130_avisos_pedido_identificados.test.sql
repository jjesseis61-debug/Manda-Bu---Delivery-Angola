-- Avisos do pedido dizem de que pedido são (hora + cozinha) e o atraso sem confirmação é honesto
begin;
\ir _helpers.psql
select plan(8);

with z as (insert into zonas (nome, tipo, taxa) values ('Zona AV', 'Própria', 500) returning id) select testes.def('zona', id) from z;
with c as (insert into cozinhas (nome, responsavel) values ('Cozinha Avisos', 'Ana') returning id) select testes.def('k', id) from c;
update cozinhas set estado = 'activa', aberta = true where id = testes.u('k');
with m as (insert into cardapio (cozinha_id, nome, preco) values (testes.u('k'), 'Funge AV', 3000) returning id) select testes.def('funge', id) from m;
select testes.def('cli', testes.cliente('Carla Avisos'));
select testes.def('casa', testes.ponto('residencial', -8.83, 13.24, testes.u('zona')));
insert into enderecos_cliente (cliente_id, ponto_entrega_id) values (testes.u('cli'), testes.u('casa'));

with x as (insert into pedidos (cliente_id, ponto_entrega_id, cozinha_id, itens)
           values (testes.u('cli'), testes.u('casa'), testes.u('k'),
                   jsonb_build_array(jsonb_build_object('cardapio_id', testes.u('funge'), 'qtd', 1))) returning id)
  select testes.def('ped', id) from x;
-- (o criado_em está protegido por um gatilho: muda-se sem gatilhos, só no teste)
set local session_replication_role = replica;
update pedidos set criado_em = date_trunc('day', now() at time zone 'Africa/Luanda') at time zone 'Africa/Luanda' + interval '12 hours 40 minutes'
 where id = testes.u('ped');
set local session_replication_role = origin;

select is((texto_notificacao('N16', jsonb_build_object('pedido_id', testes.v('ped'), 'estado', 'confirmado', 'cozinha_nome', 'Cozinha Avisos'))).titulo,
          'Pedido das 12:40 · Cozinha Avisos', 'N16: o título diz a hora e a cozinha');
select is((texto_notificacao('N16', jsonb_build_object('pedido_id', testes.v('ped'), 'estado', 'confirmado', 'cozinha_nome', 'Cozinha Avisos'))).corpo,
          'A Cozinha Avisos recebeu o teu pedido e já o está a preparar.', 'N16: o corpo não muda');

-- Atraso com o pedido ainda por confirmar: não diz «Já avisámos a cozinha»
select is((texto_notificacao('N20', jsonb_build_object('pedido_id', testes.v('ped'), 'minutos', 15))).corpo,
          'O teu pedido ainda está à espera que a cozinha o confirme. A nossa equipa já está a tratar disso e damos-te notícias em breve.',
          'N20 sem confirmação: diz a verdade');
update pedidos set estado = 'confirmado', confirmado_em = now() where id = testes.u('ped');
select is((texto_notificacao('N20', jsonb_build_object('pedido_id', testes.v('ped'), 'minutos', 15))).corpo,
          'O teu pedido está a demorar mais do que o previsto. Já avisámos a cozinha e damos-te notícias em breve.',
          'N20 confirmado: a cozinha já sabe');
select is((texto_notificacao('N20', jsonb_build_object('pedido_id', testes.v('ped'), 'motivo', 'Acabou o gás'))).titulo,
          'Pedido das 12:40 · Cozinha Avisos', 'N20: também identificado');

-- Pedido de outro dia e agendado
set local session_replication_role = replica;
update pedidos set criado_em = now() - interval '3 days' where id = testes.u('ped');
set local session_replication_role = origin;
select ok((texto_notificacao('N22', jsonb_build_object('pedido_id', testes.v('ped'), 'resposta', 'Desculpa'))).titulo
            like 'Pedido de __/__ às __:__ · Cozinha Avisos', 'pedido de outro dia: diz a data');
update pedidos set agendado_para = date_trunc('day', now() at time zone 'Africa/Luanda') at time zone 'Africa/Luanda' + interval '2 days 13 hours'
 where id = testes.u('ped');
select is((texto_notificacao('N16', jsonb_build_object('pedido_id', testes.v('ped'), 'estado', 'confirmado'))).titulo,
          'Pedido para ' || to_char(now() at time zone 'Africa/Luanda' + interval '2 days', 'DD/MM') || ' às 13:00 · Cozinha Avisos',
          'agendado: diz para quando');

-- Outros códigos e dados sem pedido ficam como estavam
select is((texto_notificacao('N3', '{"valor": 100, "indicado_nome": "João", "saldo_semana": 1300}')).titulo, 'Manda Bué',
          'os outros avisos não mudam');

select * from finish();
rollback;
