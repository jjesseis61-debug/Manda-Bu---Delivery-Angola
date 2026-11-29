// Ligar os avisos no telemóvel (versão web): o mesmo cartão no pedido, no Início e no sino.
// Bandura: diz o passo exacto para o caso do cliente (iPhone, bloqueado, desligado).
// Cialdini/Skinner: pede no momento em que o aviso vale (o pedido acabado de fazer).
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';

import { Aviso as Caixa, Botao, Cartao, Paragrafo } from '@/components/ui';
import { mensagemErro } from '@/lib/formatar';
import { eIphone, estaInstalada } from '@/lib/instalar';
import { avisoDeTeste, estadoPushWeb, ligarPushWeb, type EstadoPushWeb } from '@/lib/pushWeb';
import { cores, espaco, raio } from '@/lib/tema';

const EVENTO = 'mb-avisos';

/** Estado dos avisos neste navegador (null enquanto lê; 'nao_suportado' fora da web) */
export function useEstadoAvisos(): EstadoPushWeb | null {
  return useEstadoAvisosEditavel()[0];
}

function useEstadoAvisosEditavel(): [EstadoPushWeb | null, (e: EstadoPushWeb) => void] {
  const [estado, setEstado] = useState<EstadoPushWeb | null>(Platform.OS === 'web' ? null : 'nao_suportado');
  const ler = useCallback(() => {
    if (Platform.OS !== 'web') return;
    void estadoPushWeb()
      .then(setEstado)
      .catch(() => setEstado('nao_suportado'));
  }, []);
  useFocusEffect(ler);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window?.addEventListener !== 'function' || typeof document === 'undefined') return;
    window.addEventListener(EVENTO, ler);
    // Ao voltar das definições do navegador, a autorização pode ter mudado
    document.addEventListener('visibilitychange', ler);
    return () => {
      window.removeEventListener(EVENTO, ler);
      document.removeEventListener('visibilitychange', ler);
    };
  }, [ler]);
  return [estado, setEstado];
}

export function avisosDesligados(estado: EstadoPushWeb | null): boolean {
  return estado === 'desligado' || estado === 'bloqueado' || estado === 'instalar_no_iphone';
}

/** Depois de ligar: guarda o estado, avisa os outros ecrãs e mostra logo um aviso de teste (Skinner) */
function depoisDeLigar(novo: EstadoPushWeb, setEstado: (e: EstadoPushWeb) => void) {
  setEstado(novo);
  avisarMudanca();
  if (novo === 'ligado') void avisoDeTeste();
}

function avisarMudanca() {
  if (typeof window?.dispatchEvent === 'function') window.dispatchEvent(new Event(EVENTO));
}

function Passos({ passos }: { passos: string[] }) {
  return (
    <View style={{ gap: 4 }}>
      {passos.map((p, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: espaco.s }}>
          <Text style={{ fontWeight: '800', color: cores.marca, width: 16 }}>{i + 1}.</Text>
          <Text style={{ color: cores.texto, flex: 1 }}>{p}</Text>
        </View>
      ))}
    </View>
  );
}

/** Passos para quem bloqueou os avisos neste navegador */
export function passosDesbloquear(): string[] {
  if (eIphone()) {
    return ['Abre os Ajustes do iPhone.', 'Toca em Notificações e procura «Cozinha da Alexandra».', 'Liga «Permitir notificações» e volta aqui.'];
  }
  if (typeof navigator !== 'undefined' && /Android/.test(navigator.userAgent)) {
    return [
      'Toca no cadeado (ou no ⓘ) ao lado do endereço, lá em cima.',
      'Toca em «Permissões» (ou «Definições do site») e depois em «Notificações».',
      'Escolhe «Permitir» e volta a esta página.',
    ];
  }
  return ['Clica no cadeado ao lado do endereço.', 'Em «Notificações», escolhe «Permitir».', 'Recarrega a página.'];
}

export const PASSOS_IPHONE = [
  'Toca em Partilhar (o quadrado com a seta para cima, em baixo no Safari).',
  'Escolhe «Adicionar ao ecrã principal» e depois «Adicionar».',
  'Abre a Cozinha da Alexandra pelo ícone novo e toca em «Ligar avisos».',
];

type Contexto = 'pedido' | 'geral' | 'instalada' | 'boas_vindas';

const TITULOS: Record<Contexto, string> = {
  pedido: '🔔 Avisa-me quando sair para entrega',
  geral: '🔔 Receber os avisos no telemóvel',
  instalada: '✓ Instalada! Último passo: liga os avisos',
  boas_vindas: '👋 Bem-vindo à app! Liga os avisos do teu pedido',
};

const TEXTOS: Record<Contexto, string> = {
  pedido:
    'Recebe um aviso quando a cozinha confirmar e quando o estafeta sair, mesmo com o site fechado. Não precisas de ficar a olhar para esta página.',
  geral: 'Sabe logo quando o pedido é confirmado, sai para entrega ou ganhas no Convida, mesmo com o site fechado.',
  instalada: 'Para saberes quando a cozinha confirma e quando o teu almoço sai para entrega. É grátis e gasta muito poucos dados.',
  boas_vindas: 'Para saberes quando a cozinha confirma e quando o teu almoço sai para entrega. É grátis e gasta muito poucos dados.',
};

/**
 * Cartão para ligar os avisos. Não aparece quando já estão ligados ou o navegador não os suporta.
 * contexto 'pedido': o título fala do pedido acabado de fazer («Avisa-me quando sair para entrega»).
 */
export function CartaoLigarAvisos({ contexto = 'geral', aoFechar }: { contexto?: Contexto; aoFechar?: () => void }) {
  const [estado, setEstado] = useEstadoAvisosEditavel();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  if (Platform.OS !== 'web' || !avisosDesligados(estado)) return null;
  const titulo = TITULOS[contexto];
  return (
    <Cartao estilo={{ gap: espaco.s, borderLeftWidth: 4, borderLeftColor: cores.marca }}>
      <Text style={{ fontWeight: '700', color: cores.texto, fontSize: 16 }}>{titulo}</Text>
      {estado === 'instalar_no_iphone' && (
        <>
          <Paragrafo suave>No iPhone, os avisos só chegam depois de pores a Cozinha da Alexandra no ecrã principal:</Paragrafo>
          <Passos passos={PASSOS_IPHONE} />
        </>
      )}
      {estado === 'bloqueado' && (
        <>
          <Paragrafo suave>Os avisos estão bloqueados neste navegador. Para os voltares a receber:</Paragrafo>
          <Passos passos={passosDesbloquear()} />
        </>
      )}
      {estado === 'desligado' && (
        <>
          <Paragrafo suave>{TEXTOS[contexto]}</Paragrafo>
          <Botao
            titulo="Ligar avisos"
            aCarregar={ocupado}
            aoCarregar={() => {
              setOcupado(true);
              setErro(null);
              ligarPushWeb()
                .then((novo) => depoisDeLigar(novo, setEstado))
                .catch((e) => setErro(mensagemErro(e)))
                .finally(() => setOcupado(false));
            }}
          />
          <Paragrafo suave>O navegador vai perguntar se permites: toca em «Permitir».</Paragrafo>
        </>
      )}
      {erro && <Caixa tipo="erro">{erro}</Caixa>}
      {aoFechar && <Botao titulo="Agora não" variante="texto" aoCarregar={aoFechar} />}
    </Cartao>
  );
}

// Primeira abertura pela app instalada (sobretudo no iPhone, onde só aqui se pode pedir): uma vez só
const CHAVE_BOAS_VINDAS = 'mb-boas-vindas-app';

function jaDeuBoasVindas(): boolean {
  try {
    return window.localStorage.getItem(CHAVE_BOAS_VINDAS) === '1';
  } catch {
    return false;
  }
}

function marcarBoasVindas(): void {
  try {
    window.localStorage.setItem(CHAVE_BOAS_VINDAS, '1');
  } catch {
    // sem armazenamento: o cartão volta na próxima abertura, que também serve
  }
}

/** No Início, a primeira vez que a app instalada abre com os avisos desligados */
export function BoasVindasApp() {
  const [visivel, setVisivel] = useState(() => Platform.OS === 'web' && estaInstalada() && !jaDeuBoasVindas());
  if (!visivel) return null;
  return (
    <CartaoLigarAvisos
      contexto="boas_vindas"
      aoFechar={() => {
        marcarBoasVindas();
        setVisivel(false);
      }}
    />
  );
}

/** Faixa curta no Início enquanto há um pedido em curso e os avisos estão desligados */
export function FaixaAvisosDesligados({ pedidoId }: { pedidoId: string }) {
  const [estado, setEstado] = useEstadoAvisosEditavel();
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  if (Platform.OS !== 'web' || !avisosDesligados(estado)) return null;
  const directo = estado === 'desligado';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Os avisos estão desligados. Ligar avisos do pedido"
      disabled={ocupado}
      onPress={() => {
        if (!directo) {
          router.push({ pathname: '/pedido/[id]', params: { id: pedidoId } });
          return;
        }
        setOcupado(true);
        ligarPushWeb()
          .then((novo) => depoisDeLigar(novo, setEstado))
          .catch(() => router.push({ pathname: '/pedido/[id]', params: { id: pedidoId } }))
          .finally(() => setOcupado(false));
      }}>
      <View
        style={{
          flexDirection: 'row', alignItems: 'center', gap: espaco.s, padding: espaco.s, paddingHorizontal: espaco.m,
          borderRadius: raio, backgroundColor: '#FFF4E5', borderWidth: 1, borderColor: '#F5C37A',
        }}>
        <Text style={{ fontSize: 18 }}>🔕</Text>
        <Text style={{ flex: 1, color: cores.texto }}>
          <Text style={{ fontWeight: '700' }}>Os avisos estão desligados.</Text>{' '}
          {directo ? 'Liga-os para saberes quando o pedido sair.' : 'Vê como os ligar.'}
        </Text>
        <Text style={{ color: cores.marca, fontWeight: '800' }}>{ocupado ? '…' : directo ? 'Ligar' : 'Ver'}</Text>
      </View>
    </Pressable>
  );
}
