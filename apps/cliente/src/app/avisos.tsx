import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CartaoLigarAvisos } from '@/components/LigarAvisos';
import { ACarregar, Aviso as Caixa, Cartao, Ecra, Paragrafo } from '@/components/ui';
import { marcarAvisosVistos, meusAvisos, type Aviso } from '@/lib/api';
import { mensagemErro } from '@/lib/formatar';
import { rotaDaNotificacao } from '@/lib/push';
import { cores, espaco } from '@/lib/tema';

function quando(iso: string): string {
  const d = new Date(iso);
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60) return `há ${Math.round(min / 60)} h`;
  return d.toLocaleDateString('pt-PT');
}

/** Sino: os avisos do cliente (pedidos, Convida, mensagens), guardados para ler dentro da app */
export default function Avisos() {
  const router = useRouter();
  const [lista, setLista] = useState<Aviso[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      meusAvisos()
        .then((a) => {
          setLista(a);
          // Abrir o sino marca tudo como visto (o contador volta a zero)
          if (a.some((x) => !x.vista_em)) void marcarAvisosVistos().catch(() => undefined);
        })
        .catch((e) => setErro(mensagemErro(e)));
    }, []),
  );

  return (
    <Ecra>
      <CartaoLigarAvisos />
      {erro && <Caixa tipo="erro">{erro}</Caixa>}
      {!lista && !erro && <ACarregar />}
      {lista?.length === 0 && <Paragrafo suave>Ainda não tens avisos. Aparecem aqui os do teu pedido e do Convida e Ganha.</Paragrafo>}
      {lista?.map((a) => {
        const rota = rotaDaNotificacao({ ...a.dados, codigo: a.codigo });
        return (
          <Pressable
            key={a.id}
            accessibilityRole={rota ? 'button' : undefined}
            disabled={!rota}
            onPress={() => rota && router.push(rota as Href)}>
            <Cartao estilo={{ gap: 2, borderLeftWidth: a.vista_em ? 0 : 4, borderLeftColor: cores.marca }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: espaco.s }}>
                <Text style={{ fontWeight: '700', color: cores.texto, flex: 1 }}>{a.titulo}</Text>
                <Text style={{ color: cores.textoSuave, fontSize: 12 }}>{quando(a.criado_em)}</Text>
              </View>
              <Text style={{ color: cores.texto }}>{a.corpo}</Text>
            </Cartao>
          </Pressable>
        );
      })}
    </Ecra>
  );
}
