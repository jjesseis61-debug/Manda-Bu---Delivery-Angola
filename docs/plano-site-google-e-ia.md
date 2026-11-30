# Plano: o site no Google e nas respostas da IA (guardado para implementar)

Estado: **por implementar**. Origem: análise de 29/11/2026, depois de o Google dizer que não encontra
www.mandabue.com.ao, e da lista «20 coisas para mandar o Claude adicionar no seu site»
(vídeo de @danielsocrates.seo, em três partes: o básico, o que faz vender, o que faz a IA te citar).

## Porque é que o Google não encontra o site

1. O domínio é novo e nunca foi registado na Google Search Console; não há links de outros sites.
2. Não há `robots.txt` nem `sitemap.xml` (o site responde a qualquer endereço com a app).
3. O HTML está vazio para quem não corre JavaScript («You need to enable JavaScript…»): o cardápio,
   os preços e as cozinhas só aparecem depois de a app carregar. Os assistentes de IA normalmente não
   correm JavaScript.
4. Todas as páginas têm o mesmo título e a mesma descrição (só o link do prato `/p/…` tem cartão próprio,
   e só para o WhatsApp).

## Os 20 pontos comparados com o Manda Bué

Legenda: ✅ feito · ⚠️ em parte · ❌ falta

### 1/3 · O básico
| # | Ponto | Manda Bué | |
|---|---|---|---|
| 1 | Página 404 personalizada | um endereço errado abre a app sem dizer nada | ❌ |
| 2 | robots.txt | não existe | ❌ |
| 3 | Título único por página | todas «Cozinha da Alexandra» | ❌ |
| 4 | Meta description | uma só para o site todo | ⚠️ |
| 5 | Links internos | só existem depois de a app carregar | ❌ |
| 6 | Breadcrumbs | não há (pesa pouco num site com 3–4 níveis) | ❌ |
| 7 | Texto alternativo nas imagens | as fotografias têm nome, mas o Google não as vê | ⚠️ |
| 8 | Página de privacidade | `/politica-privacidade` | ✅ |
| 9 | Medição de visitas (analytics) | não há | ❌ |

### 2/3 · O que faz vender
| # | Ponto | Manda Bué | |
|---|---|---|---|
| 10 | Botão de acção acima da dobra | cardápio logo no Início | ✅ |
| 11 | Botão fixo no telemóvel | barra do carrinho fixa | ✅ |
| 12 | Página de obrigado | «Pedido enviado!», mas sem medir a conversão | ⚠️ |
| 13 | Prazo de resposta visível | o tempo de entrega só aparece depois de pedir | ⚠️ |
| 14 | Imagem de partilha (og:image) | ✅ links de prato (foto + legenda); ❌ Início e cozinhas | ⚠️ |

### 3/3 · O que faz a IA te citar
| # | Ponto | Manda Bué | |
|---|---|---|---|
| 15 | Perguntas frequentes | o ecrã Ajuda não está aberto a visitantes nem ao Google | ❌ |
| 16 | Casos com resultado | não há | ❌ |
| 17 | Avaliações reais | existem na app, mas não estão visíveis ao Google | ⚠️ |
| 18 | Mapa e como chegar | sem Perfil da Empresa no Google | ❌ |
| 19 | Schema local (nome, morada, telefone legíveis) | não há | ❌ |
| 20 | Fotografia real da equipa | fotos e história das cozinhas só dentro da app | ⚠️ |

Resumo: 3 feitos, 7 em parte, 10 em falta. A parte de vender está bem; o básico e a parte da IA falham
pela mesma causa: tudo é desenhado pelo JavaScript.

## Painel de especialistas
- **Rogers:** o WhatsApp já funciona (links com foto e legenda); falta o canal de quem pesquisa sem
  conhecer ninguém.
- **Cialdini:** as provas mais fortes (avaliações reais, fotografias das cozinheiras) estão fechadas na
  app. Números de resultado só verdadeiros («X pratos entregues no Kilamba este mês»).
- **Prahalad:** páginas leves com texto no HTML abrem depressa em telemóveis simples; perguntas
  frequentes em linguagem local («Pagam na entrega?», «Aceitam Multicaixa Express?»).
- **Bandura:** prazo visível antes de pedir («Entrega em ~35 min no Zango») dá segurança para decidir.
- **Skinner:** sem medição não se sabe quantos visitantes chegam ao carrinho nem de onde vêm.
- **Risco:** aplicar os 20 pontos à letra; o vídeo é pensado para sites de serviços.

## O que fazer, por ordem de impacto

1. **Google e IA conseguirem ler o site** (pontos 2, 3, 4, 5, 14, 19)
   - `robots.txt` e `sitemap.xml` gerado com as cozinhas e os pratos visíveis;
   - texto principal já no HTML: o que é o Manda Bué, zonas, cozinhas, pratos com legenda e preço;
   - título, descrição e imagem de partilha próprios no Início, em cada cozinha e em cada prato;
   - dados estruturados schema.org (Restaurant / Menu / LocalBusiness).
2. **Perguntas frequentes públicas** (ponto 15): 5 a 8 perguntas reais (zonas e taxa de entrega,
   pagamentos, horário, Convida, atrasos), visíveis sem conta e no HTML.
3. **Avaliações reais e cozinheiras** (pontos 17 e 20): média de estrelas (só com o mínimo de
   avaliações que a app já usa), fotografia e história, só das cozinhas com consentimento.
4. **Página 404 com saída** (ponto 1): «Este endereço não existe — ver o cardápio».
5. **Prazo de entrega antes de pedir** (ponto 13): «🛵 Entrega em ~X min» junto à cozinha, a partir
   dos pedidos reais.
6. **Medição de visitas** (pontos 9 e 12): Cloudflare Web Analytics (gratuito, sem cookies).
7. **Só o dono pode fazer** (pontos 18 e 19):
   - Perfil da Empresa no Google (mapa, horário, telefone, fotografias);
   - registar o domínio na Google Search Console (prova por registo TXT no DNS) e enviar o sitemap.

Sugestão: começar pelos pontos 1 e 2 juntos. Mexem no site e na app cliente; mostrar as avaliações
das cozinhas pode precisar de uma função pequena no servidor. Mesmo feito, um domínio novo demora
dias a semanas a aparecer nas pesquisas.
