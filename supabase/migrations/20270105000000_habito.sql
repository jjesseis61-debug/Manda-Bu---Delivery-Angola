-- Hábito (Modelo Hook, analisado com os cinco especialistas): o Manda Bué quer ser «o almoço de sempre»,
-- não uma app onde se fica preso. Quatro peças no servidor (a quinta, o primeiro pedido mais curto, é só app):
--
--   1. Lembrete do almoço à hora de cada um (gatilho certo no momento certo). Continua no máximo 2 por
--      semana e pode desligar-se; quem não escolhe recebe-o às 11:00, como antes.
--   2. «Guardar o meu prato»: um prato montado no balcão fica com nome e pede-se outra vez com um toque
--      (investimento: o cliente põe algo seu na app).
--   3. Surpresa da cozinha: a cozinha marca o que tem para oferecer hoje (ex.: sobremesa das sobras) e
--      quantas; o servidor junta-a a alguns pedidos confirmados, no máximo uma vez a cada 14 dias por
--      cliente, e avisa o cliente. Nunca é prometida (recompensa variável e verdadeira). Interruptor
--      «surpresa_cozinha», desligado por defeito.
--   4. Métricas de hábito para o operador: quem pede todas as semanas, 2+ por semana, quanto tempo até
--      ao 2.º pedido. O sucesso mede-se em pedidos repetidos, não em tempo passado na app.

-- ---------------------------------------------------------------------------------------------------
-- 1. Lembrete do almoço à hora escolhida
-- ---------------------------------------------------------------------------------------------------
alter table preferencias_notificacao add column if not exists lembrete_hora time;
alter table preferencias_notificacao drop constraint if exists lembrete_hora_janela;
alter table preferencias_notificacao add constraint lembrete_hora_janela
  check (lembrete_hora is null
         or (lembrete_hora between time '10:00' and time '13:30' and extract(second from lembrete_hora) = 0
             and extract(minute from lembrete_hora) in (0, 30)));
grant update (lembrete_hora) on preferencias_notificacao to authenticated;

-- Corre de meia em meia hora (10:00–13:30 em Luanda) e avisa quem tem a hora nessa meia hora;
-- nunca duas vezes no mesmo dia e, como antes, no máximo 2 por semana
create or replace function job_n5_lembrete() returns void
language sql security definer set search_path = public as $$
  insert into notificacoes_fila (cliente_id, codigo, dados)
  select ci.cliente_id, 'N5',
         jsonb_build_object('prato_do_dia',
           (select string_agg(m.nome, ', ' order by m.ordem, m.nome) from cardapio m
             where m.do_dia and m.disponivel and m.deletado_em is null and m.cozinha_id = cozinha_padrao()))
    from codigos_indicacao ci
    join preferencias_notificacao pn on pn.cliente_id = ci.cliente_id
   where funcionalidade_activa('indicacao')
     and extract(isodow from hoje_luanda()) between 1 and 5
     and ci.ultima_partilha_em is not null and ci.deletado_em is null
     and pn.lembrete_almoco
     and coalesce(pn.lembrete_hora, time '11:00') <= (now() at time zone 'Africa/Luanda')::time
     and coalesce(pn.lembrete_hora, time '11:00') > (now() at time zone 'Africa/Luanda')::time - interval '30 minutes'
     and not exists (select 1 from notificacoes_fila n
                      where n.cliente_id = ci.cliente_id and n.codigo = 'N5'
                        and n.criado_em >= (hoje_luanda()::timestamp at time zone 'Africa/Luanda'))
     and (select count(*) from notificacoes_fila n
           where n.cliente_id = ci.cliente_id and n.codigo = 'N5'
             and n.criado_em >= inicio_semana_luanda()) < 2;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'mb_n5_lembrete') then
      perform cron.unschedule('mb_n5_lembrete');
    end if;
    -- UTC: 09:00–12:30 = 10:00–13:30 em Luanda, dias úteis
    perform cron.schedule('mb_n5_lembrete', '0,30 9-12 * * 1-5', 'select public.job_n5_lembrete()');
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------------
-- 2. Pratos guardados («O meu prato»)
-- ---------------------------------------------------------------------------------------------------
create table if not exists pratos_guardados (
  id          uuid primary key default gen_random_uuid(),
  cliente_id  uuid not null references clientes(id) on delete cascade,
  cardapio_id uuid not null references cardapio(id) on delete cascade,
  nome        text not null check (char_length(btrim(nome)) between 1 and 40),
  opcoes      uuid[] not null default '{}',
  tirados     uuid[] not null default '{}',
  criado_em   timestamptz not null default now()
);
create index if not exists pratos_guardados_cliente_idx on pratos_guardados (cliente_id, criado_em desc);
create index if not exists pratos_guardados_cardapio_idx on pratos_guardados (cardapio_id);
alter table pratos_guardados enable row level security;
-- Só pelas funções abaixo
revoke all on pratos_guardados from anon, authenticated;

/** Guarda o prato montado (até 10 por cliente; o mais antigo sai quando se guarda o 11.º) */
create or replace function guardar_prato(p_cardapio uuid, p_nome text, p_opcoes uuid[], p_tirados uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_cliente uuid := cliente_actual();
  v_id uuid;
begin
  if v_cliente is null then
    raise exception 'sem_sessao' using errcode = '42501';
  end if;
  if not exists (select 1 from cardapio where id = p_cardapio and deletado_em is null) then
    raise exception 'prato_inexistente' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_nome, ''))) not between 1 and 40 then
    raise exception 'nome_invalido' using errcode = 'P0001';
  end if;
  insert into pratos_guardados (cliente_id, cardapio_id, nome, opcoes, tirados)
  values (v_cliente, p_cardapio, btrim(p_nome), coalesce(p_opcoes, '{}'), coalesce(p_tirados, '{}'))
  returning id into v_id;
  delete from pratos_guardados
   where id in (select id from pratos_guardados where cliente_id = v_cliente
                 order by criado_em desc offset 10);
  return v_id;
end;
$$;

create or replace function apagar_prato_guardado(p_id uuid)
returns void language sql security definer set search_path = public as $$
  delete from pratos_guardados where id = p_id and cliente_id = cliente_actual();
$$;

/** Os pratos guardados do cliente, com o que é preciso para os mostrar e saber se ainda se pedem */
create or replace function meus_pratos_guardados()
returns table (id uuid, cardapio_id uuid, nome text, prato text, foto_url text, cozinha_id uuid,
               disponivel boolean, opcoes uuid[], tirados uuid[])
language sql stable security definer set search_path = public as $$
  select g.id, g.cardapio_id, g.nome, m.nome, m.foto_url, m.cozinha_id,
         m.disponivel and m.deletado_em is null and coalesce(m.visivel_online, true),
         g.opcoes, g.tirados
    from pratos_guardados g
    join cardapio m on m.id = g.cardapio_id
   where g.cliente_id = cliente_actual()
   order by g.criado_em desc;
$$;

revoke all on function guardar_prato(uuid, text, uuid[], uuid[]) from public, anon;
revoke all on function apagar_prato_guardado(uuid) from public, anon;
revoke all on function meus_pratos_guardados() from public, anon;
grant execute on function guardar_prato(uuid, text, uuid[], uuid[]) to authenticated;
grant execute on function apagar_prato_guardado(uuid) to authenticated;
grant execute on function meus_pratos_guardados() to authenticated;

-- ---------------------------------------------------------------------------------------------------
-- 3. Surpresa da cozinha
-- ---------------------------------------------------------------------------------------------------
insert into funcionalidades (chave, activa, dispositivo_id)
values ('surpresa_cozinha', false, 'servidor')
on conflict (chave) do nothing;

create table if not exists surpresas_cozinha (
  id          uuid primary key default gen_random_uuid(),
  cozinha_id  uuid not null references cozinhas(id),
  dia         date not null default hoje_luanda(),
  descricao   text not null check (char_length(btrim(descricao)) between 3 and 60),
  quantidade  int not null check (quantidade between 0 and 50),
  dadas       int not null default 0 check (dadas >= 0),
  criado_por  uuid,
  criado_em   timestamptz not null default now(),
  unique (cozinha_id, dia)
);
alter table surpresas_cozinha enable row level security;
revoke all on surpresas_cozinha from anon, authenticated;

alter table pedidos add column if not exists surpresa text;

/** A cozinha marca a surpresa de hoje (o que oferece e quantas). 0 = acabou por hoje. */
create or replace function definir_surpresa(p_cozinha uuid, p_descricao text, p_quantidade int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (pode_na_cozinha('cozinhas.gerir', p_cozinha) or pode_na_cozinha('pedidos.gerir', p_cozinha)) then
    raise exception 'sem_permissao' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_descricao, ''))) not between 3 and 60 or p_quantidade not between 0 and 50 then
    raise exception 'surpresa_invalida' using errcode = 'P0001';
  end if;
  insert into surpresas_cozinha (cozinha_id, descricao, quantidade, criado_por)
  values (p_cozinha, btrim(p_descricao), p_quantidade, auth.uid())
  on conflict (cozinha_id, dia) do update
     set descricao = excluded.descricao,
         quantidade = greatest(excluded.quantidade, surpresas_cozinha.dadas);
end;
$$;

create or replace function surpresa_hoje(p_cozinha uuid)
returns table (descricao text, quantidade int, dadas int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (pode_na_cozinha('cozinhas.gerir', p_cozinha) or pode_na_cozinha('pedidos.gerir', p_cozinha)) then
    raise exception 'sem_permissao' using errcode = '42501';
  end if;
  return query select s.descricao, s.quantidade, s.dadas from surpresas_cozinha s
                where s.cozinha_id = p_cozinha and s.dia = hoje_luanda();
end;
$$;

/** Para a cozinha: que pedidos de hoje levam surpresa (para pôr no saco) */
create or replace function surpresas_dos_pedidos()
returns table (pedido_id uuid, surpresa text)
language sql stable security definer set search_path = public as $$
  select p.id, p.surpresa
    from pedidos p
   where p.surpresa is not null
     and p.criado_em >= now() - interval '2 days'
     and (tem_permissao('pedidos.gerir') or pode_na_cozinha('pedidos.gerir', p.cozinha_id));
$$;

/** Para o cliente: a surpresa do seu pedido */
create or replace function surpresa_do_pedido(p_pedido uuid)
returns text language sql stable security definer set search_path = public as $$
  select surpresa from pedidos where id = p_pedido and cliente_id = cliente_actual();
$$;

revoke all on function definir_surpresa(uuid, text, int) from public, anon;
revoke all on function surpresa_hoje(uuid) from public, anon;
revoke all on function surpresas_dos_pedidos() from public, anon;
revoke all on function surpresa_do_pedido(uuid) from public, anon;
grant execute on function definir_surpresa(uuid, text, int) to authenticated;
grant execute on function surpresa_hoje(uuid) to authenticated;
grant execute on function surpresas_dos_pedidos() to authenticated;
grant execute on function surpresa_do_pedido(uuid) to authenticated;

/**
 * Quando a cozinha confirma um pedido: se há surpresa por dar hoje e o cliente não recebeu nenhuma nos
 * últimos 14 dias, junta-a ao pedido e avisa o cliente. Nunca é prometida: o cliente não sabe quando vem.
 */
create or replace function pedidos_surpresa() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_descricao text;
  v_cozinha   text;
begin
  if new.estado <> 'confirmado' or old.estado is not distinct from new.estado or old.estado <> 'pendente'
     or new.surpresa is not null or new.cozinha_id is null or new.cliente_id is null
     or not funcionalidade_activa('surpresa_cozinha') then
    return new;
  end if;
  if exists (select 1 from pedidos p
              where p.cliente_id = new.cliente_id and p.id <> new.id and p.surpresa is not null
                and p.criado_em > now() - interval '14 days') then
    return new;
  end if;
  update surpresas_cozinha s set dadas = s.dadas + 1
   where s.cozinha_id = new.cozinha_id and s.dia = hoje_luanda() and s.dadas < s.quantidade
  returning s.descricao into v_descricao;
  if v_descricao is null then
    return new;
  end if;
  new.surpresa := v_descricao;
  select nome into v_cozinha from cozinhas where id = new.cozinha_id;
  perform aviso_cliente(new.cliente_id, '🎁 Surpresa da cozinha',
                        format('Hoje a %s junta ao teu pedido: %s. Bom apetite!', coalesce(btrim(v_cozinha), 'cozinha'), v_descricao),
                        '/pedido/' || new.id);
  return new;
end;
$$;

revoke all on function pedidos_surpresa() from public, anon, authenticated;

drop trigger if exists trg_pedidos_60_surpresa on pedidos;
create trigger trg_pedidos_60_surpresa before update of estado on pedidos
  for each row execute function pedidos_surpresa();

-- ---------------------------------------------------------------------------------------------------
-- 4. Métricas de hábito
-- ---------------------------------------------------------------------------------------------------
/**
 * Hábito dos clientes (pedidos entregues, semanas de segunda a domingo em Luanda):
 *   semanas: as últimas 8 (a actual incluída) com clientes activos e quantos fizeram 2+ pedidos;
 *   semanais: dos clientes activos nas últimas 4 semanas completas, quantos pediram em 3 ou mais;
 *   seguidas: média de semanas seguidas com pedido de quem pediu na última semana completa;
 *   segundo: dias até ao 2.º pedido (mediana) e quantos o fizeram em 14 dias (1.º pedido há 14–180 dias).
 */
create or replace function metricas_habito()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_semana date := inicio_semana_luanda()::date;
  r jsonb;
begin
  if not (tem_permissao('analista.usar') or tem_permissao('clientes.gerir')) then
    raise exception 'sem_permissao' using errcode = '42501';
  end if;
  with ent as (
    select cliente_id, (coalesce(entregue_em, criado_em) at time zone 'Africa/Luanda')::date as dia
      from pedidos
     where estado = 'entregue_pago' and cliente_id is not null and deletado_em is null
  ),
  sem as (
    select cliente_id, semana_de(dia) as semana, count(*) as n from ent group by 1, 2
  ),
  ult8 as (
    select s::date as semana from generate_series(v_semana - 49, v_semana, interval '7 days') s
  ),
  serie as (
    select u.semana,
           count(distinct s.cliente_id) as activos,
           count(distinct s.cliente_id) filter (where s.n >= 2) as dois_mais
      from ult8 u left join sem s on s.semana = u.semana
     group by u.semana
  ),
  quatro as (
    select cliente_id, count(*) as semanas from sem
     where semana between v_semana - 28 and v_semana - 7 group by cliente_id
  ),
  -- semanas seguidas até à última semana completa (para quem pediu nela)
  base as (select cliente_id, semana from sem where semana <= v_semana - 7),
  grupos as (
    select cliente_id, semana,
           semana - (row_number() over (partition by cliente_id order by semana) * 7)::int as grupo
      from base
  ),
  seguidas as (
    select cliente_id, count(*) as n from grupos g
     where g.grupo = (select g2.grupo from grupos g2 where g2.cliente_id = g.cliente_id and g2.semana = v_semana - 7)
     group by cliente_id
  ),
  ordem as (
    select cliente_id, dia, row_number() over (partition by cliente_id order by dia) as k from ent
  ),
  primeiro as (
    select o1.cliente_id, o1.dia as d1, o2.dia as d2
      from ordem o1 left join ordem o2 on o2.cliente_id = o1.cliente_id and o2.k = 2
     where o1.k = 1 and o1.dia between hoje_luanda() - 180 and hoje_luanda() - 14
  )
  select jsonb_build_object(
    'semanas', (select coalesce(jsonb_agg(jsonb_build_object('semana', semana, 'activos', activos, 'dois_mais', dois_mais)
                                          order by semana), '[]'::jsonb) from serie),
    'activos_4', (select count(*) from quatro),
    'semanais_4', (select count(*) from quatro where semanas >= 3),
    'seguidas_media', (select round(avg(n), 1) from seguidas),
    'primeiros', (select count(*) from primeiro),
    'segundo_14', (select count(*) from primeiro where d2 is not null and d2 - d1 <= 14),
    'dias_ate_segundo', (select percentile_cont(0.5) within group (order by d2 - d1) from primeiro where d2 is not null)
  ) into r;
  return r;
end;
$$;
revoke all on function metricas_habito() from public, anon;
grant execute on function metricas_habito() to authenticated;
