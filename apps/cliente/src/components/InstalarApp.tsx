// Convite para pôr a Cozinha da Alexandra no ecrã principal (versão web).
// Rogers: experimentar sem custo (sem loja, sem dados gastos). Prahalad: ocupa pouco espaço e abre
// rápido mesmo em telemóveis simples. Bandura: passos curtos e concretos para cada telemóvel.
import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';

import { CartaoLigarAvisos, PASSOS_IPHONE } from '@/components/LigarAvisos';
import { Botao, Cartao, Paragrafo } from '@/components/ui';
import { adiarInstalacao, instalacaoAdiada, pedirInstalacao, useModoInstalar } from '@/lib/instalar';
import { cores, espaco } from '@/lib/tema';

const PASSOS_ANDROID = [
  'Toca nos três pontinhos ⋮ do Chrome, lá em cima à direita.',
  'Escolhe «Instalar aplicação» (ou «Adicionar ao ecrã principal»).',
  'Confirma: o ícone aparece junto das outras apps.',
];

const PASSOS_DENTRO_DE_APP = [
  'Toca nos três pontinhos (⋮ ou …) no canto de cima.',
  'Escolhe «Abrir no navegador» (Chrome ou Safari).',
  'Aí já podes pôr a Cozinha da Alexandra no ecrã principal.',
];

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

export function ConviteInstalar() {
  const modo = useModoInstalar();
  const [escondido, setEscondido] = useState(() => Platform.OS !== 'web' || instalacaoAdiada());
  const [verPassos, setVerPassos] = useState(false);
  // Acabou de aceitar instalar: o mesmo cartão passa ao último passo, ligar os avisos (com um toque
  // novo do cliente: pedir sozinho, sem toque, faz o Chrome esconder ou bloquear a pergunta)
  const [instalouAgora, setInstalouAgora] = useState(false);
  if (instalouAgora) return <CartaoLigarAvisos contexto="instalada" aoFechar={() => setInstalouAgora(false)} />;
  if (escondido || modo === 'instalada' || modo === 'nenhum') return null;

  const fechar = () => {
    adiarInstalacao();
    setEscondido(true);
  };
  const passos = modo === 'iphone' ? PASSOS_IPHONE : modo === 'dentro_de_app' ? PASSOS_DENTRO_DE_APP : PASSOS_ANDROID;

  return (
    <Cartao estilo={{ gap: espaco.s }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: espaco.s }}>
        <Text style={{ fontSize: 22 }}>📲</Text>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontWeight: '700', color: cores.texto, fontSize: 16 }}>Põe a Cozinha da Alexandra no ecrã principal</Text>
          <Paragrafo suave>
            {modo === 'dentro_de_app'
              ? 'Estás a ver dentro de outra app. Abre no navegador para a instalar e receber os avisos do pedido.'
              : 'Abre com um toque, como uma app, e recebe os avisos do pedido. Não ocupa espaço nem precisa da loja.'}
          </Paragrafo>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Agora não" onPress={fechar} hitSlop={10}>
          <Text style={{ color: cores.textoSuave, fontSize: 18 }}>✕</Text>
        </Pressable>
      </View>
      {modo === 'botao' ? (
        <Botao
          titulo="Instalar"
          aoCarregar={() =>
            void pedirInstalacao().then((ok) => {
              if (!ok) return;
              setEscondido(true);
              setInstalouAgora(true);
            })
          }
        />
      ) : verPassos ? (
        <Passos passos={passos} />
      ) : (
        <Botao titulo="Mostrar como" variante="leve" aoCarregar={() => setVerPassos(true)} />
      )}
    </Cartao>
  );
}
