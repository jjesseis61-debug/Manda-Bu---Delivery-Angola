-- Duas correcções encontradas no teste de 3 meses (docs/TESTE_3_MESES.md).
--
-- A) Fechar uma cozinha (fecho rápido «aberta = false» ou estado pausada/inactiva) não avisava ninguém
--    dos agendados e das encomendas já aceites para o tempo em que fica fechada. Agora:
--    - o cliente é avisado logo (Bandura: sabe o que vai acontecer; Prahalad: o dinheiro pago não fica parado);
--    - os gerentes e o operador recebem o aviso N46 e o pedido aparece nos Agendados com o alerta
--      «Cozinha fechada»;
--    - o operador passa o pedido para outra cozinha (passar_pedido_cozinha: mesmo preço, pratos com o
--      mesmo nome) ou cancela-o e as Finanças devolvem o que foi pago antes (fluxo que já existe).
-- B) Um grupo entregue antes do prazo ficava com a entrega a 0 Kz, porque a taxa só se repartia no fecho
--    (job_grupos). Agora o grupo fecha sozinho logo que a cozinha começa a preparar (Skinner: a regra
--    «a entrega divide-se por todos» vale sempre).

-- ---------------------------------------------------------------------------- A) cozinha fechada
-- A cozinha está fechada a esta hora? (pausada/inactiva, ou fechada e ainda não reabre)
create or replace function cozinha_fechada_em(p_cozinha uuid, p_quando timestamptz) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select c.estado <> 'activa'
                          or (not coalesce(c.aberta, true) and (c.reabre_em is null or c.reabre_em > p_quando))
                     from cozinhas c where c.id = p_cozinha), false)
$$;
revoke execute on function cozinha_fechada_em(uuid, timestamptz) from public, anon, authenticated;

-- Agendados (e encomendas, que são agendados) que caem no tempo em que a cozinha está fechada
create or replace function pedidos_cozinha_fechada(p_cozinha uuid) returns setof pedidos
language sql stable security definer set search_path = public as $$
  select x.* from pedidos x
   where x.cozinha_id = p_cozinha and x.deletado_em is null and x.agendado_para is not null
     and x.agendado_para > now() and x.estado in ('pendente', 'confirmado')
     and cozinha_fechada_em(p_cozinha, x.agendado_para)
   order by x.agendado_para
$$;
revoke execute on function pedidos_cozinha_fechada(uuid) from public, anon, authenticated;

create or replace function cozinhas_avisar_fecho() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  x   record;
  n   int := 0;
  v_1 timestamptz;
begin
  -- Só quando passa de aberta para fechada (ou muda a hora de reabrir para mais tarde)
  if (old.estado = 'activa' and coalesce(old.aberta, true)) = (new.estado = 'activa' and coalesce(new.aberta, true))
     and old.reabre_em is not distinct from new.reabre_em then
    return new;
  end if;
  if new.estado = 'activa' and coalesce(new.aberta, true) then
    return new;
  end if;
  for x in select * from pedidos_cozinha_fechada(new.id) loop
    -- O mesmo pedido não é avisado duas vezes pela mesma cozinha (ex.: a cozinha adia a reabertura)
    continue when exists (select 1 from notificacoes_fila f
                           where f.cliente_id = x.cliente_id and f.codigo = 'N31'
                             and f.dados ->> 'pedido_id' = x.id::text and f.dados ->> 'tipo' = 'cozinha_fechada'
                             and f.dados ->> 'cozinha_id' = new.id::text);
    insert into notificacoes_fila (cliente_id, codigo, dados)
    values (x.cliente_id, 'N31', jsonb_build_object(
      'titulo', 'A cozinha do teu pedido fechou',
      'corpo', format('A %s fechou e o teu pedido de %s pode não sair. A nossa equipa vai passá-lo para outra '
                      'cozinha ou cancelá-lo e devolver-te o que pagaste. Avisamos-te a seguir.',
                      new.nome, to_char(x.agendado_para at time zone 'Africa/Luanda', 'DD/MM "às" HH24"h"MI')),
      'link', '/pedidos', 'pedido_id', x.id, 'cozinha_id', new.id, 'tipo', 'cozinha_fechada'));
    perform registar_auditoria('agendado_cozinha_fechada', 'pedidos', x.id,
                               jsonb_build_object('cozinha', new.id, 'agendado_para', x.agendado_para));
    n := n + 1;
    v_1 := coalesce(v_1, x.agendado_para);
  end loop;
  if n > 0 then
    insert into notificacoes_fila (funcionario_id, codigo, dados)
    select g, 'N46', jsonb_build_object('cozinha_id', new.id, 'cozinha_nome', new.nome, 'n', n,
                                        'primeiro', to_char(v_1 at time zone 'Africa/Luanda', 'DD/MM "às" HH24:MI'))
      from gerentes_do_pedido(new.id) g;
  end if;
  return new;
end $$;
revoke execute on function cozinhas_avisar_fecho() from public, anon, authenticated;

drop trigger if exists trg_cozinhas_avisar_fecho on cozinhas;
create trigger trg_cozinhas_avisar_fecho after update of aberta, estado, reabre_em on cozinhas
  for each row execute function cozinhas_avisar_fecho();

-- O operador passa um agendado para outra cozinha: mesmo preço (o cliente não paga a mudança), os
-- pratos passam para os do mesmo nome na cozinha nova; o cliente é avisado.
create or replace function passar_pedido_cozinha(p_pedido uuid, p_cozinha uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  x       pedidos;
  i       jsonb;
  v_itens jsonb := '[]';
  v_nome  text;
  v_novo  cardapio;
  v_coz   text;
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
      if jsonb_array_length(coalesce(i -> 'opcoes', '[]')) > 0 then
        raise exception 'prato_com_opcoes' using errcode = 'P0001';
      end if;
      select nome into v_nome from cardapio where id = (i ->> 'cardapio_id')::uuid;
      select * into v_novo from cardapio c
       where c.cozinha_id = p_cozinha and c.deletado_em is null and coalesce(c.disponivel, true)
         and lower(trim(c.nome)) = lower(trim(v_nome))
       order by c.criado_em limit 1;
      if not found then
        raise exception 'prato_sem_equivalente' using errcode = 'P0001', detail = coalesce(v_nome, '?');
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

-- Agendados: novo alerta «cozinha_fechada»
create or replace function alertas_agendados(p_inicio date, p_fim date, p_cozinha uuid default null)
returns table(pedido_id uuid, tipo text, detalhe text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_ini date := coalesce(p_inicio, (now() at time zone 'Africa/Luanda')::date);
  v_fim date := coalesce(p_fim, v_ini + 6);
  v_max int  := (select agendados_por_hora_max from parametros where unico);
begin
  if not (tem_permissao('pedidos.gerir') or tem_permissao('entregas.registar')) then
    raise exception 'sem_permissao' using errcode = '42501', detail = 'pedidos.gerir / entregas.registar';
  end if;
  if v_fim < v_ini or v_fim - v_ini > 62 then
    raise exception 'periodo_invalido' using errcode = 'P0001';
  end if;
  return query
  with ag as (
    select x.id, x.cozinha_id, x.agendado_para, x.itens,
           (x.agendado_para at time zone 'Africa/Luanda')::date as dia,
           date_trunc('hour', x.agendado_para at time zone 'Africa/Luanda') as hora
      from pedidos x
     where x.deletado_em is null and x.agendado_para is not null
       and x.estado in ('pendente', 'confirmado', 'em_preparacao')
       and (x.agendado_para at time zone 'Africa/Luanda')::date between v_ini and v_fim
       and (p_cozinha is null or x.cozinha_id = p_cozinha)
  ),
  linhas as (
    select ag.id, ag.cozinha_id, ag.dia, ag.agendado_para, (i ->> 'cardapio_id')::uuid as cardapio_id,
           coalesce((i ->> 'qtd')::int, 1) as qtd
      from ag cross join jsonb_array_elements(coalesce(ag.itens, '[]')) i
     where i ? 'cardapio_id'
  ),
  doses as (
    select l.dia, l.cardapio_id, sum(l.qtd)::int as total, c.doses_dia, c.nome
      from linhas l join cardapio c on c.id = l.cardapio_id
     where c.doses_dia is not null
     group by l.dia, l.cardapio_id, c.doses_dia, c.nome
    having sum(l.qtd) > c.doses_dia
  )
  -- Cozinha fechada à hora agendada: passar para outra cozinha ou cancelar
  select ag.id, 'cozinha_fechada'::text,
         format('%s fechada%s', k.nome, case when k.estado = 'activa' and k.reabre_em is not null
                                             then ' até ' || to_char(k.reabre_em at time zone 'Africa/Luanda', 'DD/MM HH24:MI')
                                             else '' end)
    from ag join cozinhas k on k.id = ag.cozinha_id
   where cozinha_fechada_em(ag.cozinha_id, ag.agendado_para)
  union all
  -- Prato fora do horário à hora agendada
  select distinct l.id, 'fora_de_horario'::text, c.nome
    from linhas l join cardapio c on c.id = l.cardapio_id
   where not cardapio_aberto_em(l.cardapio_id, l.agendado_para)
  union all
  -- Doses do dia insuficientes para o que está agendado
  select distinct l.id, 'doses'::text, format('%s: %s agendados para %s doses', d.nome, d.total, d.doses_dia)
    from linhas l join doses d on d.dia = l.dia and d.cardapio_id = l.cardapio_id
  union all
  -- Muitos agendados na mesma hora, na mesma cozinha
  select ag.id, 'hora_cheia'::text, format('%s agendados das %sh às %sh', h.n, to_char(ag.hora, 'HH24'),
                                           to_char(ag.hora + interval '1 hour', 'HH24'))
    from ag join (select cozinha_id, hora, count(*)::int as n from ag group by cozinha_id, hora) h
      on h.cozinha_id is not distinct from ag.cozinha_id and h.hora = ag.hora
   where h.n >= v_max;
end $$;
revoke execute on function alertas_agendados(date, date, uuid) from public, anon;
grant execute on function alertas_agendados(date, date, uuid) to authenticated;

-- Aviso N46 aos gerentes e ao operador: texto, envio por push e validade (acrescenta-se às definições
-- actuais, com verificação de que cada substituição aconteceu)
do $$
declare
  v_def text;
  v_novo text;
begin
  v_def := pg_get_functiondef('texto_notificacao(text, jsonb)'::regprocedure);
  v_novo := replace(v_def,
    $s$when p_codigo = 'N45' then 'Acertos com as cozinhas por fechar'$s$,
    $s$when p_codigo = 'N45' then 'Acertos com as cozinhas por fechar' when p_codigo = 'N46' then 'Cozinha fechada com pedidos marcados'$s$);
  v_novo := replace(v_novo,
    $s$when 'N45' then format($s$,
    $s$when 'N46' then format('A %s fechou e tem %s agendado(s) ou encomenda(s) para esse tempo (o primeiro %s). Passa-os para outra cozinha ou cancela e avisa o cliente.',
                                  coalesce(p_dados ->> 'cozinha_nome', 'cozinha'), p_dados ->> 'n', p_dados ->> 'primeiro')
           when 'N45' then format($s$);
  if v_novo = v_def or (length(v_novo) - length(v_def)) < 200 then
    raise exception 'N46: texto_notificacao não tem o formato esperado';
  end if;
  execute v_novo;

  v_def := pg_get_functiondef('notificacoes_por_enviar(integer)'::regprocedure);
  v_novo := replace(v_def, $s$'N44', 'N45')$s$, $s$'N44', 'N45', 'N46')$s$);
  if v_novo = v_def then
    raise exception 'N46: notificacoes_por_enviar não tem o formato esperado';
  end if;
  execute v_novo;

  v_def := pg_get_functiondef('notificacao_valida(text, timestamptz)'::regprocedure);
  v_novo := replace(v_def, $s$when 'N45' then$s$, $s$when 'N46' then interval '1 day' when 'N45' then$s$);
  if v_novo = v_def then
    raise exception 'N46: notificacao_valida não tem o formato esperado';
  end if;
  execute v_novo;
end $$;

-- ---------------------------------------------------------------------------- B) taxa do grupo
-- Quando a cozinha começa a preparar (ou já sai) um pedido de um grupo ainda aberto, o grupo fecha:
-- a taxa reparte-se e mais ninguém entra num almoço que já está ao lume.
create or replace function pedidos_fechar_grupo_ao_preparar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.grupo_id is not null and new.estado in ('em_preparacao', 'em_entrega')
     and old.estado is distinct from new.estado
     and exists (select 1 from pedidos_grupo g where g.id = new.grupo_id and g.estado = 'aberto') then
    perform fechar_grupo_interno(new.grupo_id);
  end if;
  return null;
end $$;
revoke execute on function pedidos_fechar_grupo_ao_preparar() from public, anon, authenticated;

drop trigger if exists trg_pedidos_52_fechar_grupo on pedidos;
create trigger trg_pedidos_52_fechar_grupo after update of estado on pedidos
  for each row execute function pedidos_fechar_grupo_ao_preparar();
