#!/usr/bin/env python3
"""Verificações no fim da simulação: o dinheiro, o stock, os pacotes, o Convida e Ganha e as
notificações batem certo depois de 12 meses? Cada verificação devolve (ok, detalhe)."""
import json
import pickle
import sys
import time

import psycopg

import os
DSN = os.environ.get('SIM_DSN', 'dbname=sim port=5433 host=/var/run/postgresql user=root')

# Cada verificação: nome, SQL que devolve as linhas com PROBLEMAS (vazio = certo), explicação
VERIFICACOES = [
    ('Cada pedido entregue tem as vendas certas',
     """select p.id, p.subtotal + p.taxa_entrega - p.desconto_indicacao as final, coalesce(sum(v.valor_total), 0) as vendas
          from pedidos p left join vendas v on v.pedido_id = p.id and v.origem = 'App cliente' and v.deletado_em is null
         where p.estado in ('entregue_pago', 'estornado') and p.deletado_em is null
         group by p.id having p.subtotal + p.taxa_entrega - p.desconto_indicacao <> coalesce(sum(v.valor_total), 0)""",
     'Soma das linhas de venda = valor final do pedido (subtotal + taxa − desconto).'),
    ('Pagamentos de cada pedido somam o valor final',
     """select id from pedidos p
         where estado in ('entregue_pago', 'estornado')
           and (select coalesce(sum((x ->> 'valor')::numeric), 0) from jsonb_array_elements(p.parcelas) x)
               + credito_indicacao_usado + pago_pacote + valor_empresa + pago_antes <> subtotal + taxa_entrega - desconto_indicacao""",
     'Dinheiro/electrónico + saldo + pacote + conta da empresa/do mês + pago antes = valor final.'),
    ('Estornos compensam as vendas',
     """select p.id from pedidos p where p.estado = 'estornado'
           and (select coalesce(sum(valor_total), 0) from vendas v where v.pedido_id = p.id) <> 0""",
     'Venda original + estorno = 0.'),
    ('Pedidos não entregues não geram vendas',
     """select p.id from pedidos p join vendas v on v.pedido_id = p.id where p.estado in ('cancelado', 'pendente', 'confirmado', 'em_preparacao', 'em_entrega')""",
     'Só há venda depois de entregue e pago.'),
    ('Nenhum pedido ficou a meio',
     """select id, estado, criado_em from pedidos where estado in ('pendente', 'confirmado', 'em_preparacao', 'em_entrega')
          and criado_em < now() - interval '1 day' and coalesce(agendado_para, criado_em) < now() - interval '1 day'""",
     'Todos os pedidos de dias anteriores acabaram entregues, cancelados ou estornados (os agendados para depois contam à parte).'),
    ('Todas as caixas fechadas e com o esperado certo',
     """select c.id, c.data, c.fechamento ->> 'esperado' as esperado,
               coalesce(c.troco_inicial, 0)
               + (select coalesce(sum((x ->> 'valor')::numeric), 0) from vendas v, jsonb_array_elements(v.parcelas) x
                   where v.caixa_id = c.id and v.deletado_em is null and x ->> 'metodo' = 'Dinheiro')
               + (select coalesce(sum(preco), 0) from adesoes_pacote a where a.caixa_id = c.id and a.metodo = 'loja'
                   and a.estado in ('activa', 'reembolsada', 'terminada', 'esgotada'))
               - (select coalesce(sum((s ->> 'valor')::numeric), 0) from jsonb_array_elements(c.sangrias) s) as recalculado
          from caixa c
         where c.deletado_em is null and c.posto = 'Balcão'
           and (c.fechamento is null and c.data < (now() at time zone 'Africa/Luanda')::date
                or (c.fechamento ->> 'esperado')::numeric <> coalesce(c.troco_inicial, 0)
               + (select coalesce(sum((x ->> 'valor')::numeric), 0) from vendas v, jsonb_array_elements(v.parcelas) x
                   where v.caixa_id = c.id and v.deletado_em is null and x ->> 'metodo' = 'Dinheiro')
               + (select coalesce(sum(preco), 0) from adesoes_pacote a where a.caixa_id = c.id and a.metodo = 'loja'
                   and a.estado in ('activa', 'reembolsada', 'terminada', 'esgotada'))
               - (select coalesce(sum((s ->> 'valor')::numeric), 0) from jsonb_array_elements(c.sangrias) s))""",
     'Esperado = troco + dinheiro das vendas (incluindo estornos) + pacotes pagos na loja − sangrias.'),
    ('Comprovativos: um por pagamento electrónico, todos conferidos',
     """select p.id from pedidos p, jsonb_array_elements(p.parcelas) x
         where p.estado in ('entregue_pago', 'estornado') and x ->> 'metodo' <> 'Dinheiro'
           and not exists (select 1 from comprovativos_pagamento k where k.pedido_id = p.id
                             and k.referencia = x ->> 'referencia' and k.estado in ('conferido', 'rejeitado'))""",
     'Cada parcela electrónica tem o seu comprovativo, conferido (ou rejeitado) antes do fecho.'),
    ('Saldo do Convida e Ganha nunca negativo',
     """select c.id, saldo_disponivel_de(c.id) from clientes c where saldo_disponivel_de(c.id) < 0""",
     'Ganhos confirmados − levantamentos − saldo usado ≥ 0 para todos.'),
    ('Ganhos só dentro do período garantido e com o valor garantido',
     """select g.id from ganhos_indicacao g join ligacoes_indicacao l on l.indicado_id = g.indicado_id
          join pedidos p on p.id = g.pedido_id cross join parametros pa
         where pa.unico
           and (g.valor - case when g.motivo is null and g.valor > greatest(l.ganho_por_pedido_garantido, pa.ganho_por_pedido_ouro)
                               then pa.bonus_boas_vindas else 0 end)
               not in (l.ganho_por_pedido_garantido, greatest(l.ganho_por_pedido_garantido, pa.ganho_por_pedido_embaixador),
                       greatest(l.ganho_por_pedido_garantido, pa.ganho_por_pedido_ouro))
            or p.entregue_em > l.expira_em or l.indicador_id <> g.indicador_id""",
     'Valor = o garantido na ligação (mesmo depois de mudar o parâmetro), ou a taxa do nível para Embaixador/Ouro '
     '(nunca abaixo do garantido); nada depois do fim do período.'),
    ('Pedidos de indicados no período têm ganho',
     """select p.id from pedidos p join ligacoes_indicacao l on l.indicado_id = p.cliente_id cross join parametros pa
         where pa.unico and p.estado = 'entregue_pago' and p.entregue_em <= l.expira_em
           and not exists (select 1 from ganhos_indicacao g where g.pedido_id = p.id)
           and not (l.primeiro_pedido_id = p.id and not pa.comissao_primeiro_pedido)
           and not pedido_com_beneficio_equipa(p.id)""",
     'Cada pedido pago de um amigo, dentro do período, gera um ganho — menos o 1.º pedido (sem comissão) e os pedidos '
     'que dão benefício à equipa no trabalho.'),
    ('Estornos anulam o ganho do pedido',
     """select g.id from ganhos_indicacao g join pedidos p on p.id = g.pedido_id
         where p.estado = 'estornado' and g.estado in ('confirmado', 'em_verificacao')""",
     'Um pedido estornado não deixa ganho por pagar.'),
    ('Desconto do amigo só no primeiro pedido',
     """select l.indicado_id, count(*) from pedidos p join ligacoes_indicacao l on l.indicado_id = p.cliente_id
         where p.desconto_indicacao > 0 and p.estado <> 'cancelado' group by l.indicado_id having count(*) > 1""",
     'Cada amigo convidado recebe o desconto uma só vez.'),
    ('Levantamentos pagos não excedem os ganhos',
     """select indicador_id from pagamentos_indicacao where estado in ('pedido', 'aprovado', 'pago')
         group by indicador_id
        having sum(valor) > (select coalesce(sum(valor), 0) from ganhos_indicacao g
                              where g.indicador_id = pagamentos_indicacao.indicador_id and g.estado in ('confirmado', 'pago'))""",
     'Ninguém levantou ou gastou mais do que ganhou.'),
    ('Refeições do pacote batem com os pedidos',
     """select a.id, a.refeicoes_usadas,
               (select coalesce(sum(refeicoes_pacote), 0) from pedidos p where p.adesao_pacote_id = a.id and p.estado not in ('cancelado', 'estornado')) as nos_pedidos
          from adesoes_pacote a
         where a.refeicoes_usadas <> (select coalesce(sum(refeicoes_pacote), 0) from pedidos p
                                        where p.adesao_pacote_id = a.id and p.estado not in ('cancelado', 'estornado'))
            or a.refeicoes_usadas > a.refeicoes + a.refeicoes_oferta""",
     'Usadas = soma das refeições nos pedidos não cancelados nem estornados (esses devolvem); nunca acima do total.'),
    ('Stock: cada venda com receita descontou os ingredientes uma vez',
     """select v.id from vendas v
         where v.origem = 'App cliente' and v.prato_base_id is not null and v.qtd > 0
           and not exists (select 1 from estoque_longo_prazo e where e.venda_id = v.id and e.tipo = 'Consumo')""",
     'Consumo registado para cada venda de prato com receita.'),
    ('Stock: ingredientes tirados não foram descontados',
     """select v.id from vendas v, jsonb_array_elements_text(v.componentes_excluidos) x
          join estoque_longo_prazo e on e.produto_id = x::uuid
         where e.venda_id = v.id""",
     'O que o cliente tirou do prato não sai do stock.'),
    ('Stock: nenhum consumo repetido',
     """select venda_id, produto_id from estoque_longo_prazo where venda_id is not null group by 1, 2 having count(*) > 1""",
     'Nunca desconta duas vezes o mesmo produto da mesma venda.'),
    ('Notificações: todas têm texto',
     """select codigo, count(*) from notificacoes_fila n
         where (texto_notificacao(n.codigo, n.dados)).corpo is null group by codigo""",
     'Cada notificação gerada tem título e corpo.'),
    ('Notificações: nenhuma pendente esquecida',
     """select codigo, count(*) from notificacoes_fila where enviada_em is null and deletado_em is null
           and criado_em < now() - interval '2 days' group by codigo""",
     'As antigas foram enviadas ou descartadas por validade.'),
    ('Grupos: a taxa dividida soma a taxa da zona',
     """select g.id from pedidos_grupo g join pontos_entrega pe on pe.id = g.ponto_entrega_id join zonas z on z.id = pe.zona_id
         where g.estado <> 'cancelado' and g.estado <> 'aberto'
           and (select coalesce(sum(taxa_entrega), 0) from pedidos p where p.grupo_id = g.id and p.estado <> 'cancelado') <> round(z.taxa)
           and exists (select 1 from pedidos p where p.grupo_id = g.id and p.estado <> 'cancelado')""",
     'Os colegas dividem a taxa de entrega e a soma é a taxa da zona.'),
    ('Grupos: nenhum ficou aberto',
     """select id from pedidos_grupo where estado = 'aberto' and prazo_adesao < now()""",
     'Todos os grupos fecham no prazo (tarefa job_grupos).'),
    ('Doses do dia nunca abaixo de zero',
     """select c.id, c.nome, c.doses_dia, (select coalesce(sum((i ->> 'qtd')::int), 0) from pedidos p, jsonb_array_elements(p.itens) i
             where i ->> 'cardapio_id' = c.id::text and p.estado <> 'cancelado' and p.criado_em >= c.doses_definidas_em
               and (p.criado_em at time zone 'Africa/Luanda')::date = (c.doses_definidas_em at time zone 'Africa/Luanda')::date) as pedidas
          from cardapio c where c.doses_dia is not null
           and c.doses_dia < (select coalesce(sum((i ->> 'qtd')::int), 0) from pedidos p, jsonb_array_elements(p.itens) i
             where i ->> 'cardapio_id' = c.id::text and p.estado <> 'cancelado' and p.criado_em >= c.doses_definidas_em
               and (p.criado_em at time zone 'Africa/Luanda')::date = (c.doses_definidas_em at time zone 'Africa/Luanda')::date)""",
     'Nunca se vendeu mais do que as doses lançadas no dia.'),
    ('Cancelamentos com justificação certa',
     """select id from pedidos where estado = 'cancelado' and (cancelado_por is null or justificacao_cancelamento(id) is null)""",
     'Cada cancelamento regista quem cancelou e tem a justificação para o cliente.'),
    ('Contas apagadas ficaram anónimas',
     """select id from clientes where deletado_em is not null and (nome !~ '^Cliente removido' and nome is not null and telefone is not null)""",
     'Sem nome nem telefone depois de apagar a conta (os pedidos e as vendas ficam).'),
    ('Reclamações das avaliações baixas',
     """select a.id from avaliacoes a where a.estrelas <= 2 and not exists (select 1 from reclamacoes r where r.pedido_id = a.pedido_id)""",
     'Cada avaliação de 1 ou 2 estrelas abre uma reclamação.'),
    # ---- Funcionalidades novas (grupos em casa, pagar antes, agendados, encomendas, equipas, condomínio,
    #      testes A/B, acertos, estafetas e salários)
    ('Pagar antes: o pago no pedido é o que as Finanças confirmaram',
     """select p.id from pedidos p
         where p.pago_antes <> coalesce((select sum(a.valor) from pagamentos_antecipados a
                                          where a.pedido_id = p.id and a.estado = 'confirmado'), 0)""",
     'Só conta como pago antes o que foi confirmado; os rejeitados não descontam nada.'),
    ('Pagar antes: nenhuma referência usada duas vezes',
     """select referencia_chave from pagamentos_antecipados where estado <> 'rejeitado' group by 1 having count(*) > 1""",
     'A mesma referência Multicaixa/Unitel Money não paga dois pedidos.'),
    ('Encomendas aceites viram um pedido agendado com o preço aprovado',
     """select e.id from encomendas e left join pedidos p on p.id = e.pedido_id
         where e.estado = 'confirmada' and (p.id is null or p.agendado_para is null or p.subtotal <> e.preco)""",
     'Cada encomenda aceite pelo cliente tem pedido, hora marcada e o preço que o operador aprovou.'),
    ('Encomendas: nenhuma ficou esquecida',
     """select id, estado from encomendas where estado not in ('confirmada', 'recusada', 'cancelada')
          and criado_em < now() - interval '3 days'""",
     'Todas as encomendas tiveram resposta (aceite, recusada ou cancelada).'),
    ('Equipas: no máximo um almoço por colega por dia na conta do mês',
     """select p.cliente_id, g.dia_equipa from pedidos p join pedidos_grupo g on g.id = p.grupo_id
         where g.equipa_id is not null and p.estado <> 'cancelado' and p.valor_empresa > 0
         group by 1, 2 having count(*) > 1""",
     'O limite diário da conta do mês foi respeitado.'),
    ('Equipas: conta do mês de cada colega dentro do limite',
     """select p.cliente_id, date_trunc('month', p.criado_em) from pedidos p join pedidos_grupo g on g.id = p.grupo_id
          join equipas e on e.id = g.equipa_id
         where p.estado = 'entregue_pago' group by 1, 2, e.limite_mensal having sum(p.valor_empresa) > e.limite_mensal""",
     'Nenhum colega passou o limite mensal da conta.'),
    ('Equipas: benefício só desbloqueia depois de o colega pagar o mês',
     """select b.id from equipa_beneficios b
         where b.estado in ('desbloqueado', 'pago')
           and coalesce((select sum(valor) from contas_mes_pagamentos c where c.equipa_id = b.equipa_id and c.cliente_id = b.cliente_id
                          and c.mes = b.mes and c.estado = 'confirmado'), 0)
             < (select coalesce(sum(p.valor_empresa), 0) from pedidos p join pedidos_grupo g on g.id = p.grupo_id
                 where g.equipa_id = b.equipa_id and p.cliente_id = b.cliente_id and p.estado = 'entregue_pago'
                   and date_trunc('month', g.dia_equipa) = b.mes)""",
     'A responsável só recebe o benefício do que os colegas já pagaram.'),
    ('Equipas: pedidos com benefício não dão também ganha-ganha',
     """select b.pedido_id from equipa_beneficios b join ganhos_indicacao g on g.pedido_id = b.pedido_id where b.estado <> 'anulado'""",
     'O mesmo almoço não paga duas vezes (benefício da equipa e Convida e Ganha).'),
    ('Condomínio: membros activos nunca passam as vagas',
     """select c.id from condominios c
         where (select count(*) from condominio_membros m where m.condominio_id = c.id and m.estado = 'activo') > c.vagas""",
     'A lista de espera segura quem chega depois de as vagas acabarem.'),
    ('Condomínio: a cozinha do condomínio só serve moradores',
     """select p.id from pedidos p join condominios c on c.cozinha_id = p.cozinha_id
         where p.estado <> 'cancelado'
           and not exists (select 1 from condominio_membros m where m.condominio_id = c.id and m.cliente_id = p.cliente_id
                            and m.criado_em <= p.criado_em and (m.removido_em is null or m.removido_em > p.criado_em))""",
     'Ninguém de fora do condomínio pediu à cozinha do condomínio.'),
    ('Testes A/B: cada cliente fica sempre no mesmo grupo',
     """select experiencia, cliente_id from experiencia_visitas group by 1, 2 having count(distinct variante) > 1""",
     'A variante A ou B não muda de dia para dia.'),
    ('Testes A/B: grupos equilibrados',
     """select experiencia from experiencia_visitas group by 1
        having abs(count(distinct cliente_id) filter (where variante = 'A') - count(distinct cliente_id) filter (where variante = 'B'))
               > 0.3 * count(distinct cliente_id)""",
     'A e B têm um número parecido de clientes (diferença até 30%).'),
    ('Acertos: nenhuma cozinha recebeu mais do que o saldo da semana',
     """select a.id from acertos_cozinha a
         where (select coalesce(sum(valor), 0) from acertos_pagamentos x where x.acerto_id = a.id and x.deletado_em is null) > abs(a.saldo)""",
     'Os pagamentos de cada acerto não passam o saldo.'),
    ('Acertos: uma semana fechada uma só vez por cozinha',
     """select cozinha_id, semana_inicio from acertos_cozinha where deletado_em is null group by 1, 2 having count(*) > 1""",
     'Sem acertos repetidos.'),
    ('Estafetas: cada mês pago uma vez',
     """select funcionario_id, mes from estafetas_mes where pago_em is not null group by 1, 2 having count(*) > 1""",
     'Sem pagamentos repetidos aos estafetas.'),
    ('Salários: folha fechada e toda paga, líquido = bruto − INSS − IRT',
     """select l.id from rh_folha_linhas l join rh_folhas f on f.mes = l.mes
         where f.estado = 'fechada' and (l.pago_em is null or l.liquido <> l.bruto - l.inss_trabalhador - l.irt - coalesce(l.descontos, 0))""",
     'Cada linha da folha fechada foi paga e as contas do recibo batem.'),
    ('Todas as reclamações decididas',
     """select id from reclamacoes where estado = 'aberta' and criado_em < now() - interval '2 days'""",
     'O gerente respondeu a todas.'),
]


def correr(bd):
    resultados = []
    for nome, sql, explicacao in VERIFICACOES:
        t = time.perf_counter()
        try:
            with bd.transaction():
                linhas = bd.execute(sql).fetchall()
            ok = not linhas
            resultados.append({'nome': nome, 'ok': ok, 'problemas': len(linhas), 'exemplos': [list(map(str, l)) for l in linhas[:5]],
                               'explicacao': explicacao, 'segundos': round(time.perf_counter() - t, 2)})
        except psycopg.Error as e:
            resultados.append({'nome': nome, 'ok': False, 'problemas': -1, 'exemplos': [str(e).strip()[:300]],
                               'explicacao': explicacao, 'segundos': round(time.perf_counter() - t, 2)})
    return resultados


if __name__ == '__main__':
    with psycopg.connect(DSN) as bd:
        for r in correr(bd):
            print(('OK   ' if r['ok'] else 'FALHA'), r['nome'], '' if r['ok'] else r['problemas'], r['exemplos'][:2] if not r['ok'] else '')
