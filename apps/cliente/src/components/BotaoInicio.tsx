import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, Text } from 'react-native';

import { cores } from '@/lib/tema';

/**
 * No cabeçalho, quando o ecrã foi aberto directamente (notificação, link ou página recarregada na web)
 * e não há ecrã anterior: em vez da seta para trás, um caminho para o início — nunca um beco sem saída.
 */
export function BotaoInicio() {
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.replace('/inicio')}
      accessibilityRole="button"
      accessibilityLabel="Ir para o início"
      hitSlop={10}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4, marginRight: 8 }}>
      <Ionicons name="home-outline" size={22} color={cores.marca} />
      <Text style={{ color: cores.marca, fontWeight: '700', fontSize: 15 }}>Início</Text>
    </Pressable>
  );
}
