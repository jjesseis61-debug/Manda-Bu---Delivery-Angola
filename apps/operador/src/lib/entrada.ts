// Último número com que se entrou neste telemóvel: o ecrã de entrada já o traz preenchido e, se a
// sessão terminou sem a pessoa ter saído (ex.: muitos dias sem abrir), explica porquê.
import AsyncStorage from '@react-native-async-storage/async-storage';

const CHAVE = 'mb_operador_entrada';

export type UltimaEntrada = { numero: string; saiu: boolean };

/** 9 dígitos do número angolano (sem +244) */
export function numeroLocal(texto: string): string {
  return texto.replace(/\D/g, '').replace(/^(00)?244(?=\d{9}$)/, '').slice(0, 9);
}

/** «923456789» → «923 456 789» */
export function numeroComEspacos(texto: string): string {
  const d = numeroLocal(texto);
  return [d.slice(0, 3), d.slice(3, 6), d.slice(6, 9)].filter(Boolean).join(' ');
}

export async function lerUltimaEntrada(): Promise<UltimaEntrada | null> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(CHAVE)) ?? 'null');
    return v && typeof v.numero === 'string' && /^9\d{8}$/.test(v.numero) ? { numero: v.numero, saiu: !!v.saiu } : null;
  } catch {
    return null;
  }
}

export async function guardarEntrada(numero: string): Promise<void> {
  await AsyncStorage.setItem(CHAVE, JSON.stringify({ numero: numeroLocal(numero), saiu: false })).catch(() => undefined);
}

/** Saiu de propósito: o número fica lembrado, mas não se diz que «a sessão terminou» */
export async function marcarSaida(): Promise<void> {
  const u = await lerUltimaEntrada();
  if (u) await AsyncStorage.setItem(CHAVE, JSON.stringify({ ...u, saiu: true })).catch(() => undefined);
}
