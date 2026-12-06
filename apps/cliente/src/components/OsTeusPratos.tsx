// «Os teus pratos»: os pratos montados que o cliente guardou com nome (Hook: o investimento dele na app).
// Um toque abre o balcão já servido como da outra vez; só aparecem os que ainda se podem pedir.
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { apagarPratoGuardado, meusPratosGuardados, type PratoGuardado } from '@/lib/api';
import { cores, espaco, raio } from '@/lib/tema';

export function OsTeusPratos() {
  const router = useRouter();
  const [pratos, setPratos] = useState<PratoGuardado[]>([]);
  const ler = useCallback(() => {
    // Falha em silêncio (sem rede, servidor antigo): a secção simplesmente não aparece
    Promise.resolve()
      .then(() => meusPratosGuardados())
      .then((p) => setPratos(p.filter((x) => x.disponivel)))
      .catch(() => setPratos([]));
  }, []);
  useFocusEffect(ler);
  if (pratos.length === 0) return null;
  return (
    <View style={{ gap: espaco.xs }}>
      <Text style={{ fontSize: 15, fontWeight: '700', color: cores.texto }}>⭐ Os teus pratos</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: espaco.s }}>
        {pratos.map((p) => (
          <View
            key={p.id}
            style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: cores.fundoSuave, borderRadius: raio, borderWidth: 1, borderColor: cores.linha }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Pedir ${p.nome}`}
              onPress={() => router.push({ pathname: '/montar/[id]', params: { id: p.cardapio_id, guardado: p.id } })}
              style={{ paddingVertical: espaco.s, paddingLeft: espaco.m, paddingRight: espaco.xs, maxWidth: 220 }}>
              <Text style={{ fontWeight: '700', color: cores.texto }} numberOfLines={1}>
                {p.nome}
              </Text>
              <Text style={{ color: cores.textoSuave, fontSize: 12 }} numberOfLines={1}>
                {p.prato}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Apagar ${p.nome}`}
              hitSlop={8}
              onPress={() => {
                setPratos((l) => l.filter((x) => x.id !== p.id));
                void apagarPratoGuardado(p.id).catch(ler);
              }}
              style={{ paddingHorizontal: espaco.s, paddingVertical: espaco.s }}>
              <Text style={{ color: cores.textoSuave }}>✕</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
