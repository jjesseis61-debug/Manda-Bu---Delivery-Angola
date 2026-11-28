#!/usr/bin/env python3
"""Teste de 3 meses com 100 clientes e TODAS as funcionalidades, numa base de dados local.

Usa o mesmo motor da simulação de 12 meses (relógio do Postgres a avançar, cada pessoa com o seu
papel e as regras de acesso). Além do que a simulação do ano já fazia, junta o que veio depois:
grupos em casa (família e vizinhos) e pagar antes, pedidos agendados com confirmação de presença,
receitas e encomendas, campanhas da cozinha, condomínio com lista de espera, Junta Bué no trabalho
(equipa, conta do mês, refeições extra, acordo e benefício), testes A/B, selos, entrega grátis,
visitante com link do convite, despesas, acertos semanais com as cozinhas, pagamento dos
estafetas, folha de salários (RH) e campanha de reconquista.

Uso: trimestre.py [dias] [dsn]     (por defeito 90 dias)
"""
import pickle
import sys
import time
from datetime import date, timedelta

from motor import BD, ErroNegocio, Jsonb, luanda, novo_id
from mundo import CENTROS, R
import operacao
from operacao import Operacao
from simular import Simulacao

INICIO = date(2027, 1, 4)   # segunda-feira
MAX_CLIENTES = 100
LIMITE_ORGANICO = 62   # até ao dia 50 guarda lugares para as empresas, o condomínio, a equipa e o teste de fraude
# Regras que a app mostra (não são falhas): o condomínio não tem grupos; um almoço por dia na conta do mês
operacao.ESPERADOS_PEDIDO = operacao.ESPERADOS_PEDIDO + ('condominio_sem_grupos', 'limite_refeicoes_dia')
ESTADO = '/tmp/claude-0/sim/estado_trimestre.pkl'

RECEITAS = [('Muamba de galinha', 'Muamba de galinha à moda de Malanje'),
            ('Calulu de peixe', 'Calulu de peixe seco com funge'),
            ('Carne guisada', 'Carne guisada de domingo')]


def mes_de(d):
    return date(d.year, d.month, 1)


class Trimestre(Simulacao):
    def __init__(self, bd, dias):
        Operacao.__init__(self, bd, INICIO, dias)
        from motor import Agenda
        self.agenda = Agenda()
        self.ligadas = {'indicacao', 'avaliacoes', 'destaques'}
        self.padrao = None
        self.mensal = []
        self.diario = []
        self.rh = None
        self.receitas = {}            # titulo -> id
        self.equipa = None            # {'id', 'ponto', 'membros': [...], 'responsavel'}
        self.condominio = None        # {'id', 'codigo', 'cozinha', 'membros': [...]}
        self.registo = {k: 0 for k in (
            'grupos_familia', 'grupos_vizinhos', 'pagar_antes', 'pagar_antes_rejeitados', 'agendados', 'presencas',
            'reagendados', 'encomendas', 'encomendas_aceites', 'visitas_receita', 'quero_receita', 'visitas_ab',
            'visitante', 'pedidos_equipa', 'pedidos_por_colega', 'colega_recusou', 'extras', 'contas_pagas',
            'condominio_entradas', 'despesas', 'acertos', 'pagamentos_acerto', 'estafetas_pagos', 'salarios_pagos',
            'reconquista', 'selos_vistos', 'campanhas', 'agendados_na_pausa')}

    # ================================================================== população: 100 clientes
    def novo_cliente(self, *a, **k):
        if len(self.clientes) >= MAX_CLIENTES:
            return None
        return super().novo_cliente(*a, **k)

    def novos_clientes(self, n):
        """Até ao dia 45 chegam clientes por si e por convite; depois a base fica nos 100."""
        limite = LIMITE_ORGANICO if n <= 50 else MAX_CLIENTES
        for d in self.clientes.values():   # alguns deixam de pedir
            if d['activo'] and R.random() < 0.003:
                d['freq'] *= 0.3
        if len(self.clientes) >= limite:
            return
        for _ in range(R.randint(0, 2)):
            if len(self.clientes) < limite:
                self.novo_cliente()
        for c, d in list(self.clientes.items()):
            if len(self.clientes) >= limite:
                break
            if d['activo'] and d['convida'] and d['pedidos'] > 0 and R.random() < 0.04:
                self.novo_cliente(indicador=c, zona=d['zona'] if R.random() < 0.6 else None)

    # ================================================================== arranque com RH e finanças
    def arranque(self):
        super().arranque()
        bd = self.bd
        adm = self.func(self.admin)
        # As Finanças passam a tratar também de acertos, empresas, estafetas, salários e despesas
        bd.executar('arranque', None, """update direcoes set permissoes = permissoes || %s
                                         where id = (select direcao_id from funcionarios where id = %s)""",
                    (Jsonb({p: True for p in ('financas.acertos', 'financas.empresas', 'financas.estafetas',
                                              'financas.salarios', 'financas.compensacoes', 'financas.resultados',
                                              'financas.faturas', 'clientes.gerir')}), self.financeiro))
        self.rh = self.criar_funcionario('Marta Recursos Humanos', ['rh.gerir', 'rh.salarios'])
        self.rh_contratos()
        # Receitas publicadas e ligadas aos pratos que as servem
        ligar = lambda *k: [bd.executar('alterar_funcionalidade', adm, 'select alterar_funcionalidade(%s, true)', (x,))
                            or self.ligadas.add(x) for x in k]
        ligar('receitas', 'selos', 'como_chegar', 'teste_fotos_inicio', 'teste_balcao_recipientes')
        for prato, titulo in RECEITAS:
            self.receitas[titulo] = bd.executar('receita', adm, """
                insert into receitas (titulo, corpo, estado, publicado_em) values (%s, %s, 'publicada', now()) returning id""",
                                                (titulo, f'Como fazer {prato.lower()} em casa.'), um=True)
        self.ligar_receitas()
        self.facto('Arranque: receitas publicadas, selos, «Como chegar» e dois testes A/B (fotos no início e balcão)')

    def ligar_receitas(self):
        adm = self.func(self.admin)
        for prato, titulo in RECEITAS:
            ids = [k['cardapio'][prato] for k in self.cozinhas.values() if prato in k['cardapio']]
            self.bd.executar('receita_guardar_pratos', adm, 'select receita_guardar_pratos(%s, %s)',
                             (self.receitas[titulo], ids))

    def rh_contratos(self):
        """Fichas e contratos de quem trabalha (gerentes com contrato, estafetas como prestadores)."""
        rh = self.func(self.rh)
        mes = mes_de(self.dia)
        for f, d in self.funcionarios.items():
            if d.get('rh'):
                continue
            d['rh'] = True
            estafeta = d['nome'].startswith('Estafeta')
            self.bd.executar('rh_guardar_ficha', rh, 'select rh_guardar_ficha(%s, %s)',
                             (f, Jsonb({'nif': f'00{R.randint(1000000, 9999999)}LA0{R.randint(10, 99)}',
                                        'inss_numero': str(R.randint(100000, 999999)), 'data_admissao': str(self.dia)})))
            self.bd.executar('rh_guardar_contrato', rh, 'select rh_guardar_contrato(%s)', (Jsonb(
                {'funcionario_id': str(f), 'tipo': 'prestacao_servicos', 'inicio': str(self.dia), 'salario_base': 30000}
                if estafeta else
                {'funcionario_id': str(f), 'tipo': 'indeterminado', 'funcao': d['nome'].split(' ')[0],
                 'inicio': str(mes - timedelta(days=30)), 'salario_base': R.choice([150000, 180000, 220000]),
                 'subsidio_alimentacao': 25000, 'subsidio_transporte': 30000}),))
            if estafeta:
                self.bd.executar('definir_remuneracao_estafeta', self.func(self.financeiro),
                                 'select definir_remuneracao_estafeta(%s, %s, %s, %s)', (f, 60000, 1500, 150))

    def abrir_cozinha(self, coz, nome, existente=False):
        coz = super().abrir_cozinha(coz, nome, existente)
        # Comissão da plataforma combinada com a cozinha (entra nos acertos semanais)
        self.bd.executar('cozinha_comissao', None, 'update cozinhas set comissao_percent = 15 where id = %s', (coz,))
        self.bd.executar('cozinha_local', None, """insert into cozinhas_localizacao (cozinha_id, lat, lng)
                                                  values (%s, %s, %s) on conflict do nothing""",
                         (coz, -8.92 + R.uniform(-0.05, 0.05), 13.2 + R.uniform(-0.05, 0.05)))
        if self.rh:
            self.rh_contratos()
        if self.receitas:
            self.ligar_receitas()
        return coz

    # ================================================================== calendário dos 3 meses
    def marcos(self, n):
        adm = self.func(self.admin)
        fin = self.func(self.financeiro)
        bd = self.bd

        def ligar(*chaves):
            for k in chaves:
                bd.executar('alterar_funcionalidade', adm, 'select alterar_funcionalidade(%s, true)', (k,))
                self.ligadas.add(k)
            self.facto('Ligado: ' + ', '.join(chaves))

        if n == 7:
            ligar('reconhecimento_equipa', 'contadores_zona', 'pessoas_como_tu', 'pacotes')
            for nome, ref, of, val, preco, val_d in (('Pacote Semana', 5, 0, 4000, 19000, 10),
                                                     ('Pacote Mês', 20, 2, 4000, 76000, 35)):
                self.pacotes.append(bd.executar('pacote', fin, """
                    insert into pacotes (nome, descricao, refeicoes, refeicoes_oferta, valor_refeicao, preco, validade_dias)
                    values (%s, %s, %s, %s, %s, %s, %s) returning id""",
                                                (nome, f'{ref} almoços', ref, of, val, preco, val_d), um=True))
        if n == 10:
            self.facto('A cozinha passa a lançar doses do dia da muamba às sextas')
        if n == 14:
            ligar('multi_cozinha', 'pedidos_grupo', 'perfil_cozinha')
            self.abrir_cozinha(None, 'Cozinha Vida Pacífica')
            for nome, zona in (('BFA Maianga', 'Maianga'), ('Escola Kilamba', 'Kilamba')):
                emp = self.nova_empresa(nome, zona)
                for _ in range(R.randint(4, 6)):
                    self.novo_cliente(zona=zona, empresa=emp)
            self.facto('Grupos em casa: família (cada um paga) e vizinhos (quem recebe paga)')
        if n == 21:
            ligar('pratos_montaveis', 'acompanhamento_entrega', 'compromisso_agendados')
            self.criar_montavel()
            self.facto('Pedidos agendados para o dia seguinte, com confirmação de presença')
        if n == 28:
            ligar('campanhas', 'encomendas')
            coz = self.padrao
            k = self.cozinhas[coz]
            bd.executar('guardar_campanha', adm, 'select guardar_campanha(%s)', (Jsonb({
                'nome': 'Muamba da semana', 'cozinha_id': str(coz), 'tipo': 'percentagem', 'valor': 20,
                'cardapio_ids': [str(k['cardapio']['Muamba de galinha'])],
                'fim': str(self.dia + timedelta(days=14))}),))
            self.registo['campanhas'] += 1
            bd.executar('alterar_parametros', adm, 'select alterar_parametros(%s)', (Jsonb({'entrega_gratis_acima': 12000}),))
            self.facto('Campanha «Muamba da semana» (−20%, 2 semanas), encomendas para festas e entrega grátis acima de 12.000 Kz')
        if n == 35:
            ligar('condominios')
            self.montar_condominio()
        if n == 42:
            ligar('equipas_trabalho')
            self.montar_equipa()
        if n == 50:
            self.montar_fraude()
        if n == 55:
            bd.executar('alterar_parametros', adm, 'select alterar_parametros(%s)', (Jsonb({'ganho_por_pedido': 150}),))
            self.facto('Convida e Ganha: ganho por pedido 100 → 150 Kz (só para as novas ligações)')
        if n == 60:
            for k in self.cozinhas.values():
                bd.executar('mudar_preco', adm, 'update cardapio set preco = 4800 where id = %s', (k['cardapio']['Muamba de galinha'],))
            self.facto('Preço da muamba: 4500 → 4800 Kz')
            # Reconquista: quem não pede há 14 dias recebe um aviso (com grupo de controlo)
            r = bd.executar('reconquista', adm, 'select enviar_campanha_reconquista(%s, %s, null, %s, %s, null, %s)',
                            (14, None, 'Temos saudades tuas', 'A muamba de sexta está à tua espera.', 20), um=True)
            self.registo['reconquista'] += 1
            self.facto(f'Campanha de reconquista enviada: {r}')
        if n == 70:
            c = R.choice([c for c, d in self.clientes.items() if d['activo'] and d['pedidos'] > 0 and not d.get('equipa')
                          and not d.get('condominio') and not d['fraude_de'] and c not in self.injectados['fraude']])
            bd.executar('apagar_conta', self.cli(c), 'select apagar_conta()')
            self.clientes[c]['activo'] = False
            self.facto(f'Um cliente apagou a conta ({self.clientes[c]["pedidos"]} pedidos feitos)')
        if n == 75:   # a 2.ª cozinha fecha 3 dias (falta de gás) e volta
            coz = list(self.cozinhas)[1]
            g = self.func(self.cozinhas[coz]['gerente'])
            bd.executar('abrir_fechar_cozinha', g, 'select abrir_fechar_cozinha(%s, false, %s)',
                        (coz, luanda(self.dia + timedelta(days=3), 9, 0)))
            self.cozinhas[coz]['pausada'] = True
            for d in self.clientes.values():   # os clientes desta cozinha passam a pedir na principal
                if d.get('cozinha') == coz:
                    d['cozinha'] = self.padrao
            # Achado: o fecho não avisa ninguém dos agendados e encomendas já aceites para esses dias
            presos = bd.valor("""select count(*) from pedidos where cozinha_id = %s and estado = 'confirmado'
                                   and agendado_para < %s""", (coz, luanda(self.dia + timedelta(days=3), 9, 0)))
            self.registo['agendados_na_pausa'] = presos
            self.facto(f'{self.cozinhas[coz]["nome"]} fechada 3 dias (sem gás); {presos} agendado(s)/encomenda(s) '
                       'já aceites para esses dias ficaram confirmados sem aviso')
        if n == 78:
            coz = list(self.cozinhas)[1]
            bd.executar('abrir_fechar_cozinha', self.func(self.cozinhas[coz]['gerente']),
                        'select abrir_fechar_cozinha(%s, true)', (coz,))
            self.cozinhas[coz]['pausada'] = False
            self.facto(f'{self.cozinhas[coz]["nome"]} reabre')

    # ================================================================== condomínio
    def montar_condominio(self):
        bd, adm = self.bd, self.func(self.admin)
        coz = self.abrir_cozinha(None, 'Cozinha do Condomínio Jardim do Éden')
        lat, lng = CENTROS['Talatona']
        cid = bd.executar('guardar_condominio', adm, 'select guardar_condominio(%s)', (Jsonb({
            'nome': 'Jardim do Éden', 'cozinha_id': str(coz), 'zona_id': str(self.zonas['Talatona']),
            'centro_lat': lat, 'centro_lng': lng, 'raio_m': 400, 'vagas': 10, 'lista_espera': True}),), um=True)
        codigo = bd.valor('select codigo from condominios where id = %s', (cid,))
        self.condominio = {'id': cid, 'codigo': codigo, 'cozinha': coz, 'membros': []}
        # Moradores: 12 pessoas novas (2 ficam na lista de espera) e 2 clientes que já usavam a app
        moradores = []
        for _ in range(12):
            c = self.novo_cliente(zona='Talatona')
            if c:
                moradores.append(c)
        moradores += R.sample([c for c, d in self.clientes.items() if d['zona'] == 'Talatona' and d['activo']
                               and c not in moradores], 2)
        for i, c in enumerate(moradores):
            d = self.clientes[c]
            ponto = bd.executar('ponto_entrega', self.cli(c), """
                insert into pontos_entrega (tipo, lat, lng, zona_id, referencia, dispositivo_id)
                values ('residencial', %s, %s, %s, %s, %s) returning id""",
                                (lat + R.uniform(-0.001, 0.001), lng + R.uniform(-0.001, 0.001), self.zonas['Talatona'],
                                 f'Jardim do Éden, bloco {"ABC"[i % 3]}', d['dispositivo']), um=True)
            bd.executar('endereco', self.cli(c), """
                insert into enderecos_cliente (cliente_id, ponto_entrega_id, nome, principal, dispositivo_id)
                values (%s, %s, 'Condomínio', false, %s)""", (c, ponto, d['dispositivo']))
            try:
                r = bd.executar('condominio_pedir_entrada', self.cli(c), 'select condominio_pedir_entrada(%s, %s, %s)',
                                (codigo, f'Bloco {"ABC"[i % 3]}', str(10 + i)), um=True)
            except ErroNegocio:
                continue
            self.registo['condominio_entradas'] += 1
            d['condominio'] = ponto
            d['ponto_casa'], d['ponto'] = d['ponto'], ponto
            d['cozinha'] = coz
            if r == 'activo':
                self.condominio['membros'].append(c)
            else:
                d['espera'] = True
        # Campanha só para membros às sextas
        bd.executar('guardar_campanha', adm, 'select guardar_campanha(%s)', (Jsonb({
            'nome': 'Sexta no Jardim', 'condominio_id': str(cid), 'tipo': 'percentagem', 'valor': 15,
            'so_membros': True, 'limite_por_cliente': 2}),))
        self.registo['campanhas'] += 1
        self.facto(f'Condomínio Jardim do Éden: {len(self.condominio["membros"])} moradores activos (10 vagas) e '
                   f'{sum(1 for c in moradores if self.clientes[c].get("espera"))} na lista de espera; campanha só para membros')

    def sair_do_condominio(self):
        """Um morador muda de casa: a cozinha remove-o e entra o primeiro da lista de espera."""
        cond = self.condominio
        if not cond or not cond['membros']:
            return
        c = cond['membros'].pop(0)
        m = self.bd.valor('select id from condominio_membros where condominio_id = %s and cliente_id = %s', (cond['id'], c))
        self.bd.executar('condominio_decidir_membro', self.func(self.cozinhas[cond['cozinha']]['gerente']),
                         'select condominio_decidir_membro(%s, %s)', (m, 'remover'))
        self.clientes[c].pop('condominio', None)
        self.clientes[c]['ponto'] = self.clientes[c].pop('ponto_casa')
        self.clientes[c]['cozinha'] = self.padrao
        for e, d in self.clientes.items():
            if d.get('espera') and self.bd.valor("""select estado from condominio_membros
                                                    where condominio_id = %s and cliente_id = %s""", (cond['id'], e)) == 'activo':
                d.pop('espera')
                cond['membros'].append(e)
        self.facto('Um morador saiu do condomínio; a vaga passou para a lista de espera')

    # ================================================================== Junta Bué no trabalho
    def montar_equipa(self):
        bd = self.bd
        emp = self.nova_empresa('Unitel Talatona', 'Talatona')
        resp = next(c for c, d in self.clientes.items() if d['empresa'] == emp)
        colegas = [resp]
        for _ in range(7):
            c = self.novo_cliente(zona='Talatona', empresa=emp)
            if c:
                colegas.append(c)
        coz = self.padrao
        eid = bd.executar('criar_equipa', self.cli(resp), 'select criar_equipa(%s, %s, %s, %s, %s)',
                          ('Contabilidade Unitel', emp, coz, '12:30', 90), um=True)
        self.equipa = {'id': eid, 'ponto': emp, 'responsavel': resp, 'membros': [resp], 'cozinha': coz}
        self.clientes[resp]['equipa'] = eid
        for c in colegas[1:]:
            codigo = bd.valor('select codigo from codigos_indicacao where cliente_id = %s', (c,))
            bd.executar('equipa_convidar', self.cli(resp), 'select equipa_convidar(%s, %s)', (eid, codigo), um=True)
            aceita = R.random() < 0.9
            bd.executar('equipa_responder', self.cli(c), 'select equipa_responder(%s, %s, %s, %s)',
                        (eid, aceita, R.random() < 0.6, R.random() < 0.3))
            if aceita:
                self.equipa['membros'].append(c)
                self.clientes[c]['equipa'] = eid
        fin = self.func(self.financeiro)
        bd.executar('definir_equipa', fin, 'select definir_equipa(%s, %s, %s, %s)', (eid, 90000, 'plataforma', True))
        acordo = bd.executar('propor_acordo_equipa', fin, 'select propor_acordo_equipa(%s, %s)', (eid, 'plataforma'), um=True)
        bd.executar('aceitar_acordo_equipa', self.func(self.cozinhas[coz]['gerente']), 'select aceitar_acordo_equipa(%s)', (acordo,))
        self.facto(f'Junta Bué no trabalho: equipa «Contabilidade Unitel» com {len(self.equipa["membros"])} colegas, '
                   'conta do mês (limite 90.000 Kz) e acordo com a cozinha (3% / 5% / 10%)')

    def equipa_do_dia(self):
        """Depois de o servidor abrir o grupo do dia, os colegas pedem (alguns pelo colega) e a cozinha entrega."""
        e = self.equipa
        bd = self.bd
        dia = bd.agora.date()
        gid = bd.valor("select id from pedidos_grupo where equipa_id = %s and dia_equipa = %s and estado <> 'cancelado'",
                       (e['id'], dia))
        if not gid:
            return
        g = {'id': gid, 'cozinha': e['cozinha'], 'membros': []}
        for c in e['membros']:
            if not self.clientes[c]['activo'] or R.random() > 0.8:
                continue
            self.agenda.marcar(bd.agora + timedelta(minutes=R.randint(5, 100)), self.equipa_pedir, c, g)
        if R.random() < 0.15:   # um colega pede refeições extra para uma visita
            c = R.choice(e['membros'])
            self.agenda.marcar(bd.agora + timedelta(minutes=10), self.equipa_extra, c)
        self.agenda.marcar(luanda(dia, 11, 52), self.grupo_cozinha, g, 'confirmado')
        self.agenda.marcar(luanda(dia, 12, 0), self.grupo_cozinha, g, 'em_preparacao')
        self.agenda.marcar(luanda(dia, 12, 15), self.grupo_cozinha, g, 'em_entrega')
        self.agenda.marcar(luanda(dia, 12, 35), self.grupo_entregar, g)

    def equipa_pedir(self, c, g):
        e = self.equipa
        bd = self.bd
        # Às vezes a responsável pede pelo colega (se ele autorizou)
        if c != e['responsavel'] and R.random() < 0.2 and \
                bd.valor('select pode_pedir from equipa_membros where equipa_id = %s and cliente_id = %s', (e['id'], c)):
            itens = self.itens_do_carrinho(g['cozinha'])
            try:
                pid = bd.executar('pedir_por_colega', self.cli(e['responsavel']), 'select pedir_por_colega(%s, %s, %s)',
                                  (e['id'], c, Jsonb(itens)), esperados=('limite_refeicoes_dia', 'limite_mensal', 'grupo_fechado',
                                                                         'ja_pediu_hoje', 'sem_grupo_hoje'), um=True)
            except ErroNegocio:
                return
            self.registo['pedidos_por_colega'] += 1
            self.clientes[c]['pedidos'] += 1
            self.pedidos_dia += 1
            if R.random() < 0.1:   # o colega já tinha almoço: recusa
                bd.executar('recusar_pedido_colega', self.cli(c), 'select recusar_pedido_colega(%s)', (pid,))
                self.registo['colega_recusou'] += 1
                return
            g['membros'].append(pid)
            return
        pid = self.fazer_pedido(c, g['cozinha'], grupo=g)
        if pid:
            self.registo['pedidos_equipa'] += 1
            g['membros'].append(pid)

    def equipa_extra(self, c):
        e = self.equipa
        try:
            x = self.bd.executar('pedir_refeicoes_extra', self.cli(c), 'select pedir_refeicoes_extra(%s, %s, %s)',
                                 (e['id'], R.randint(1, 3), 'Visita de um cliente ao escritório'),
                                 esperados=('extra_pendente', 'sem_grupo_hoje'), um=True)
        except ErroNegocio:
            return
        self.registo['extras'] += 1
        self.agenda.marcar(self.bd.agora + timedelta(minutes=R.randint(5, 30)), self.decidir_extra, x)

    def decidir_extra(self, x):
        q = self.bd.valor('select quantidade from equipa_extras where id = %s', (x,))
        self.bd.executar('decidir_extra', self.func(self.cozinhas[self.equipa['cozinha']]['gerente']),
                         'select decidir_extra(%s, %s)', (x, q if R.random() < 0.8 else 0))

    def contas_do_mes(self):
        """Dia 2: cada colega paga a conta do mês anterior; as Finanças confirmam; o benefício é pago à responsável."""
        e = self.equipa
        if not e:
            return
        bd = self.bd
        mes = mes_de(bd.agora.date() - timedelta(days=5))
        for c in e['membros']:
            if not self.clientes[c]['activo']:
                continue
            conta = self.tentar('conta_mes', self.cli(c), 'select conta_mes(%s, %s, %s)', (e['id'], c, mes), um=True)
            falta = int((conta or {}).get('em_falta') or 0)
            if falta <= 0:
                continue
            if R.random() < 0.15:   # paga em dinheiro na cozinha
                self.tentar('registar_dinheiro_conta_mes', self.func(self.cozinhas[e['cozinha']]['gerente']),
                            'select registar_dinheiro_conta_mes(%s, %s, %s, %s)', (e['id'], c, mes, falta), um=True)
            else:
                pag = self.tentar('pagar_conta_mes', self.cli(c), 'select pagar_conta_mes(%s, %s, %s, %s, %s, %s)',
                                  (e['id'], c, mes, 'multicaixa_express', self.ref('MCX'), falta), um=True)
                if pag is None:
                    continue
                self.agenda.marcar(bd.agora + timedelta(hours=R.randint(1, 5)), self.confirmar_conta, pag)
            self.registo['contas_pagas'] += 1
        self.agenda.marcar(bd.agora + timedelta(hours=8), self.pagar_beneficio)

    def confirmar_conta(self, pag):
        self.bd.executar('decidir_pagamento_conta_mes', self.func(self.financeiro),
                         'select decidir_pagamento_conta_mes(%s, %s)', (pag, True))

    def pagar_beneficio(self):
        self.bd.executar('pagar_beneficio_equipa', self.func(self.financeiro), 'select pagar_beneficio_equipa(%s, %s)',
                         (self.equipa['id'], 'multicaixa_express'), esperados=('sem_beneficio',), um=True)

    # ================================================================== pedidos: entrega, pagar antes, agendados
    def entregar(self, coz, pid, est):
        """Como na simulação do ano, mas o estafeta cobra só o que falta (conta do mês e «pagar antes» já cobrem)."""
        bd = self.bd
        x = bd.linhas('select pedido_falta_pagar(p), estado from pedidos p where id = %s', (pid,))[0]
        falta, estado = int(x[0]), x[1]
        if estado != 'em_entrega':
            return
        caixa = self.cozinhas[coz]['caixa']
        parcelas = []
        if falta > 0:
            sorte = R.random()
            if sorte < 0.7:
                parcelas = [{'metodo': 'Dinheiro', 'valor': falta}]
            else:
                metodo = 'Multicaixa Express' if sorte < 0.9 else 'TPA'
                caminho = f'{pid}/{bd.agora.strftime("%Y%m%d%H%M%S")}.jpg'
                bd.executar('enviar_comprovativo', self.func(est),
                            "insert into storage.objects (bucket_id, name, owner) values ('comprovativos', %s, auth.uid())",
                            (caminho,))
                parcelas = [{'metodo': metodo, 'valor': falta, 'referencia': self.ref('TPA' if metodo == 'TPA' else 'MCX'),
                             'comprovativo': caminho}]
        self.estado(self.func(est), pid, 'entregue_pago', caixa=caixa, parcelas=parcelas)
        c = bd.valor('select cliente_id from pedidos where id = %s', (pid,))
        if c in self.clientes and R.random() < 0.35:
            self.agenda.marcar(bd.agora + timedelta(minutes=R.randint(20, 240)), self.avaliar, c, pid, coz)
        elif c in self.clientes and R.random() < 0.01:
            self.agenda.marcar(bd.agora + timedelta(minutes=R.randint(30, 600)), self.reclamar, c, pid)
        if R.random() < 0.002:
            self.agenda.marcar(bd.agora + timedelta(minutes=40), self.estornar, coz, pid)

    def pagar_antes(self, c, pid):
        """Quem paga antes por Multicaixa Express ou Unitel Money: as Finanças conferem a referência."""
        try:
            pag = self.bd.executar('pagar_antes', self.cli(c), 'select pagar_antes(%s, %s, %s)',
                                   (pid, R.choice(['multicaixa_express', 'unitel_money']), self.ref('PA')),
                                   esperados=('nada_a_pagar', 'pagamento_pendente', 'estado_invalido', 'pagar_antes_indisponivel',
                                              'modo_nao_permite'), um=True)
        except ErroNegocio:
            return
        self.registo['pagar_antes'] += 1
        self.agenda.marcar(self.bd.agora + timedelta(minutes=R.randint(3, 20)), self.decidir_antes, c, pid, pag)

    def decidir_antes(self, c, pid, pag):
        ok = R.random() > 0.05
        self.bd.executar('decidir_pagamento_antes', self.func(self.financeiro), 'select decidir_pagamento_antes(%s, %s, %s)',
                         (pag, ok, None if ok else 'Não encontrámos esta referência no extracto'))
        if not ok:
            self.registo['pagar_antes_rejeitados'] += 1

    def fazer_agendado(self, c):
        """Pedido para amanhã ao almoço (a cozinha confirma já; a preparação começa perto da hora)."""
        d = self.clientes[c]
        if not d['activo']:
            return
        bd = self.bd
        coz = self.cozinha_do(c)
        amanha = bd.agora.date() + timedelta(days=1)
        if amanha.weekday() == 6:
            return
        quando = luanda(amanha, 12, R.choice([0, 15, 30, 45]))
        itens = self.itens_do_carrinho(coz)
        pid = novo_id()
        try:
            bd.executar('criar_agendado', self.cli(c), """
                insert into pedidos (id, cliente_id, ponto_entrega_id, cozinha_id, itens, agendado_para, dispositivo_id)
                values (%s, %s, %s, %s, %s, %s, %s)""",
                        (pid, c, d['ponto'], coz if self.ligada('multi_cozinha') else None,
                         Jsonb(itens), quando, d['dispositivo']),
                        esperados=('doses_esgotadas', 'prato_indisponivel', 'cozinha_indisponivel', 'agendamento_invalido',
                                   'cozinha_nao_aceita_pedidos', 'opcoes_em_falta'))
        except ErroNegocio:
            return
        d['pedidos'] += 1
        self.registo['agendados'] += 1
        self.agenda.marcar(bd.agora + timedelta(minutes=R.randint(2, 10)), self.agendado_confirma, coz, pid, quando)
        if R.random() < 0.08:   # o cliente muda a hora para mais tarde
            self.agenda.marcar(bd.agora + timedelta(hours=2), self.reagendar, c, pid, quando + timedelta(minutes=45))

    def reagendar(self, c, pid, nova):
        """O cliente liga a pedir outra hora; a cozinha muda no operador."""
        coz = self.bd.valor('select cozinha_id from pedidos where id = %s', (pid,))
        try:
            self.bd.executar('reagendar_pedido', self.func(self.cozinhas[coz]['gerente']), 'select reagendar_pedido(%s, %s, %s)',
                             (pid, nova, 'Reunião até mais tarde'), esperados=('estado_invalido', 'agendamento_invalido'))
        except ErroNegocio:
            return
        self.registo['reagendados'] += 1

    def agendado_confirma(self, coz, pid, quando):
        if self.bd.valor('select estado from pedidos where id = %s', (pid,)) != 'pendente':
            return
        self.estado(self.func(self.cozinhas[coz]['gerente']), pid, 'confirmado')
        c = self.bd.valor('select cliente_id from pedidos where id = %s', (pid,))
        self.agenda.marcar(quando - timedelta(minutes=70), self.agendado_presenca, c, pid)
        self.agenda.marcar(quando - timedelta(minutes=45), self.agendado_prepara, coz, pid)

    def agendado_presenca(self, c, pid):
        if self.ligada('compromisso_agendados') and self.clientes[c]['activo'] and R.random() < 0.85:
            self.bd.executar('confirmar_presenca', self.cli(c), 'select confirmar_presenca(%s)', (pid,),
                             esperados=('estado_invalido', 'fora_do_prazo'))
            self.registo['presencas'] += 1

    def agendado_prepara(self, coz, pid):
        agendado = self.bd.valor('select agendado_para from pedidos where id = %s and estado = %s', (pid, 'confirmado'))
        if not agendado:
            return
        if agendado > self.bd.agora + timedelta(minutes=50):   # foi reagendado: espera pela hora nova
            self.agenda.marcar(agendado - timedelta(minutes=45), self.agendado_prepara, coz, pid)
            return
        self.cozinha_prepara(coz, pid)

    # ================================================================== grupos em casa
    def grupo_em_casa(self):
        """Um cliente junta a família (cada um paga, alguns pagam antes) ou os vizinhos (quem recebe paga)."""
        bd = self.bd
        cand = [c for c, d in self.clientes.items() if d['activo'] and not d['empresa'] and not d['fraude_de']
                and not d.get('condominio') and not d.get('espera')]
        if len(cand) < 4:
            return
        org = R.choice(cand)
        d = self.clientes[org]
        dia = bd.agora.date()
        tipo = 'familia' if R.random() < 0.65 else 'vizinhos'
        modo = 'individual' if tipo == 'familia' else 'quem_recebe'
        coz = self.cozinha_do(org)
        try:
            gid = bd.executar('criar_grupo_casa', self.cli(org), """
                insert into pedidos_grupo (ponto_entrega_id, cozinha_id, hora_entrega, prazo_adesao, modo_pagamento, tipo, dispositivo_id)
                values (%s, %s, %s, %s, %s, %s, %s) returning id""",
                              (d['ponto'], coz, luanda(dia, 19, 30), luanda(dia, 18, 30), modo, tipo,
                               d['dispositivo']),
                              esperados=('grupo_existente', 'hora_invalida', 'cozinha_indisponivel', 'grupo_ponto_invalido'), um=True)
        except ErroNegocio:
            return
        self.registo['grupos_familia' if tipo == 'familia' else 'grupos_vizinhos'] += 1
        g = {'id': gid, 'cozinha': coz, 'membros': [], 'tipo': tipo}
        for c in [org] + R.sample([x for x in cand if x != org], R.randint(2, 5)):
            self.agenda.marcar(bd.agora + timedelta(minutes=R.randint(1, 90)), self.entrar_em_casa, c, g)
        self.agenda.marcar(luanda(dia, 18, 40), self.grupo_cozinha, g, 'confirmado')
        self.agenda.marcar(luanda(dia, 18, 50), self.grupo_cozinha, g, 'em_preparacao')
        self.agenda.marcar(luanda(dia, 19, 10), self.grupo_cozinha, g, 'em_entrega')
        self.agenda.marcar(luanda(dia, 19, 35), self.grupo_entregar, g)

    def entrar_em_casa(self, c, g):
        pid = self.fazer_pedido(c, g['cozinha'], grupo=g)
        if pid:
            g['membros'].append(pid)
            if g['tipo'] == 'familia' and R.random() < 0.4:
                self.agenda.marcar(self.bd.agora + timedelta(minutes=2), self.pagar_antes, c, pid)

    # ================================================================== receitas e encomendas
    def visitar_receita(self, c):
        titulo = R.choice(list(self.receitas))
        rid = self.receitas[titulo]
        self.bd.executar('receita_abriu', self.cli(c), 'select receita_abriu(%s)', (rid,))
        self.registo['visitas_receita'] += 1
        if R.random() < 0.4:
            self.bd.executar('receita_onde_pedir', self.cli(c), 'select receita_onde_pedir(%s, %s, %s)',
                             (rid, self.cozinha_do(c), self.clientes[c]['ponto']), todos=True)
            self.bd.executar('receita_tocou_pedir', self.cli(c), 'select receita_tocou_pedir(%s)', (rid,))
        elif R.random() < 0.2:
            self.bd.executar('receita_quero', self.cli(c), 'select receita_quero(%s)', (rid,), esperados=('ja_pediu',))
            self.registo['quero_receita'] += 1

    def encomendar(self):
        bd = self.bd
        cand = [c for c, d in self.clientes.items() if d['activo'] and d['pedidos'] >= 2 and not d['fraude_de']]
        if not cand:
            return
        c = R.choice(cand)
        rid = self.receitas[R.choice(list(self.receitas))]
        quando = luanda(bd.agora.date() + timedelta(days=R.randint(3, 6)), 13, 0)
        if quando.date().weekday() == 6:
            quando += timedelta(days=1)
        try:
            e = bd.executar('encomendar', self.cli(c), 'select encomendar(%s, %s, %s, %s, %s)',
                            (rid, R.randint(6, 20), quando, self.clientes[c]['ponto'], 'Aniversário da avó'),
                            esperados=('encomenda_data', 'encomenda_pessoas', 'encomenda_pendente'), um=True)
        except ErroNegocio:
            return
        self.registo['encomendas'] += 1
        self.agenda.marcar(bd.agora + timedelta(minutes=R.randint(20, 120)), self.encomenda_enviar, e, c)

    def encomenda_enviar(self, e, c, tentativa=1):
        """O operador escolhe a cozinha; se a primeira disser que não, tenta outra; à terceira cancela."""
        if tentativa > 2:
            self.bd.executar('encomenda_cancelar', self.func(self.admin), 'select encomenda_cancelar(%s, %s)',
                             (e, 'Nenhuma cozinha consegue fazer nesta data'))
            self.registo['encomendas_canceladas'] = self.registo.get('encomendas_canceladas', 0) + 1
            return
        coz = R.choice([k for k, v in self.cozinhas.items() if not v.get('pausada')
                        and not (self.condominio and k == self.condominio['cozinha'])])
        self.bd.executar('encomenda_enviar_cozinha', self.func(self.admin), 'select encomenda_enviar_cozinha(%s, %s)', (e, coz))
        self.agenda.marcar(self.bd.agora + timedelta(minutes=R.randint(30, 180)), self.encomenda_cozinha, e, c, coz, tentativa)

    def encomenda_cozinha(self, e, c, coz, tentativa=1):
        g = self.func(self.cozinhas[coz]['gerente'])
        pessoas = self.bd.valor('select pessoas from encomendas where id = %s', (e,))
        if R.random() < 0.1:
            self.bd.executar('encomenda_resposta_cozinha', g, 'select encomenda_resposta_cozinha(%s, %s, %s)',
                             (e, None, 'Não temos peixe fresco esta semana'))
            self.agenda.marcar(self.bd.agora + timedelta(minutes=R.randint(10, 60)), self.encomenda_enviar, e, c, tentativa + 1)
            return
        preco = pessoas * R.choice([3500, 4000, 4500])
        self.bd.executar('encomenda_resposta_cozinha', g, 'select encomenda_resposta_cozinha(%s, %s, %s)', (e, preco, 'Feito na hora'))
        self.agenda.marcar(self.bd.agora + timedelta(minutes=R.randint(10, 60)), self.encomenda_aprovar, e, c, preco)

    def encomenda_aprovar(self, e, c, preco):
        self.bd.executar('encomenda_aprovar', self.func(self.admin), 'select encomenda_aprovar(%s, %s)',
                         (e, int(preco * 1.08) // 500 * 500))
        self.agenda.marcar(self.bd.agora + timedelta(minutes=R.randint(30, 300)), self.encomenda_cliente, e, c)

    def encomenda_cliente(self, e, c):
        bd = self.bd
        if R.random() < 0.15:   # achou caro
            bd.executar('encomenda_responder', self.cli(c), 'select encomenda_responder(%s, %s)', (e, False), um=True)
            return
        pid = bd.executar('encomenda_responder', self.cli(c), 'select encomenda_responder(%s, %s)', (e, True), um=True)
        self.registo['encomendas_aceites'] += 1
        pag = bd.executar('encomenda_pagar_sinal', self.cli(c), 'select encomenda_pagar_sinal(%s, %s, %s)',
                          (e, 'multicaixa_express', self.ref('SINAL')), um=True)
        self.agenda.marcar(bd.agora + timedelta(minutes=R.randint(10, 90)), self.decidir_antes, c, pid, pag)
        coz, quando = bd.linhas('select cozinha_id, agendado_para from pedidos where id = %s', (pid,))[0]
        self.agenda.marcar(quando - timedelta(minutes=50), self.agendado_prepara, coz, pid)

    # ================================================================== testes A/B, visitante, selos
    def abrir_app(self, c):
        """O cliente abre a app: conta uma visita em cada teste A/B; às vezes vê os selos ou uma receita."""
        bd = self.bd
        for exp in ('fotos_inicio', 'balcao_recipientes'):
            bd.executar('visita_experiencia', self.cli(c), 'select visita_experiencia(%s)', (exp,), um=True)
            if R.random() < 0.5:
                bd.executar('visita_experiencia', self.cli(c), 'select visita_experiencia(%s, %s)', (exp, R.randint(8, 240)), um=True)
        self.registo['visitas_ab'] += 1
        if R.random() < 0.1:
            bd.executar('meus_selos', self.cli(c), 'select meus_selos()', um=True)
            self.registo['selos_vistos'] += 1
        if R.random() < 0.08:
            self.visitar_receita(c)

    def visitante(self):
        """Alguém abre o link do convite sem conta: vê o cardápio e os preços (site público)."""
        bd = self.bd
        v = ('visitante', None)
        bd.executar('visitante_convida', v, 'select visitante_convida()', um=True)
        coz = R.choice(list(self.cozinhas))
        bd.executar('visitante_cardapio', v, 'select visitante_cardapio(%s)', (coz,), um=True)
        bd.executar('visitante_precos', v, 'select visitante_precos(%s, %s)', (coz, R.choice(list(self.zonas.values()))), um=True)
        self.registo['visitante'] += 1

    def tentar(self, nome, quem, sql, params=None, **k):
        try:
            return self.bd.executar(nome, quem, sql, params, **k)
        except ErroNegocio:
            return None

    # ================================================================== finanças, RH, despesas
    def lancar_despesas(self, n):
        fin = self.func(self.financeiro)
        for coz, k in self.cozinhas.items():
            for cat, desc, valor in (('Gás', 'Botija de 45 kg', 32000), ('Embalagens', 'Caixas e sacos', R.randint(15000, 30000))):
                self.bd.executar('lancar_despesa', fin, 'select lancar_despesa(%s, %s, %s, %s, %s)',
                                 (coz, self.bd.agora.date(), cat, desc, valor), um=True)
                self.registo['despesas'] += 1
            if self.bd.agora.date().day <= 7:   # primeira semana do mês: renda e luz
                self.bd.executar('lancar_despesa', fin, 'select lancar_despesa(%s, %s, %s, %s, %s)',
                                 (coz, self.bd.agora.date(), 'Renda', 'Renda da cozinha', 250000), um=True)
                self.registo['despesas'] += 1

    def acertos(self):
        """Segunda-feira: as Finanças fecham a semana anterior com cada cozinha e pagam o saldo."""
        bd = self.bd
        fin = self.func(self.financeiro)
        semana = bd.valor('select semana_de(%s)', (bd.agora.date() - timedelta(days=7),))
        for coz in self.cozinhas:
            try:
                a = bd.executar('fechar_acerto', fin, 'select fechar_acerto(%s, %s)', (coz, semana),
                                esperados=('sem_pedidos', 'semana_em_curso'), um=True)
            except ErroNegocio:
                continue
            if not a:
                continue
            self.registo['acertos'] += 1
            saldo = int(bd.valor('select saldo from acertos_cozinha where id = %s', (a,)) or 0)
            ja = int(bd.valor('select coalesce(sum(valor), 0) from acertos_pagamentos where acerto_id = %s and deletado_em is null', (a,)))
            falta = abs(saldo) - ja
            if falta > 0:
                self.tentar('registar_pagamento_acerto', fin, 'select registar_pagamento_acerto(%s, %s, %s, %s)',
                            (a, falta, 'Transferência', self.ref('TRF')), um=True)
                self.registo['pagamentos_acerto'] += 1

    def fim_do_mes(self, dia):
        """Dia 1: o mês anterior — estafetas (dias e entregas) e folha de salários (RH calcula e fecha, Finanças pagam)."""
        bd = self.bd
        mes = mes_de(dia)
        fin = self.func(self.financeiro)
        rh = self.func(self.rh)
        for f, d in self.funcionarios.items():
            if d['nome'].startswith('Estafeta'):
                self.tentar('definir_dias_estafeta', fin, 'select definir_dias_estafeta(%s, %s, %s)', (f, mes, R.randint(20, 26)))
                if self.tentar('pagar_estafeta_mes', fin, 'select pagar_estafeta_mes(%s, %s, %s, %s)',
                               (f, mes, 'Transferência', self.ref('EST')), esperados=('nada_a_pagar',), um=True) is not None:
                    self.registo['estafetas_pagos'] += 1
        self.tentar('rh_folha', rh, 'select rh_folha(%s)', (mes,), um=True)
        for f, d in self.funcionarios.items():
            if d.get('rh') and not d['nome'].startswith('Estafeta') and R.random() < 0.2:
                self.tentar('rh_folha_ajustar', rh, 'select rh_folha_ajustar(%s, %s, %s, %s, %s, %s, %s)',
                            (mes, f, 10000, 0, False, False, 'Horas extra'), um=True)
        self.tentar('rh_folha_fechar', rh, 'select rh_folha_fechar(%s)', (mes,), um=True)
        for (f,) in bd.linhas('select funcionario_id from rh_folha_linhas where mes = %s', (mes,)):
            if self.tentar('rh_folha_pagar', fin, 'select rh_folha_pagar(%s, %s, %s, %s)', (mes, f, 'Transferência', self.ref('SAL')),
                           esperados=('ja_pago',), um=True) is not None:
                self.registo['salarios_pagos'] += 1

    # ================================================================== plano do dia
    def planear_dia(self, n, dia):
        super().planear_dia(n, dia)
        a = self.agenda
        m = luanda
        semana = dia.weekday()
        # Tarefas do servidor que vieram depois da simulação do ano
        a.marcar(m(dia, 3, 10), self.job, 'job_expirar_saldos')
        a.marcar(m(dia, 4, 0), self.job, 'job_purgar_contas')
        a.marcar(m(dia, 4, 45), self.job, 'limpar_dados')
        a.marcar(m(dia, 5, 0), self.job, 'job_pedidos_mes')
        a.marcar(m(dia, 23, 0), self.job, 'job_fecho_dia')
        a.marcar(m(dia, 23, 55), self.job, 'registar_doses_dia')
        if self.ligada('pedidos_grupo'):   # no Supabase o fecho dos grupos corre de 5 em 5 minutos o dia todo
            for h in list(range(0, 8)) + list(range(14, 24)):
                for mi in range(0, 60, 5):
                    a.marcar(m(dia, h, mi, 40), self.job, 'job_grupos')
        if semana == 0:
            a.marcar(m(dia, 5, 0), self.job, 'job_despromocao_embaixador')
            a.marcar(m(dia, 8, 0), self.job, 'job_acertos_semana')
        for h in range(6, 23):
            for mi in range(0, 60, 5):
                a.marcar(m(dia, h, mi, 50), self.job, 'job_lembrete_agendados')
                a.marcar(m(dia, h, mi, 55), self.job, 'job_alertas_agendados')
            if self.ligada('equipas_trabalho'):
                for mi in range(0, 60, 10):
                    a.marcar(m(dia, h, mi, 45), self.job, 'job_equipas')
        if dia.day == 1 and n > 0:   # o mês anterior: estafetas e folha de salários
            a.marcar(m(dia, 9, 30), self.fim_do_mes, dia - timedelta(days=1))
        if self.equipa and dia.day == 2:
            a.marcar(m(dia, 10, 0), self.contas_do_mes)
        if semana == 6:
            return
        # Cozinha fechada que ainda tem agendados para hoje: abre a caixa só para os entregar
        for coz, k in self.cozinhas.items():
            if k.get('pausada') and self.bd.valor("""select count(*) from pedidos where cozinha_id = %s and estado = 'confirmado'
                                                   and (agendado_para at time zone 'Africa/Luanda')::date = %s""", (coz, dia)):
                a.marcar(m(dia, 8, 45), self.abrir_caixa, coz)
                a.marcar(m(dia, 22, 15), self.fechar_caixa, coz)
        # O que os clientes fazem além de pedir
        for c, d in self.clientes.items():
            if d['activo'] and R.random() < 0.45:
                a.marcar(m(dia, 8, 0) + timedelta(minutes=R.randint(0, 720)), self.abrir_app, c)
            if d['activo'] and self.ligada('compromisso_agendados') and R.random() < 0.03 and not d['empresa']:
                a.marcar(m(dia, 19, 0) + timedelta(minutes=R.randint(0, 150)), self.fazer_agendado, c)
        for _ in range(R.randint(1, 4)):
            a.marcar(m(dia, 9, 0) + timedelta(minutes=R.randint(0, 600)), self.visitante)
        if self.ligada('pedidos_grupo') and R.random() < 0.5:
            a.marcar(m(dia, 16, 0) + timedelta(minutes=R.randint(0, 90)), self.grupo_em_casa)
        if self.ligada('encomendas') and semana in (1, 3):
            a.marcar(m(dia, 10, 0) + timedelta(minutes=R.randint(0, 300)), self.encomendar)
        if self.equipa and semana < 5:
            a.marcar(m(dia, 9, 40), self.equipa_do_dia)
        if self.condominio and n in (60, 80):
            a.marcar(m(dia, 10, 0), self.sair_do_condominio)
        if semana == 0 and n >= 7:
            a.marcar(m(dia, 9, 0), self.acertos)
        if semana == 5:
            a.marcar(m(dia, 17, 0), self.lancar_despesas, n)

    def fazer_pedido(self, c, coz, grupo=None):
        d = self.clientes[c]
        if d.get('espera'):
            return None   # à espera de vaga no condomínio: pede noutra cozinha
        if self.condominio and coz == self.condominio['cozinha'] and c not in self.condominio['membros']:
            coz = self.padrao   # a app só mostra a cozinha do condomínio a quem lá mora
        return super().fazer_pedido(c, coz, grupo)

    def cozinha_do(self, c):
        d = self.clientes[c]
        if d.get('condominio') and self.condominio and c in self.condominio['membros']:
            return self.condominio['cozinha']
        coz = super().cozinha_do(c)
        if self.condominio and coz == self.condominio['cozinha']:   # a cozinha do condomínio só serve os membros
            d['cozinha'] = self.padrao
            coz = self.padrao
        return coz

    def correr(self):
        self.arranque()
        self.padrao = list(self.cozinhas)[0]
        self.bd.hora(luanda(INICIO, 7, 0))
        for _ in range(25):
            c = self.novo_cliente()
            self.clientes[c]['convida'] = R.random() < 0.6
        t0 = time.time()
        for n in range(self.dias):
            dia = INICIO + timedelta(days=n)
            self.dia = dia
            self.pedidos_dia = 0
            self.bd.hora(luanda(dia, 6, 55))
            self.marcos(n)
            self.planear_dia(n, dia)
            self.agenda.correr(self.bd, luanda(dia, 23, 59, 59))
            self.diario.append({'dia': dia.isoformat(), 'pedidos': self.pedidos_dia,
                                'clientes': sum(1 for d in self.clientes.values() if d['activo']),
                                'falhas': len(self.bd.inesperados)})
            if (dia + timedelta(days=1)).day == 1 or n == self.dias - 1:
                self.fecho_do_mes(dia)
            print(f'{dia} | pedidos {self.pedidos_dia:4d} | clientes {len(self.clientes):4d} | '
                  f'falhas {len(self.bd.inesperados):4d} | {time.time() - t0:6.0f}s', flush=True)


def main():
    dias = int(sys.argv[1]) if len(sys.argv) > 1 else 90
    dsn = sys.argv[2] if len(sys.argv) > 2 else 'dbname=sim port=5433 host=/var/run/postgresql user=root'
    s = Trimestre(BD(dsn), dias)
    try:
        s.correr()
    finally:
        estado = {'clientes': s.clientes, 'cozinhas': s.cozinhas, 'funcionarios': s.funcionarios, 'admin': s.admin,
                  'financeiro': s.financeiro, 'injectados': s.injectados, 'eventos': s.eventos, 'mensal': s.mensal,
                  'diario': s.diario, 'accoes': dict(s.bd.accoes), 'esperados': dict(s.bd.esperados),
                  'inesperados': s.bd.inesperados, 'ligadas': sorted(s.ligadas), 'registo': s.registo,
                  'equipa': s.equipa, 'condominio': s.condominio, 'receitas': s.receitas, 'inicio': INICIO.isoformat(),
                  'tempos': {k: [len(v), sum(v) / len(v), max(v)] for k, v in s.bd.tempos.items() if v}}
        with open(ESTADO, 'wb') as f:
            pickle.dump(estado, f)


if __name__ == '__main__':
    main()
