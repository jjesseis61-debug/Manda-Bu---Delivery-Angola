import { Linking, Share } from 'react-native';

import { legendaPartilha, registarPartilha } from './api';
import { linkPartilhaPrato } from './convite';
import { EMPRESA } from './empresa';
import { mensagemPartilhaPrato } from './formatar';

export type ConvitePartilha = { codigo: string; desconto: number; minimo?: number };

/**
 * O convite que vai com a partilha: só quem tem conta (e código) com o Convida ligado.
 * O visitante partilha sem código (ainda não tem um).
 */
export function convitePartilhaDe(
  perfil: { codigo?: string | null } | null,
  parametros: { desconto_indicado: number; desconto_subtotal_minimo?: number | null } | null,
  indicacaoLigada: boolean,
): ConvitePartilha | null {
  return indicacaoLigada && perfil?.codigo && parametros
    ? { codigo: perfil.codigo, desconto: parametros.desconto_indicado, minimo: parametros.desconto_subtotal_minimo ?? 0 }
    : null;
}

/**
 * Partilha um prato no WhatsApp (abre o WhatsApp com a mensagem pronta); se o WhatsApp não existir,
 * cai no menu de partilha nativo. O link aponta para a página do prato (foto + nome + preço na
 * pré-visualização). Com o código de convite de quem partilha, o link leva-o (`?r=`), a mensagem
 * diz o desconto do amigo e a partilha conta para o painel do embaixador.
 */
export async function partilharPrato(nome: string, cardapioId: string, convite?: ConvitePartilha | null): Promise<void> {
  // O que é o prato (legenda da cozinha); se demorar ou falhar, partilha-se sem ela
  const legenda = await Promise.race([
    legendaPartilha(cardapioId).catch(() => null),
    new Promise<null>((r) => setTimeout(() => r(null), 1500)),
  ]);
  const mensagem = mensagemPartilhaPrato(nome, EMPRESA.nome, linkPartilhaPrato(cardapioId, convite?.codigo), convite, legenda);
  if (convite) void registarPartilha().catch(() => undefined);
  const whatsapp = `whatsapp://send?text=${encodeURIComponent(mensagem)}`;
  if (await Linking.canOpenURL(whatsapp).catch(() => false)) {
    await Linking.openURL(whatsapp).catch(() => undefined);
  } else {
    await Share.share({ message: mensagem }).catch(() => undefined);
  }
}
