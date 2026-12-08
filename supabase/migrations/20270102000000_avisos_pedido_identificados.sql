-- Avisos do pedido identificados (ponto 6) e atraso honesto quando a cozinha ainda não confirmou (ponto 7).
--
-- Os avisos N16 (estado do pedido), N20 (atraso) e N22 (resposta à reclamação) tinham o título
-- «Manda Bué» e não diziam de que pedido eram: quem tem dois pedidos (ou lê o aviso horas depois)
-- não sabia qual. Agora o título diz a hora e a cozinha: «Pedido das 12:40 · Cozinha da Alexandra»
-- (ou «Pedido para 05/12 às 13:00 · …» num agendado). Tocar já abria o pedido (pedido_id nos dados).
--
-- O N20 sem motivo dizia «Já avisámos a cozinha» mesmo quando a cozinha ainda não tinha confirmado
-- o pedido (quem foi avisado foi a nossa equipa, com o N18). Nesse caso o texto passa a dizer a verdade.
--
-- Em vez de mexer no corpo enorme da função (frágil com espaços), a função antiga passa a chamar-se
-- texto_notificacao_base e a texto_notificacao nova acrescenta só isto por cima.
-- NOTA para migrações futuras: textos de códigos novos vão para texto_notificacao_base.

alter function public.texto_notificacao(text, jsonb) rename to texto_notificacao_base;
revoke all on function public.texto_notificacao_base(text, jsonb) from public, anon, authenticated;
grant execute on function public.texto_notificacao_base(text, jsonb) to service_role;

create function public.titulo_aviso_pedido(p_pedido uuid)
returns text
language sql
stable
set search_path = public
as $$
  select concat_ws(' · ',
           case
             when pe.agendado_para is not null
               then 'Pedido para ' || to_char(pe.agendado_para at time zone 'Africa/Luanda', 'DD/MM "às" HH24:MI')
             when (pe.criado_em at time zone 'Africa/Luanda')::date = (now() at time zone 'Africa/Luanda')::date
               then 'Pedido das ' || to_char(pe.criado_em at time zone 'Africa/Luanda', 'HH24:MI')
             else 'Pedido de ' || to_char(pe.criado_em at time zone 'Africa/Luanda', 'DD/MM "às" HH24:MI')
           end,
           nullif(trim(k.nome), ''))
    from pedidos pe
    left join cozinhas k on k.id = pe.cozinha_id
   where pe.id = p_pedido;
$$;
revoke all on function public.titulo_aviso_pedido(uuid) from public, anon, authenticated;
grant execute on function public.titulo_aviso_pedido(uuid) to service_role;

create function public.texto_notificacao(p_codigo text, p_dados jsonb, out titulo text, out corpo text)
returns record
language plpgsql
stable
set search_path = public
as $$
declare
  v_pedido uuid;
  v_titulo text;
  v_por_confirmar boolean;
begin
  select b.titulo, b.corpo into titulo, corpo from texto_notificacao_base(p_codigo, p_dados) b;

  if p_codigo not in ('N16', 'N20', 'N22')
     or coalesce(p_dados ->> 'pedido_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return;
  end if;
  v_pedido := (p_dados ->> 'pedido_id')::uuid;

  v_titulo := titulo_aviso_pedido(v_pedido);
  if v_titulo is not null then
    titulo := v_titulo;
  end if;

  if p_codigo = 'N20' and nullif(trim(p_dados ->> 'motivo'), '') is null then
    select pe.confirmado_em is null and pe.estado = 'pendente' into v_por_confirmar from pedidos pe where pe.id = v_pedido;
    if v_por_confirmar then
      corpo := 'O teu pedido ainda está à espera que a cozinha o confirme. A nossa equipa já está a tratar disso e damos-te notícias em breve.';
    end if;
  end if;
end;
$$;
revoke all on function public.texto_notificacao(text, jsonb) from public, anon, authenticated;
grant execute on function public.texto_notificacao(text, jsonb) to service_role;
