import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Switch, Text, View } from 'react-native';

import { ACarregar, Aviso, Cartao, Ecra, Escolha, Paragrafo } from '@/components/ui';
import { alterarPreferenciasNotificacao, lerPreferenciasNotificacao } from '@/lib/api';
import { mensagemErro } from '@/lib/formatar';
import { useSessao } from '@/lib/sessao';
import { cores } from '@/lib/tema';
import type { PreferenciasNotificacao } from '@/lib/tipos';

/** Horas possíveis do lembrete (o servidor aceita de meia em meia hora, das 10:00 às 13:30) */
const HORAS_LEMBRETE = ['10:30', '11:00', '11:30', '12:00', '12:30', '13:00'];

/** C14. Definições de notificações: desligar N5 (lembrete do almoço) e N7 (destaques) */
export default function Notificacoes() {
  const { carregado, ligada, perfil } = useSessao();
  const [prefs, setPrefs] = useState<PreferenciasNotificacao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const visivel = ligada('indicacao') || ligada('destaques');

  useFocusEffect(
    useCallback(() => {
      if (!perfil || !visivel) return;
      lerPreferenciasNotificacao(perfil.cliente_id)
        .then(setPrefs)
        .catch((e) => setErro(mensagemErro(e)));
    }, [perfil, visivel]),
  );

  // Aberto por link ou notificação: espera pelos interruptores antes de decidir
  if (!carregado) return <ACarregar />;
  if (!visivel) return <Redirect href="/conta" />;
  if (!prefs && !erro) return <ACarregar />;

  async function mudarHora(hora: string) {
    if (!perfil || !prefs) return;
    const anterior = prefs;
    setPrefs({ ...prefs, lembrete_hora: hora });
    setErro(null);
    try {
      await alterarPreferenciasNotificacao(perfil.cliente_id, { lembrete_hora: hora });
    } catch (e) {
      setPrefs(anterior);
      setErro(mensagemErro(e));
    }
  }

  async function mudar(chave: 'lembrete_almoco' | 'destaques', valor: boolean) {
    if (!perfil || !prefs) return;
    const anterior = prefs;
    setPrefs({ ...prefs, [chave]: valor });
    setErro(null);
    try {
      await alterarPreferenciasNotificacao(perfil.cliente_id, { [chave]: valor });
    } catch (e) {
      setPrefs(anterior);
      setErro(mensagemErro(e));
    }
  }

  return (
    <Ecra>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {prefs && (
        <Cartao>
          {ligada('indicacao') && (
            <Interruptor
              rotulo="Lembrete do almoço"
              detalhe="Nos dias úteis, à hora que escolheres, com o prato do dia. No máximo 2 por semana."
              valor={prefs.lembrete_almoco}
              aoMudar={(v) => mudar('lembrete_almoco', v)}
            />
          )}
          {/* A hora certa para cada um (Hook: o gatilho chega quando a fome chega) */}
          {ligada('indicacao') && prefs.lembrete_almoco && prefs.lembrete_hora !== undefined && (
            <View style={{ gap: 6, paddingBottom: 6 }}>
              <Text style={{ fontSize: 13, color: cores.textoSuave }}>Lembra-me às</Text>
              <Escolha
                horizontal
                opcoes={HORAS_LEMBRETE.map((h) => ({ valor: h, rotulo: h }))}
                valor={(prefs.lembrete_hora ?? '11:00').slice(0, 5)}
                aoMudar={(h) => void mudarHora(h)}
              />
            </View>
          )}
          {ligada('destaques') && (
            <Interruptor
              rotulo="Destaques"
              detalhe="Uma vez por semana, quando estás perto do top do mês."
              valor={prefs.destaques}
              aoMudar={(v) => mudar('destaques', v)}
            />
          )}
        </Cartao>
      )}
      <Paragrafo suave>Os avisos sobre os teus pedidos, ganhos e pagamentos chegam sempre.</Paragrafo>
    </Ecra>
  );
}

function Interruptor({
  rotulo,
  detalhe,
  valor,
  aoMudar,
}: {
  rotulo: string;
  detalhe: string;
  valor: boolean;
  aoMudar: (v: boolean) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: '600' }}>{rotulo}</Text>
        <Text style={{ fontSize: 13, color: cores.textoSuave }}>{detalhe}</Text>
      </View>
      <Switch thumbColor="#FFFFFF" value={valor} onValueChange={aoMudar} trackColor={{ true: cores.marca, false: cores.contorno }} />
    </View>
  );
}
