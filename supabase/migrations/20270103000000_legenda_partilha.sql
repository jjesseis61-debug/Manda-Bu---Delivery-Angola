-- Legenda de partilha do prato: uma frase curta que diz o que é e como é feito
-- («Choco panado em farinha de trigo, frito na hora, com molho de salsa»). Vai no cartão do WhatsApp
-- e na mensagem de quem partilha, antes do preço e do desconto (pedido de um cliente: «a legenda
-- devia explicar o prato»).
-- Sem legenda escrita, usa-se a primeira frase da descrição, se for curta e não for uma lista.

alter table public.cardapio add column if not exists legenda text;
alter table public.cardapio drop constraint if exists cardapio_legenda_curta;
alter table public.cardapio add constraint cardapio_legenda_curta check (legenda is null or char_length(legenda) <= 110);

/** A legenda a mostrar: a escrita pela cozinha, ou a primeira frase da descrição (15 a 110 letras) */
create or replace function public.legenda_do_prato(p_legenda text, p_descricao text)
returns text
language sql
immutable
set search_path = public
as $$
  -- Sem ponto final: vai seguida de « · 9.000 Kz» no cartão
  select regexp_replace(coalesce(
    nullif(btrim(p_legenda), ''),
    (select f
       from (select btrim(regexp_replace(split_part(regexp_replace(coalesce(p_descricao, ''), E'[\\r\\n]+', E'\n', 'g'), E'\n', 1),
                                         '^(.*?[.!?])(\s.*)?$', '\1')) as f) x
      where char_length(f) between 15 and 110
        and f !~ '^[0-9]'                    -- lista de ingredientes («100 g de aveia…»)
        and f !~ '\.\.\.$|…$')               -- frase cortada
  ), '[.;:,\s]+$', '');
$$;

/** Legenda de um prato visível (para a mensagem de quem partilha e para o cartão do link) */
create or replace function public.legenda_partilha(p_cardapio uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select legenda_do_prato(c.legenda, c.descricao)
    from cardapio c
   where c.id = p_cardapio and c.deletado_em is null and coalesce(c.visivel_online, true);
$$;
revoke all on function public.legenda_partilha(uuid) from public;
grant execute on function public.legenda_partilha(uuid) to anon, authenticated, service_role;
