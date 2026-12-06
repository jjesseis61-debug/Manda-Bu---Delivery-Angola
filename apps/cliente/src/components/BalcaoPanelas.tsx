import { type ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Azulejos, Bancada } from '@/components/Mesa';
import { larguraRecipiente, RecipienteDesenhado, TAMANHO, Tabuleiro } from '@/components/Recipientes';
import { Botao, Campo } from '@/components/ui';
import {
  gestoDoPasso,
  iconeDoPasso,
  passoFeito,
  passosDoBalcao,
  perguntaDoPasso,
  recipienteDaOpcao,
  regraDoPasso,
  type Passo,
  textoRestam,
  textoRestamOpcao,
  textoSeguinte,
  pecasDoPrato,
  zonaDaOpcao,
  zonasDasPecas,
  zonasDoPrato,
} from '@/lib/balcaoPanelas';
import { formatarKz } from '@/lib/formatar';
import { cores, espaco, raio } from '@/lib/tema';
import type { ComponentePrato, GrupoOpcoes } from '@/lib/tipos';

const PRATO = 150;
const GELEIRA = '#E3F0F7';
/** Altura da bancada por baixo de cada fila: as panelas assentam nela e as etiquetas ficam à frente */
const BANCADA = 74;

type Props = {
  grupos: GrupoOpcoes[];
  componentes: ComponentePrato[];
  escolhidas: string[];
  tirados: string[];
  aoEscolher: (grupo: GrupoOpcoes, opcaoId: string) => void;
  aoTirar: (produtoId: string) => void;
  total: number;
  /** Pratos que restam hoje (contagem real das doses), ou null sem contagem */
  restantes: number | null;
  /** Unidades que restam de cada opção que conta o stock (latas, garrafas) */
  unidades: Record<string, number>;
  /** Grupos obrigatórios ainda por escolher (o servidor recusaria o prato sem eles) */
  faltam: string[];
  tituloAdicionar: string;
  adicionarDesactivado: boolean;
  aoAdicionar: () => void;
  /** Cabeçalho: nome do prato, convite, mínimo, aviso do pedido anterior */
  topo: ReactNode;
  /** Avisos de baixo: esgotado, cozinha errada */
  avisos: ReactNode;
  rodape?: ReactNode;
  caixas?: ReactNode;
  /** «⭐ Guardar este prato» (só com conta e com o prato completo); devolve quando ficou guardado */
  aoGuardar?: (nome: string) => Promise<void>;
  nomeSugerido?: string;
};

/**
 * «Serve o teu prato» como num balcão: um passo de cada vez, a comida em panelas e tigelas vistas
 * de cima e as bebidas numa geleira; em baixo o tabuleiro com o prato (base, proteína e
 * acompanhamentos, cada um na sua zona) e a bebida ao lado, com a conta.
 * As escolhas usam as mesmas regras do ecrã em lista; o servidor valida e calcula o preço.
 */
export function BalcaoPanelas(p: Props) {
  const passos = passosDoBalcao(p.grupos, p.componentes);
  const [indice, setIndice] = useState(0);
  const [verLista, setVerLista] = useState(false);
  const [tamBalcao, setTamBalcao] = useState({ l: 0, a: 0 });
  // Três por fila: os recipientes mais largos encolhem um pouco para caberem
  const { width: larguraEcra } = useWindowDimensions();
  const celula = (Math.min(larguraEcra, 560) - 2 * espaco.l + 2 * espaco.s) / 3;
  const escalaDe = (r: Parameters<typeof larguraRecipiente>[0]) => Math.min(1, (celula - 6) / larguraRecipiente(r, true));
  const passo = passos[Math.min(indice, passos.length - 1)];
  const ultimo = indice >= passos.length - 1;
  const zonas = zonasDoPrato(p.grupos, p.escolhidas);
  // Cada peça leva o seu recipiente (a sopa vai em malga, o pão no cesto, a gasosa em lata)
  const comRecipiente = zonasDasPecas(pecasDoPrato(p.grupos, p.escolhidas));
  const noPrato = [...zonas.base, ...zonas.proteina, ...zonas.acompanhamento];
  // Pela ordem em que se serve: prato, o que vai ao lado, sobremesa e bebida
  const todos = [...noPrato, ...zonas.lado, ...zonas.sobremesa, ...zonas.bebida];
  const temBebidas = passos.some((x) => x.tipo === 'bebida');
  const temSobremesa = passos.some((x) => x.tipo === 'sobremesa');
  const restam = textoRestam(p.restantes);

  // Resposta a cada escolha (Skinner): o prato dá um pequeno salto quando recebe comida
  const salto = useRef(new Animated.Value(1)).current;
  const [semMovimento, setSemMovimento] = useState(false);
  const antes = useRef(p.escolhidas.length);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => setSemMovimento(!!v))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    const mais = p.escolhidas.length > antes.current;
    antes.current = p.escolhidas.length;
    if (!mais || semMovimento) return;
    Animated.sequence([
      Animated.timing(salto, { toValue: 1.06, duration: 120, useNativeDriver: true }),
      Animated.spring(salto, { toValue: 1, friction: 4, useNativeDriver: true }),
    ]).start();
  }, [p.escolhidas.length, semMovimento, salto]);

  if (!passo) return null;
  const feitos = passos.map((x) => passoFeito(x, p.escolhidas));
  const eBebida = passo.tipo === 'bebida';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: cores.fundo }} edges={['bottom', 'left', 'right']}>
      {p.caixas}
      <BarraDePassos passos={passos} indice={indice} feitos={feitos} escolhidas={p.escolhidas} aoEscolher={setIndice} />

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: espaco.l, gap: espaco.m, paddingBottom: espaco.xl }}>
        {indice === 0 && p.topo}
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 19, fontWeight: '800', color: cores.texto }}>{perguntaDoPasso(passo)}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <Text style={{ fontSize: 13.5, color: cores.texto }}>👆 {gestoDoPasso(passo)}</Text>
            {regraDoPasso(passo) && (
              <View style={{ backgroundColor: '#FFF1D6', borderWidth: 1, borderColor: '#F2C46D', borderRadius: 20, paddingHorizontal: 9, paddingVertical: 1 }}>
                <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#7A4F00' }}>{regraDoPasso(passo)}</Text>
              </View>
            )}
          </View>
        </View>

        {passo.grupo ? (
          <View
            onLayout={(e) => setTamBalcao({ l: e.nativeEvent.layout.width, a: e.nativeEvent.layout.height })}
            style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: espaco.l, backgroundColor: eBebida ? GELEIRA : '#F4F0EA', borderRadius: raio, overflow: 'hidden', paddingTop: espaco.l, marginHorizontal: -espaco.s }}>
            {!eBebida && <Azulejos largura={tamBalcao.l} altura={tamBalcao.a} />}
            {passo.grupo.opcoes.length === 0 && (passo.grupo.acabaram ?? []).length === 0 && (
              <Text style={{ padding: espaco.m, color: cores.textoSuave }}>Hoje não há nada nesta parte do balcão.</Text>
            )}
            {passo.grupo.opcoes.map((o) => {
              const g = passo.grupo as GrupoOpcoes;
              const escolhida = p.escolhidas.includes(o.id);
              const noGrupo = g.opcoes.filter((x) => p.escolhidas.includes(x.id)).length;
              const cheio = !escolhida && g.maximo > 1 && noGrupo >= g.maximo;
              const resta = textoRestamOpcao(p.unidades[o.id]);
              const zona = zonaDaOpcao(g, o);
              const recipiente = recipienteDaOpcao(g, o);
              const noTabuleiro = zona === 'lado' || zona === 'sobremesa' || zona === 'bebida';
              return (
                <Pressable
                  key={o.id}
                  accessibilityRole={g.maximo === 1 ? 'radio' : 'checkbox'}
                  accessibilityState={{ checked: escolhida, disabled: cheio }}
                  accessibilityHint={escolhida ? (noTabuleiro ? 'Toca para tirar do tabuleiro' : 'Toca para devolver') : noTabuleiro ? 'Toca para pôr no tabuleiro' : 'Toca para pôr no prato'}
                  onPress={() => p.aoEscolher(g, o.id)}
                  style={{ width: '33.333%', alignItems: 'center', gap: 4, opacity: cheio ? 0.45 : 1, paddingBottom: espaco.s }}>
                  <Prateleira vidro={eBebida} />
                  <RecipienteDesenhado tipo={recipiente} opcao={o} escolhida={escolhida} escala={escalaDe(recipiente)} deFrente />
                  <Etiqueta nome={o.nome.trim()} preco={o.preco_extra > 0 ? `+${formatarKz(o.preco_extra)}` : 'incluído'} escolhida={escolhida} />
                  {resta && !escolhida && (
                    <View style={{ backgroundColor: cores.avisoFundo, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 }}>
                      <Text style={{ color: cores.aviso, fontSize: 11, fontWeight: '800' }}>{resta}</Text>
                    </View>
                  )}
                  {escolhida && (
                    <View style={{ backgroundColor: cores.marca, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 }}>
                      <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{noTabuleiro ? '✓ no tabuleiro' : '🥄 no prato'}</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
            {(passo.grupo.acabaram ?? []).map((o) => {
              const recipiente = recipienteDaOpcao(passo.grupo as GrupoOpcoes, o);
              return (
                <View key={o.id} accessible accessibilityLabel={`${o.nome.trim()}: hoje não há`} style={{ width: '33.333%', alignItems: 'center', gap: 4, paddingBottom: espaco.s }}>
                  <Prateleira vidro={eBebida} />
                  <View style={{ opacity: 0.6 }}>
                    <RecipienteDesenhado tipo={recipiente} opcao={o} vazia escala={escalaDe(recipiente)} deFrente />
                  </View>
                  <Etiqueta nome={o.nome.trim()} preco="Hoje não há" apagada />
                </View>
              );
            })}
          </View>
        ) : (
          <View style={{ gap: espaco.s }}>
            {p.componentes.map((c) => {
              const tirado = p.tirados.includes(c.produto_id);
              const unico = !tirado && p.tirados.length >= p.componentes.length - 1;
              return (
                <Pressable
                  key={c.produto_id}
                  accessibilityRole="checkbox"
                  accessibilityLabel={`Tirar ${c.nome}`}
                  accessibilityState={{ checked: tirado, disabled: unico }}
                  disabled={unico}
                  onPress={() => p.aoTirar(c.produto_id)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: espaco.s,
                    padding: espaco.m,
                    borderRadius: raio,
                    borderWidth: 1,
                    borderColor: tirado ? cores.marca : cores.linha,
                    opacity: unico ? 0.45 : 1,
                  }}>
                  <Text style={{ color: cores.marca, fontSize: 18 }}>{tirado ? '☒' : '☐'}</Text>
                  <Text style={{ flex: 1, fontSize: 15, textDecorationLine: tirado ? 'line-through' : 'none' }}>{c.nome}</Text>
                  {c.valor > 0 && <Text style={{ color: cores.textoSuave, fontSize: 13 }}>{tirado ? '−' : ''}{formatarKz(c.valor)}</Text>}
                </Pressable>
              );
            })}
          </View>
        )}
        {ultimo && p.faltam.length > 0 && (
          <Text style={{ fontSize: 13, fontWeight: '600', color: cores.marcaEscura }}>Falta escolher: {p.faltam.join(', ')}.</Text>
        )}
        {p.avisos}
      </ScrollView>

      {/* O que está no tabuleiro, quando se toca no prato */}
      {verLista && todos.length > 0 && (
        <View style={{ borderTopWidth: 1, borderTopColor: '#E0D3C3', backgroundColor: '#fff', paddingHorizontal: espaco.l, paddingVertical: espaco.s, gap: 2 }}>
          {todos.map((o) => (
            <View key={o.id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 13, color: cores.texto }}>{o.nome.trim()}</Text>
              <Text style={{ fontSize: 13, color: cores.textoSuave }}>{o.preco_extra > 0 ? formatarKz(o.preco_extra) : 'incluído'}</Text>
            </View>
          ))}
        </View>
      )}

      {/* O tabuleiro na mão do cliente; a conta fica por baixo, sempre à vista (nunca tapada pelo tabuleiro) */}
      <View style={{ padding: espaco.m, gap: espaco.s, borderTopWidth: 2, borderTopColor: '#E0D3C3', backgroundColor: '#FFF8F0' }}>
        <View style={{ alignItems: 'flex-start' }}>
          <Tabuleiro
            zonas={comRecipiente}
            prato={PRATO}
            mostrarVazios={{ bebida: temBebidas, sobremesa: temSobremesa }}
            aoTocar={() => setVerLista((v) => !v)}
            rotuloAcessivel={noPrato.length > 0 ? `O teu prato: ${noPrato.map((o) => o.nome.trim()).join(', ')}. Toca para ver a lista` : 'O teu prato está vazio'}
            salto={salto}
          />
        </View>
        <Pressable
          onPress={() => setVerLista((v) => !v)}
          disabled={todos.length === 0}
          accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: espaco.s }}>
          <Text style={{ fontSize: 22, fontWeight: '800', color: cores.texto }}>{formatarKz(p.total)}</Text>
          <Text style={{ fontSize: 12, color: cores.textoSuave }}>
            {todos.length === 0 ? 'o teu prato' : todos.length === 1 ? '1 item' : `${todos.length} itens`}
            {todos.length > 0 ? (verLista ? ' · esconder' : ' · ver') : ''}
          </Text>
          {restam && <Text style={{ fontSize: 12, fontWeight: '700', color: cores.aviso }}>{restam}</Text>}
        </Pressable>
        {ultimo && p.aoGuardar && <GuardarPrato aoGuardar={p.aoGuardar} sugerido={p.nomeSugerido ?? ''} />}
        {ultimo ? (
          <Botao titulo={p.tituloAdicionar} desactivado={p.adicionarDesactivado} aoCarregar={p.aoAdicionar} />
        ) : (
          <Botao titulo={textoSeguinte(passos, indice, p.escolhidas)} desactivado={!feitos[indice]} aoCarregar={() => setIndice((i) => i + 1)} />
        )}
        {p.rodape}
      </View>
    </SafeAreaView>
  );
}

/** Bancada de inox (ou prateleira de vidro da geleira) atrás da parte de baixo de cada recipiente */
function Prateleira({ vidro }: { vidro: boolean }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top: TAMANHO * 0.62 }}>
      <Bancada vidro={vidro} />
    </View>
  );
}

/** Etiqueta de preço presa à bancada, como num balcão de cantina */
function Etiqueta({ nome, preco, escolhida = false, apagada = false }: { nome: string; preco: string; escolhida?: boolean; apagada?: boolean }) {
  return (
    <View style={{ alignItems: 'center', maxWidth: '94%' }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#C9A227', marginBottom: -4, zIndex: 1, borderWidth: 1, borderColor: '#8A6D12' }} />
      <View
        style={{
          backgroundColor: apagada ? '#6B6B6B' : escolhida ? cores.marca : '#1F1F1F',
          borderRadius: 6,
          paddingHorizontal: 8,
          paddingTop: 4,
          paddingBottom: 4,
          alignItems: 'center',
          shadowColor: '#000',
          shadowOpacity: 0.35,
          shadowRadius: 3,
          shadowOffset: { width: 0, height: 2 },
          elevation: 3,
        }}>
        <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#fff', textAlign: 'center' }} numberOfLines={2}>
          {nome}
        </Text>
        <Text style={{ fontSize: 12, fontWeight: '700', color: apagada ? '#E0E0E0' : '#FFD56B' }}>{preco}</Text>
      </View>
    </View>
  );
}

const ICONE = 42;

/**
 * Os passos em cima, bem à vista: ícone de cada passo ligado por uma linha, o actual a vermelho,
 * os feitos a verde com ✓; «Passo 1 de 4 · a seguir: Proteína». Toca-se para voltar a um passo.
 */
function BarraDePassos({
  passos,
  indice,
  feitos,
  escolhidas,
  aoEscolher,
}: {
  passos: Passo[];
  indice: number;
  feitos: boolean[];
  escolhidas: string[];
  aoEscolher: (i: number) => void;
}) {
  const largo = passos.length > 4;
  const seguinte = passos[indice + 1];
  const itens = passos.map((x, i) => {
    const actual = i === indice;
    const feito = !actual && feitos[i] && (i < indice || escolhidas.some((id) => x.grupo?.opcoes.some((o) => o.id === id)));
    return (
      <Pressable
        key={x.chave}
        accessibilityRole="tab"
        accessibilityState={{ selected: actual }}
        accessibilityLabel={`Passo ${i + 1}: ${x.titulo}${feito ? ', feito' : ''}`}
        onPress={() => aoEscolher(i)}
        style={{ width: largo ? 78 : undefined, flex: largo ? undefined : 1, alignItems: 'center' }}>
        <View
          style={{
            width: ICONE,
            height: ICONE,
            borderRadius: ICONE / 2,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 3,
            borderColor: actual ? cores.marca : feito ? cores.sucesso : '#CFC6BD',
            backgroundColor: actual ? cores.marca : feito ? cores.sucesso : '#FFFFFF',
            shadowColor: actual ? cores.marca : '#000',
            shadowOpacity: actual ? 0.45 : 0.15,
            shadowRadius: actual ? 6 : 2,
            shadowOffset: { width: 0, height: 2 },
            elevation: actual ? 4 : 1,
          }}>
          <Text style={{ fontSize: feito ? 18 : 19, color: '#fff', fontWeight: '900' }}>{feito ? '✓' : iconeDoPasso(x)}</Text>
        </View>
        <Text style={{ marginTop: 4, fontSize: 12.5, fontWeight: '800', color: actual ? cores.marca : feito ? cores.sucesso : '#3A3633', textAlign: 'center' }} numberOfLines={1}>
          {x.titulo}
        </Text>
        <Text style={{ fontSize: 10.5, fontWeight: '600', color: cores.textoSuave }}>passo {i + 1}</Text>
      </Pressable>
    );
  });
  // Linha que liga os ícones (por trás), do centro do primeiro ao centro do último; vermelha até ao actual
  const meio = `${50 / passos.length}%` as const;
  const linha = (
    <View pointerEvents="none" style={{ position: 'absolute', left: meio, right: meio, top: ICONE / 2 - 2, flexDirection: 'row' }}>
      {passos.slice(0, -1).map((x, i) => (
        <View key={x.chave} style={{ flex: 1, height: 4, backgroundColor: i < indice ? cores.marca : '#E2DCD6' }} />
      ))}
    </View>
  );
  return (
    <View
      style={{
        marginHorizontal: espaco.m,
        marginTop: espaco.s,
        paddingVertical: espaco.s + 2,
        paddingHorizontal: espaco.s,
        backgroundColor: '#fff',
        borderRadius: 16,
        shadowColor: '#000',
        shadowOpacity: 0.14,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
        elevation: 4,
        gap: 6,
      }}>
      {largo ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ flexDirection: 'row' }}>
            <View pointerEvents="none" style={{ position: 'absolute', left: 39, right: 39, top: ICONE / 2 - 2, height: 4, borderRadius: 2, backgroundColor: '#E2DCD6' }} />
            <View pointerEvents="none" style={{ position: 'absolute', left: 39, width: 78 * indice, top: ICONE / 2 - 2, height: 4, borderRadius: 2, backgroundColor: cores.marca }} />
            {itens}
          </View>
        </ScrollView>
      ) : (
        <View style={{ flexDirection: 'row' }}>
          {linha}
          {itens}
        </View>
      )}
      <Text style={{ textAlign: 'center', fontSize: 12.5, color: cores.textoSuave }}>
        Passo <Text style={{ color: cores.marca, fontWeight: '800' }}>{indice + 1} de {passos.length}</Text>
        {seguinte ? ` · a seguir: ${seguinte.titulo}` : ' · último passo'}
      </Text>
    </View>
  );
}

/**
 * «⭐ Guardar este prato»: dar um nome ao prato montado para o pedir outra vez com um toque, no Início
 * (Hook: um microesforço que cria posse; Bandura: da próxima vez é ainda mais fácil).
 */
function GuardarPrato({ aoGuardar, sugerido }: { aoGuardar: (nome: string) => Promise<void>; sugerido: string }) {
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState(`O meu ${sugerido.toLocaleLowerCase('pt-PT')}`.slice(0, 40));
  const [estado, setEstado] = useState<'livre' | 'a_guardar' | 'guardado' | 'erro'>('livre');
  if (estado === 'guardado') {
    return <Text style={{ color: cores.sucesso, fontWeight: '700' }}>⭐ Guardado: está no Início, em «Os teus pratos».</Text>;
  }
  if (!aberto) {
    return (
      <Pressable accessibilityRole="button" onPress={() => setAberto(true)} hitSlop={6}>
        <Text style={{ color: cores.marca, fontWeight: '700' }}>⭐ Guardar este prato para a próxima vez</Text>
      </Pressable>
    );
  }
  return (
    <View style={{ gap: 2 }}>
      <Campo rotulo="Nome do prato" value={nome} maxLength={40} onChangeText={setNome} autoFocus />
      {estado === 'erro' && <Text style={{ color: cores.marcaEscura, fontSize: 13 }}>Não foi possível guardar. Tenta outra vez.</Text>}
      <Botao
        titulo="Guardar"
        variante="secundario"
        aCarregar={estado === 'a_guardar'}
        desactivado={!nome.trim()}
        aoCarregar={() => {
          setEstado('a_guardar');
          aoGuardar(nome.trim()).then(
            () => setEstado('guardado'),
            () => setEstado('erro'),
          );
        }}
      />
    </View>
  );
}
