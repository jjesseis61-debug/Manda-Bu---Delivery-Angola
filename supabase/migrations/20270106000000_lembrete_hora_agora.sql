-- Lembrete do almoço: o job passa a receber o «agora» (por omissão, now()). O cron chama-o como
-- antes (select public.job_n5_lembrete()); os testes passam a hora que querem, em vez de dependerem
-- da hora a que correm (às 04:00 de um dia útil não sai nenhum lembrete, e os testes antigos falhavam).
-- agendar_jobs() também passa a agendar o lembrete de meia em meia hora, para não voltar ao antigo
-- «só às 10h UTC» se alguém o correr.

drop function if exists job_n5_lembrete();

create or replace function job_n5_lembrete(p_agora timestamptz default now()) returns void
language sql security definer set search_path = public as $$
  with t as (
    select (p_agora at time zone 'Africa/Luanda')::date as dia,
           (p_agora at time zone 'Africa/Luanda')::time as hora
  )
  insert into notificacoes_fila (cliente_id, codigo, dados)
  select ci.cliente_id, 'N5',
         jsonb_build_object('prato_do_dia',
           (select string_agg(m.nome, ', ' order by m.ordem, m.nome) from cardapio m
             where m.do_dia and m.disponivel and m.deletado_em is null and m.cozinha_id = cozinha_padrao()))
    from t, codigos_indicacao ci
    join preferencias_notificacao pn on pn.cliente_id = ci.cliente_id
   where funcionalidade_activa('indicacao')
     and extract(isodow from t.dia) between 1 and 5
     and ci.ultima_partilha_em is not null and ci.deletado_em is null
     and pn.lembrete_almoco
     and coalesce(pn.lembrete_hora, time '11:00') <= t.hora
     and coalesce(pn.lembrete_hora, time '11:00') > t.hora - interval '30 minutes'
     and not exists (select 1 from notificacoes_fila n
                      where n.cliente_id = ci.cliente_id and n.codigo = 'N5'
                        and n.criado_em >= (t.dia::timestamp at time zone 'Africa/Luanda'))
     and (select count(*) from notificacoes_fila n
           where n.cliente_id = ci.cliente_id and n.codigo = 'N5'
             and n.criado_em >= (semana_de(t.dia)::timestamp at time zone 'Africa/Luanda')) < 2;
$$;
revoke execute on function job_n5_lembrete(timestamptz) from public, anon, authenticated;

create or replace function agendar_jobs()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    return 'pg_cron_ausente';
  end if;
  execute $c$select cron.schedule('mb_contadores_zona', '0 * * * *',    'select public.job_contadores_zona()')$c$;
  execute $c$select cron.schedule('mb_n6_expiracao',    '0 7 * * *',    'select public.job_n6_expiracao()')$c$;
  execute $c$select cron.schedule('mb_n5_lembrete',     '0,30 9-12 * * 1-5', 'select public.job_n5_lembrete()')$c$;
  execute $c$select cron.schedule('mb_n7_destaques',    '0 7 * * 1',    'select public.job_n7_destaques()')$c$;
  execute $c$select cron.schedule('mb_n9_avaliacao',    '*/15 * * * *', 'select public.job_n9_avaliacao()')$c$;
  execute $c$select cron.schedule('mb_grupos',          '*/5 * * * *',  'select public.job_grupos()')$c$;
  execute $c$select cron.schedule('mb_n14_pacotes',     '0 8 * * *',    'select public.job_n14_pacotes()')$c$;
  execute $c$select cron.schedule('mb_alertas_pedidos', '* * * * *',  'select public.job_alertas_pedidos()')$c$;
  execute $c$select cron.schedule('mb_estimulos_mensais', '0 6 1 * *', 'select public.job_estimulos_mensais()')$c$;
  execute $c$select cron.schedule('mb_investigacoes', '0 6 3 * *', 'select public.job_investigacoes()')$c$;
  execute $c$select cron.schedule('mb_relatorio_analista', '0 6 2 * *', 'select public.job_relatorio_analista()')$c$;
  execute $c$select cron.schedule('mb_vigilancia', '30 5 * * 1', 'select public.job_vigilancia()')$c$;
  execute $c$select cron.schedule('mb_planos_compras', '15 5 * * *', 'select public.job_planos_compras()')$c$;
  execute $c$select cron.schedule('mb_notificacoes_expiradas', '30 3 * * *', 'select public.descartar_notificacoes_expiradas()')$c$;
  execute $c$select cron.schedule('mb_limpeza_dados', '45 3 * * *', 'select public.limpar_dados()')$c$;
  return 'agendado';
end $function$;
revoke execute on function agendar_jobs() from public, anon, authenticated;
