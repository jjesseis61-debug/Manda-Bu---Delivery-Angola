-- Correcções do teste com 5 000 clientes (docs/TESTE_3_MESES.md):
-- 1) Estímulos mensais lentos (65 s): as métricas de cada funcionário eram calculadas três vezes e a
--    procura na auditoria não tinha índice. Agora calculam-se uma vez (tabela temporária) e há índice.
-- 2) Passar um agendado para outra cozinha recusava os pratos montáveis: as opções passam para as de
--    mesmo nome (no grupo de mesmo nome) da cozinha nova, ao mesmo preço.
-- 3) Fechar uma cozinha sem hora de reabrir avisava logo os clientes de agendados de daqui a semanas.
--    Agora avisa só os das próximas 48 horas; os seguintes são avisados quando entram nessa janela
--    (tarefa de 30 em 30 minutos). O operador continua a ver todos nos Agendados.

-- ---------------------------------------------------------------------------- 1) estímulos
create index if not exists auditoria_funcionario_acao_idx on auditoria (funcionario_id, acao);

do $$
declare
  v_def  text;
  v_novo text;
  v_n    int;
begin
  -- Substituições que não dependem dos espaços nem das mudanças de linha (\s+)
  v_def := pg_get_functiondef('gerar_estimulos_mes(integer, integer)'::regprocedure);
  v_novo := regexp_replace(v_def,
    'select\s+\*\s+from\s*\(\s*select\s+f\.id\s+as\s+funcionario_id\s*,\s*split_part\(\s*trim\(\s*f\.nome\s*\)\s*,\s*'' ''\s*,\s*1\s*\)\s+as\s+nome\s*,\s*metricas_funcionario\(\s*f\.id\s*,\s*v_ini\s*\)\s+as\s+met\s*,\s*metricas_funcionario\(\s*f\.id\s*,\s*v_ant\s*\)\s+as\s+ant\s+from\s+funcionarios\s+f\s+where\s+f\.deletado_em\s+is\s+null\s*\)\s*s',
    'select * from pg_temp.mb_metricas_mes s');
  v_novo := regexp_replace(v_novo,
    'from\s*\(\s*select\s+metricas_funcionario\(\s*f\.id\s*,\s*v_ini\s*\)\s+as\s+met\s+from\s+funcionarios\s+f\s+where\s+f\.deletado_em\s+is\s+null\s*\)\s*s\s*;',
    'from pg_temp.mb_metricas_mes s;');
  v_novo := regexp_replace(v_novo,
    'select\s+\*\s+into\s+par\s+from\s+parametros\s+where\s+unico\s*;',
    'select * into par from parametros where unico;
  -- As métricas de cada funcionário (deste mês e do anterior) calculam-se uma só vez
  drop table if exists pg_temp.mb_metricas_mes;
  create temp table mb_metricas_mes on commit drop as
    select f.id as funcionario_id, split_part(trim(f.nome), '' '', 1) as nome,
           metricas_funcionario(f.id, v_ini) as met, metricas_funcionario(f.id, v_ant) as ant
      from funcionarios f where f.deletado_em is null;');
  -- Tem de ficar exactamente: 2 cálculos (na tabela temporária) e 2 leituras da tabela
  v_n := (length(v_novo) - length(replace(v_novo, 'metricas_funcionario(', ''))) / length('metricas_funcionario(');
  if v_n <> 2 or (length(v_novo) - length(replace(v_novo, 'from pg_temp.mb_metricas_mes s', ''))) / length('from pg_temp.mb_metricas_mes s') <> 2 then
    raise exception 'gerar_estimulos_mes não tem o formato esperado (% cálculos)', v_n;
  end if;
  execute v_novo;
end $$;

-- ---------------------------------------------------------------------------- 2) montáveis
create or replace function passar_pedido_cozinha(p_pedido uuid, p_cozinha uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  x       pedidos;
  i       jsonb;
  o       jsonb;
  v_ops   jsonb;
  v_itens jsonb := '[]';
  v_nome  text;
  v_novo  cardapio;
  v_coz   text;
  v_op    uuid;
begin
  if not tem_permissao('pedidos.gerir') then
    raise exception 'sem_permissao' using errcode = '42501', detail = 'pedidos.gerir';
  end if;
  select * into x from pedidos where id = p_pedido and deletado_em is null for update;
  if not found then
    raise exception 'pedido_inexistente' using errcode = 'P0001';
  end if;
  if x.agendado_para is null or x.grupo_id is not null or x.estado not in ('pendente', 'confirmado') then
    raise exception 'estado_invalido' using errcode = 'P0001';
  end if;
  if p_cozinha is not distinct from x.cozinha_id then
    raise exception 'mesma_cozinha' using errcode = 'P0001';
  end if;
  select nome into v_coz from cozinhas where id = p_cozinha and deletado_em is null;
  if v_coz is null then
    raise exception 'cozinha_inexistente' using errcode = 'P0001';
  end if;
  if cozinha_fechada_em(p_cozinha, x.agendado_para) then
    raise exception 'cozinha_indisponivel' using errcode = 'P0001';
  end if;
  perform validar_pedido_condominio(p_cozinha, x.cliente_id, x.ponto_entrega_id, null);

  for i in select * from jsonb_array_elements(coalesce(x.itens, '[]')) loop
    if i ? 'cardapio_id' then
      select nome into v_nome from cardapio where id = (i ->> 'cardapio_id')::uuid;
      select * into v_novo from cardapio c
       where c.cozinha_id = p_cozinha and c.deletado_em is null and coalesce(c.disponivel, true)
         and lower(trim(c.nome)) = lower(trim(v_nome))
       order by c.criado_em limit 1;
      if not found then
        raise exception 'prato_sem_equivalente' using errcode = 'P0001', detail = coalesce(v_nome, '?');
      end if;
      -- Opções (pratos montáveis): a do mesmo nome, no grupo do mesmo nome; o preço fica o combinado
      if jsonb_array_length(coalesce(i -> 'opcoes', '[]')) > 0 then
        v_ops := '[]';
        for o in select * from jsonb_array_elements(i -> 'opcoes') loop
          select n.id into v_op
            from opcoes a join opcoes_grupos ga on ga.id = a.grupo_id
            join opcoes_grupos gn on gn.cardapio_id = v_novo.id and gn.deletado_em is null
                                 and lower(trim(gn.nome)) = lower(trim(ga.nome))
            join opcoes n on n.grupo_id = gn.id and n.deletado_em is null and coalesce(n.disponivel, true)
                         and lower(trim(n.nome)) = lower(trim(a.nome))
           where a.id = (case when jsonb_typeof(o) = 'object' then o ->> 'id' else o #>> '{}' end)::uuid
           limit 1;
          if v_op is null then
            raise exception 'prato_sem_equivalente' using errcode = 'P0001',
              detail = coalesce(v_nome, '?') || ': ' || coalesce(case when jsonb_typeof(o) = 'object' then o ->> 'nome' end, 'opção');
          end if;
          v_ops := v_ops || jsonb_build_array(case when jsonb_typeof(o) = 'object'
                                                   then o || jsonb_build_object('id', v_op)
                                                   else to_jsonb(v_op::text) end);
        end loop;
        i := i || jsonb_build_object('opcoes', v_ops);
      end if;
      i := i || jsonb_build_object('cardapio_id', v_novo.id, 'prato_base_id', v_novo.prato_base_id);
      if v_novo.prato_base_id is null then
        i := i - 'componentes_excluidos' - 'componentes_ajustados';
      end if;
    end if;
    v_itens := v_itens || jsonb_build_array(i);
  end loop;

  update pedidos set cozinha_id = p_cozinha, itens = v_itens, atualizado_em = now() where id = x.id;
  insert into notificacoes_fila (cliente_id, codigo, dados)
  values (x.cliente_id, 'N31', jsonb_build_object(
    'titulo', 'O teu pedido mudou de cozinha',
    'corpo', format('A %s vai fazer o teu pedido de %s, ao mesmo preço.', v_coz,
                    to_char(x.agendado_para at time zone 'Africa/Luanda', 'DD/MM "às" HH24"h"MI')),
    'link', '/pedidos', 'pedido_id', x.id, 'tipo', 'mudou_de_cozinha'));
  perform registar_auditoria('pedido_mudou_de_cozinha', 'pedidos', x.id,
                             jsonb_build_object('de', x.cozinha_id, 'para', p_cozinha));
end $$;
revoke execute on function passar_pedido_cozinha(uuid, uuid) from public, anon;
grant execute on function passar_pedido_cozinha(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------- 3) avisos nas 48 h
-- Avisa (uma vez) os clientes dos agendados das próximas 48 h numa cozinha fechada, e os gerentes (N46)
create or replace function avisar_cozinha_fechada(p_cozinha uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  k   cozinhas;
  x   record;
  n   int := 0;
  v_1 timestamptz;
begin
  select * into k from cozinhas where id = p_cozinha;
  if not found then
    return 0;
  end if;
  for x in select * from pedidos_cozinha_fechada(p_cozinha) p where p.agendado_para <= now() + interval '48 hours' loop
    continue when exists (select 1 from notificacoes_fila f
                           where f.cliente_id = x.cliente_id and f.codigo = 'N31'
                             and f.dados ->> 'pedido_id' = x.id::text and f.dados ->> 'tipo' = 'cozinha_fechada'
                             and f.dados ->> 'cozinha_id' = p_cozinha::text);
    insert into notificacoes_fila (cliente_id, codigo, dados)
    values (x.cliente_id, 'N31', jsonb_build_object(
      'titulo', 'A cozinha do teu pedido fechou',
      'corpo', format('A %s fechou e o teu pedido de %s pode não sair. A nossa equipa vai passá-lo para outra '
                      'cozinha ou cancelá-lo e devolver-te o que pagaste. Avisamos-te a seguir.',
                      k.nome, to_char(x.agendado_para at time zone 'Africa/Luanda', 'DD/MM "às" HH24"h"MI')),
      'link', '/pedidos', 'pedido_id', x.id, 'cozinha_id', p_cozinha, 'tipo', 'cozinha_fechada'));
    perform registar_auditoria('agendado_cozinha_fechada', 'pedidos', x.id,
                               jsonb_build_object('cozinha', p_cozinha, 'agendado_para', x.agendado_para));
    n := n + 1;
    v_1 := coalesce(v_1, x.agendado_para);
  end loop;
  if n > 0 then
    insert into notificacoes_fila (funcionario_id, codigo, dados)
    select g, 'N46', jsonb_build_object('cozinha_id', k.id, 'cozinha_nome', k.nome, 'n', n,
                                        'primeiro', to_char(v_1 at time zone 'Africa/Luanda', 'DD/MM "às" HH24:MI'))
      from gerentes_do_pedido(k.id) g;
  end if;
  return n;
end $$;
revoke execute on function avisar_cozinha_fechada(uuid) from public, anon, authenticated;

create or replace function cozinhas_avisar_fecho() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (old.estado = 'activa' and coalesce(old.aberta, true)) = (new.estado = 'activa' and coalesce(new.aberta, true))
     and old.reabre_em is not distinct from new.reabre_em then
    return new;
  end if;
  if new.estado = 'activa' and coalesce(new.aberta, true) then
    return new;
  end if;
  perform avisar_cozinha_fechada(new.id);
  return new;
end $$;
revoke execute on function cozinhas_avisar_fecho() from public, anon, authenticated;

-- De 30 em 30 minutos: agendados que entram nas 48 h de uma cozinha ainda fechada
create or replace function job_cozinhas_fechadas() returns integer
language plpgsql security definer set search_path = public as $$
declare
  k uuid;
  n int := 0;
begin
  for k in select id from cozinhas
            where deletado_em is null and (estado <> 'activa' or not coalesce(aberta, true)) loop
    n := n + avisar_cozinha_fechada(k);
  end loop;
  return n;
end $$;
revoke execute on function job_cozinhas_fechadas() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('mb_cozinhas_fechadas', '*/30 * * * *', 'select public.job_cozinhas_fechadas()');
  end if;
end $$;
