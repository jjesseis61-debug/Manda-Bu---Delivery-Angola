import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { Guarda } from '@/components/Guarda';
import { ACarregar, Aviso, Cartao, Ecra, Linha, Paragrafo, Subtitulo } from '@/components/ui';
import { metricasHabito, type MetricasHabito } from '@/lib/api';
import { mensagemErro } from '@/lib/formatar';
import { cores, espaco } from '@/lib/tema';

const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '—');
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Hábito dos clientes (Modelo Hook, Skinner): o sucesso mede-se em pedidos repetidos, não em tempo na app.
 * Quem pede todas as semanas, quem pede 2+ vezes por semana e quanto tempo passa até ao 2.º pedido.
 */
export default function Habito() {
  const [m, setM] = useState<MetricasHabito | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      metricasHabito().then(setM, (e) => setErro(mensagemErro(e)));
    }, []),
  );

  return (
    <Guarda permissoes={['analista.usar', 'clientes.gerir']}>
      <Ecra>
        <Paragrafo suave>Pedidos entregues, semanas de segunda a domingo (hora de Luanda).</Paragrafo>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        {!m && !erro && <ACarregar />}
        {m && (
          <>
            <Cartao>
              <Text style={{ fontWeight: '700', fontSize: 16 }}>Hábito semanal</Text>
              <Linha esquerda="Clientes activos (últimas 4 semanas)" direita={String(m.activos_4)} />
              <Linha esquerda="Pediram em 3 ou mais dessas semanas" direita={`${m.semanais_4} · ${pct(m.semanais_4, m.activos_4)}`} forte />
              <Linha esquerda="Semanas seguidas (média, de quem pediu na última)" direita={m.seguidas_media != null ? String(m.seguidas_media) : '—'} />
            </Cartao>
            <Cartao>
              <Text style={{ fontWeight: '700', fontSize: 16 }}>Do 1.º ao 2.º pedido</Text>
              <Paragrafo suave>Clientes cujo 1.º pedido foi há 14 a 180 dias.</Paragrafo>
              <Linha esquerda="Clientes novos" direita={String(m.primeiros)} />
              <Linha esquerda="Fizeram o 2.º em 14 dias" direita={`${m.segundo_14} · ${pct(m.segundo_14, m.primeiros)}`} forte />
              <Linha esquerda="Dias até ao 2.º pedido (mediana)" direita={m.dias_ate_segundo != null ? String(Math.round(m.dias_ate_segundo)) : '—'} />
            </Cartao>
            <Subtitulo>Últimas 8 semanas</Subtitulo>
            <Cartao>
              {m.semanas.map((s) => (
                <View key={s.semana} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 }}>
                  <Text style={{ color: cores.textoSuave }}>Semana de {diaMes(s.semana)}</Text>
                  <Text>
                    {s.activos} activos · <Text style={{ fontWeight: '700' }}>{s.dois_mais} com 2+</Text> ({pct(s.dois_mais, s.activos)})
                  </Text>
                </View>
              ))}
            </Cartao>
            <Paragrafo suave>
              O que faz subir estes números: o lembrete à hora de cada um, «Os teus pratos», a surpresa da cozinha e um 1.º pedido sem
              passos a mais.
            </Paragrafo>
          </>
        )}
        <View style={{ height: espaco.l }} />
      </Ecra>
    </Guarda>
  );
}
