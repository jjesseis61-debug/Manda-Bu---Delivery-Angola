// «🎁 Surpresa de hoje» no cardápio da cozinha: o que a cozinha oferece hoje (ex.: sobremesa das sobras)
// e quantas. O servidor junta-a a alguns pedidos confirmados (no máximo 1 a cada 14 dias por cliente) e
// avisa o cliente. Nunca é prometida (Skinner: recompensa variável, mas verdadeira).
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { definirSurpresa, surpresaHoje, type SurpresaHoje } from '@/lib/api';
import { mensagemErro } from '@/lib/formatar';
import { cores, espaco } from '@/lib/tema';

import { Aviso, Botao, Campo, Cartao } from './ui';

export function SurpresaDoDia({ cozinhaId }: { cozinhaId: string }) {
  const [actual, setActual] = useState<SurpresaHoje | null>(null);
  const [lida, setLida] = useState(false);
  const [indisponivel, setIndisponivel] = useState(false);
  const [descricao, setDescricao] = useState('');
  const [quantidade, setQuantidade] = useState('');
  const [aGuardar, setAGuardar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function ler() {
    Promise.resolve().then(() => surpresaHoje(cozinhaId)).then(
      (s) => {
        setActual(s);
        setLida(true);
        if (s) {
          setDescricao(s.descricao);
          setQuantidade(String(s.quantidade));
        }
      },
      () => setIndisponivel(true), // servidor sem a funcionalidade ou sem permissão: não mostra nada
    );
  }
  useEffect(ler, [cozinhaId]);
  if (indisponivel || !lida) return null;

  const n = Number(quantidade);
  const valida = descricao.trim().length >= 3 && /^\d+$/.test(quantidade) && n <= 50;

  async function guardar(q: number) {
    setErro(null);
    setAGuardar(true);
    try {
      await definirSurpresa(cozinhaId, descricao.trim(), q);
      ler();
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setAGuardar(false);
    }
  }

  return (
    <Cartao>
      <View style={{ gap: espaco.xs }}>
        <Text style={{ fontWeight: '700', fontSize: 16 }}>🎁 Surpresa de hoje</Text>
        <Text style={{ color: cores.textoSuave }}>
          Tens alguma coisa para oferecer hoje (sobremesa, fruta, uma bebida das sobras)? Vai com alguns pedidos, sem ser prometida, e o
          cliente é avisado. Cada cliente recebe no máximo uma a cada 14 dias. Só funciona com o interruptor «surpresa_cozinha» ligado.
        </Text>
        {actual && (
          <Text style={{ fontWeight: '700', color: cores.sucesso }}>
            {actual.dadas} de {actual.quantidade} já foram ({actual.descricao})
          </Text>
        )}
        <Campo rotulo="O que se oferece (ex.: Mousse de maracujá)" value={descricao} maxLength={60} onChangeText={setDescricao} />
        <Campo rotulo="Quantas hoje" value={quantidade} keyboardType="number-pad" onChangeText={(t) => setQuantidade(t.replace(/\D/g, ''))} />
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Botao titulo={actual ? 'Actualizar a surpresa' : 'Guardar a surpresa'} aCarregar={aGuardar} desactivado={!valida} aoCarregar={() => guardar(n)} />
        {actual && actual.quantidade > actual.dadas && (
          <Botao titulo="Acabou por hoje" variante="texto" aoCarregar={() => guardar(0)} />
        )}
      </View>
    </Cartao>
  );
}
