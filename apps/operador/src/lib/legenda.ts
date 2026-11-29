// Legenda de partilha do prato (igual à função legenda_do_prato da base de dados): a escrita pela
// cozinha, ou a primeira frase da descrição quando tem 15 a 110 letras e não é uma lista nem está
// cortada. Vai no cartão do WhatsApp e na mensagem de quem partilha, antes do preço.

export const LEGENDA_MAX = 110;

export function legendaDoPrato(legenda: string | null | undefined, descricao: string | null | undefined): string | null {
  const escrita = (legenda ?? '').trim();
  let f: string | null = escrita || null;
  if (!f) {
    const linha = (descricao ?? '').split(/[\r\n]+/)[0] ?? '';
    const frase = (/^(.*?[.!?])(\s.*)?$/.exec(linha)?.[1] ?? linha).trim();
    const boa = frase.length >= 15 && frase.length <= LEGENDA_MAX && !/^[0-9]/.test(frase) && !/(\.\.\.|…)$/.test(frase);
    f = boa ? frase : null;
  }
  return f ? f.replace(/[.;:,\s]+$/, '') || null : null;
}

/** A descrição do cartão do WhatsApp, como o amigo a vai ver (sem o código de quem partilha) */
export function descricaoDoCartao(legenda: string | null, preco: string): string {
  return legenda ? `${legenda} · ${preco} 🍲` : `${preco} · Comida de casa, entregue quente 🍲`;
}
