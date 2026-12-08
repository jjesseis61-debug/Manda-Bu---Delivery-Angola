# Teste de funcionamento — 3 meses, 100 clientes, todas as funcionalidades

O teste simula 90 dias, de 4 jan. a 3 abr. 2027, numa base de dados **local**; a produção não foi tocada.
- Usa as 165 migrações e o relógio do Postgres a avançar dia a dia.
- Cada pessoa faz as mesmas chamadas que as apps, com o seu papel e as regras de acesso (RLS): clientes,
  visitantes sem conta, cozinhas, estafetas, gerentes, Finanças, RH e administrador.
- As tarefas do pg_cron correm à hora marcada.
- Guião: `scripts/simulacao/trimestre.py`. Verificações: `scripts/simulacao/verificar.py`.

## Resultado

- **0 falhas** em 127 952 acções.
- Houve 122 recusas das regras de negócio, que a app mostra ao cliente:
  - 85 grupos já fechados;
  - 16 almoços acima de um por dia na conta do mês;
  - 3 pedidos pelo colega fora de horas.
- **42 de 42 verificações certas** no fim (dinheiro, stock, pacotes, Convida e Ganha, notificações, grupos,
  equipas, condomínio, testes A/B, acertos, estafetas, salários…).
- **1 problema real encontrado** e **1 risco**, descritos mais abaixo.

## Os 100 clientes

- **Arranque:** 25 clientes no 1.º dia (família, vizinhos e colegas).
- **Crescimento:** o resto chega por si ou pelo Convida e Ganha, num total de 20 ligações.
- **Grupos especiais:** 2 empresas, 1 equipa no trabalho (8 colegas, 7 aceitaram) e 14 moradores de condomínio
  (10 vagas, mais lista de espera).
- **Fraude:** 6 contas falsas montadas no dia 50.
- **Saídas:** 1 cliente apagou a conta no dia 70; a conta ficou anónima e os pedidos ficaram.

## O trimestre em números

| | |
|---|---|
| Cozinhas | 3: a principal, a 2.ª (dia 14) e a do condomínio (dia 35); a 2.ª esteve 3 dias fechada (sem gás) |
| Pedidos | 1 854: 1 812 entregues, 36 cancelados, 4 estornados, 2 encomendas marcadas para depois do fim |
| Faturado | 10,3 M Kz: dinheiro 6,3 M, Multicaixa Express 1,7 M, TPA 1,0 M, conta do mês 0,65 M, pago antes 0,45 M, pacotes 0,21 M, saldo do Convida 17 mil |
| Grupos | 173 com 690 pedidos: 140 de trabalho (35 da equipa), 23 de família e 10 de vizinhos |
| Agendados | 133 (100 confirmações de presença; 19 mudados de hora pela cozinha) |
| Encomendas para festas | 18: 14 aceites (735 500 Kz, 175 pessoas) e 4 recusadas pelo cliente; sinal de 50% pago e conferido |
| Pagar antes | 47 pagamentos: 44 confirmados (523 mil Kz) e 3 rejeitados (referência não encontrada) |
| Junta Bué no trabalho | 140 almoços na conta do mês (19 pedidos por um colega, 2 recusados); 16 contas pagas e confirmadas; benefício de 16 407 Kz pago à responsável (1 158 por desbloquear, de março) |
| Condomínio | 10 moradores activos em 10 vagas; 2 saíram e a vaga passou automaticamente para a lista de espera |
| Convida e Ganha | 262 ganhos (176 pagos, 29 confirmados, 57 anulados pela fraude); 30 usos do saldo e 1 levantamento |
| Avaliações | 660 (média 4,23); 63 reclamações, todas respondidas (1 aberta, do último dia) |
| Testes A/B | Fotos no início 51/49 clientes; balcão 53/47; cada cliente sempre no mesmo grupo |
| Receitas | 233 visitas, 99 toques em «Pedir», 25 «Quero que façam» |
| Visitante sem conta | 199 visitas pelo link do convite (cardápio e preços) |
| Caixas e comprovativos | caixas todas fechadas com o esperado certo; 485 comprovativos (7 rejeitados), todos conferidos |
| Acertos com as cozinhas | 31 semanas fechadas; vendas 8,2 M, comissão de 15% = 1,23 M; 1,5 M pagos às cozinhas |
| Estafetas | 24 pagamentos mensais (2,4 M Kz) |
| Salários (RH) | 3 folhas fechadas e pagas: bruto 4,1 M, INSS 455 mil, IRT 328 mil, líquido 3,7 M |
| Despesas | 72 lançamentos (gás, embalagens, renda): 3,7 M Kz |
| Stock | 8 127 consumos automáticos e 93 entradas |
| Notificações | 13 668 geradas e enviadas |

**Interruptores ligados ao longo do teste (22):**
- **No arranque:** Convida e Ganha, avaliações, destaques, receitas, selos, Como chegar, os 2 testes A/B.
- **Dia 7:** reconhecimento da equipa, contadores de zona, pessoas como tu, pacotes.
- **Dia 14:** várias cozinhas, grupos, perfil da cozinha.
- **Dia 21:** pratos montáveis, acompanhamento da entrega, compromisso nos agendados.
- **Dia 28:** campanhas, encomendas e entrega grátis acima de 12 000 Kz.
- **Dia 35:** condomínios.
- **Dia 42:** equipas no trabalho.

**Mudanças a meio:**
- **Dia 55:** o ganho do Convida passa de 100 para 150 Kz, só para as ligações novas.
- **Dia 60:** a muamba passa de 4 500 para 4 800 Kz e é enviada uma campanha de reconquista (8 avisos, 2 clientes no grupo
  de controlo).

## O que se encontrou (e foi corrigido)

**Os pontos A e B foram corrigidos** na migração `20261230000000_cozinha_fechada_e_taxa_grupo.sql`, aplicada em
produção a 28/11/2026, com o teste pgTAP 127. Na repetição do teste, a cozinha fechou com 3 pedidos marcados: os 3
clientes foram avisados e os 3 pedidos passaram para a cozinha principal. No teste com 5 000 clientes foram 16, todos
avisados e passados de cozinha.

### A — Fechar a cozinha não avisa os agendados nem as encomendas já aceites (problema real)

**O que aconteceu:** no dia 75, a Cozinha Vida Pacífica fechou 3 dias. Uma encomenda para esses dias, já
aceite e com o sinal pago, continuou «confirmada».
- `abrir_fechar_cozinha` só muda o estado da cozinha; não olha para os pedidos já marcados.
- Ninguém avisa o cliente nem o operador.
- O cliente fica à espera de uma entrega que a cozinha fechada não vai fazer.

**Proposta:** ao fechar, mostrar ao gerente e ao operador os agendados e as encomendas até à reabertura.
Para cada um:
- passar para outra cozinha (como nas encomendas);
- ou cancelar com aviso ao cliente e devolução do sinal (`devolver_pagamento_antes`).

### B — Grupo entregue antes do prazo fica sem taxa de entrega (risco baixo)

**Como funciona hoje:**
- A taxa do grupo só é repartida quando o grupo fecha (`job_grupos`, de 5 em 5 minutos depois do prazo).
- `mudar_estado_grupo` deixa avançar os pedidos enquanto o grupo ainda está aberto.
- Se a cozinha entregar antes do prazo, os pedidos ficam com a taxa a 0 Kz.

**No teste:** aconteceu no primeiro ensaio, quando o guião ainda só fechava os grupos de manhã. Com o fecho a
correr o dia todo, como no Supabase, já não aconteceu.

**Proposta:** `mudar_estado_grupo` fecha o grupo (`fechar_grupo_interno`) antes de passar a «em preparação».

### Observações

- **Testes A/B:** as diferenças entre A e B neste teste são acaso, porque os clientes simulados não reagem ao
  desenho. O teste confirma só a mecânica: cada cliente fica sempre no mesmo grupo, os grupos são equilibrados
  e o resultado aparece ao analista.
- **Pagar antes** só existe nos grupos em casa e no sinal das encomendas. Os pedidos normais pagam-se na
  entrega; a app não mostra esta opção nesses pedidos.
- **Verificações antigas:** as do teste de 12 meses não conheciam a conta do mês, o «pagar antes», a regra «o
  1.º pedido do convidado não dá comissão» nem os agendados para depois do fim. Foram actualizadas. Isto não
  era um erro da app.

### O que este teste não cobre

- os agentes com Claude (os casos ficam em fila, mas o modelo não é chamado);
- o envio real das notificações push (ficam marcadas como enviadas);
- as fotografias nas avaliações;
- a feira;
- o Google Maps;
- o OTP manual;
- o cadeado (PIN e biometria), que existe só na app;
- os ecrãs das apps, que têm os testes Jest (cliente 261, operador 162).

## Painel de especialistas

- **Bandura** (confiança para usar):
  - **Pontos fortes:** os passos difíceis têm confirmação visível («Pagamento confirmado», «Maria pediu o teu
    almoço», confirmação de presença).
  - **Risco:** o caso A tira confiança precisamente a quem planeou com antecedência (encomendas, agendados).
  - **Proposta:** o aviso proposto em A, dito com o que vai acontecer a seguir.
- **Cialdini** (prova social e reciprocidade):
  - **Pontos fortes:** o benefício da equipa e o Convida não se somam no mesmo almoço, e a fraude foi travada
    (57 ganhos anulados) sem afectar os clientes honestos.
  - **Risco:** nenhum novo.
  - **Proposta:** mostrar à responsável quanto falta para desbloquear o benefício (1 158 Kz em março).
- **Rogers** (adopção):
  - **Pontos fortes:** as funções novas entraram por fases sem partir as antigas: 22 interruptores e 0 falhas.
  - **Risco:** o condomínio encheu logo no primeiro dia.
  - **Proposta:** usar a lista de espera como sinal para abrir um segundo condomínio.
- **Prahalad** (base da pirâmide):
  - **Pontos fortes:**
    - 61% do valor foi pago em dinheiro;
    - a conta do mês e o «pagar antes» funcionaram sem cartão;
    - os sinais rejeitados (referência errada) não descontaram nada.
  - **Risco:** o sinal de uma encomenda que fica presa numa cozinha fechada (caso A) é dinheiro do cliente
    parado.
  - **Proposta:** devolução rápida desse sinal.
- **Skinner** (reforço):
  - **Pontos fortes:** os reforços certos chegaram na hora certa: ganho só depois de pago, benefício só depois
    de a conta estar paga, selos e avaliações.
  - **Risco:** o caso B quebra a regra «a taxa repartida é justa» quando a cozinha entrega mais cedo.
  - **Proposta:** a correcção em B.

## Como correr

Siga as instruções de `scripts/simulacao/README.md` para o cluster com relógio simulado. Depois:

```bash
python3 trimestre.py 90 "dbname=sim host=/tmp/mbsim port=5433 user=root"
SIM_DSN="dbname=sim host=/tmp/mbsim port=5433 user=root" python3 verificar.py
```

Os 90 dias correm em cerca de 5 minutos.

---

# Teste com 5 000 clientes (3 meses, com as correcções)

É o mesmo guião, com tudo a crescer na proporção dos clientes:
- 13 cozinhas (a principal, 10 de bairro e 2 de condomínio);
- 20 empresas e 5 equipas no trabalho;
- 2 condomínios e 2 redes de fraude.

Foram 90 dias simulados em 1 h 56 min, com 1 334 697 acções.

## Resultado

- **42 de 42 verificações certas**, as mesmas do teste com 100 clientes.
- **19 falhas, todas do guião e nenhuma da app.** O guião tentava «pagar antes» pedidos de família que o pacote ou o
  saldo já pagavam por inteiro. Na app, o botão não aparece nesses casos (`PagarAntes.tsx`). O guião foi corrigido.
- **1 937 recusas das regras de negócio:**
  - 945 grupos já fechados;
  - 796 doses do dia esgotadas;
  - 90 almoços acima de um por dia na conta do mês;
  - 79 casos de saldo maior do que o pedido.
- **Uma verificação actualizada:** com 5 000 clientes, 50 padrinhos chegaram a Embaixador, e o seu ganho por pedido
  passou à taxa do nível (585 Kz neste teste). É a regra («nunca abaixo do garantido»); a verificação passou a
  aceitar a taxa do nível.

| | |
|---|---|
| Pedidos | 74 303: 72 135 entregues, 1 953 cancelados, 160 estornados, 55 marcados para depois do fim |
| Faturado | 438 M Kz: dinheiro 274 M, Multicaixa Express 79 M, TPA 39 M, pago antes 26 M, pacotes 11,6 M, saldo do Convida 4,7 M, conta do mês 3,1 M |
| Grupos | 2 733: 1 083 de trabalho (175 das equipas), 1 060 de família e 590 de vizinhos |
| Agendados | 6 673 (5 089 confirmações de presença, 508 mudados de hora) |
| Encomendas | 900: 747 aceites (41,7 M Kz), 146 recusadas pelo cliente, 7 canceladas (nenhuma cozinha podia) |
| Pagar antes | 2 462 pagamentos: 2 332 confirmados (27,7 M Kz) e 130 rejeitados |
| Convida e Ganha | 2 681 ligações; 31 032 ganhos (26 962 pagos); 257 levantamentos pagos; 190 ganhos anulados pelas 2 fraudes |
| Avaliações | 25 137 (média 4,19); 2 456 reclamações (20 em aberto, dos últimos dias) |
| Acertos | 138 semanas fechadas: vendas 342 M Kz, comissão 51 M, 85 M pagos às cozinhas |
| Caixas e comprovativos | 832 caixas; 21 119 comprovativos (211 rejeitados), todos conferidos |
| Testes A/B | 2 440/2 560 e 2 565/2 435 clientes; cada um sempre no mesmo grupo |
| Notificações | 575 902 geradas e enviadas |
| Cozinha fechada (correcção A) | 16 agendados/encomendas para os 3 dias fechados: 16 clientes avisados e 16 pedidos passados para a cozinha principal |

## O que a escala mostrou

**Tempo das tarefas (pior caso):**

| Tarefa | Pior caso | Notas |
|---|---|---|
| `job_estimulos_mensais` | 65 s | Média de 35 s; com 100 clientes demorava 0,5 s. |
| `fecho_mensal` | 3 s | |
| `job_fecho_dia` | 2,9 s | |
| `pagar_estafeta_mes` | 1,6 s | Por estafeta. |
| Restantes | menos de 0,6 s | |

- **Ponto a melhorar, sem erro:** os estímulos são uma tarefa de uma vez por mês, às 7h, e não bloqueiam os pedidos.
  Mas crescem mais depressa do que os clientes. `gerar_estimulos_mes` calcula `metricas_funcionario` três vezes por
  funcionário, sobre todos os pedidos.
- **Proposta:** calcular as métricas uma só vez por funcionário e mês, ou acrescentar um índice por funcionário e
  data, antes de passar dos 10 000 clientes.
- **Base:** ficou com 986 MB.
- **Pedidos ao longo do dia:** as acções das apps (pedir, entregar, pagar) ficaram abaixo dos 30 ms em média.

## Como correr

```bash
python3 trimestre.py 90 "dbname=sim5k host=/tmp/mbsim port=5433 user=root" 5000
SIM_DSN="dbname=sim5k host=/tmp/mbsim port=5433 user=root" python3 verificar.py
```
