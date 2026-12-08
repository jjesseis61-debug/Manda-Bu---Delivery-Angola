// Instalar a versão web (PWA) no telemóvel, com o ícone no ecrã principal.
// O Chrome do Android já considera o site instalável (manifesto + service worker), mas só mostra
// o convite dele de vez em quando e escondido no menu. Por isso guardamos o evento
// «beforeinstallprompt» (apanhado logo no index.html por scripts/pwa.mjs, antes de a app arrancar)
// e mostramos o nosso botão «Instalar». O iPhone nunca pergunta: aí explicamos o «Adicionar ao ecrã
// principal». Dentro do Facebook/Instagram não dá para instalar: pede-se para abrir no navegador.
import { Platform } from 'react-native';
import { useEffect, useState } from 'react';

type EventoInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
type JanelaMB = Window & { __mbInstalar?: EventoInstalar | null };

export type ModoInstalar =
  | 'instalada' // já está no ecrã principal (ou não é web)
  | 'botao' // Android/computador com o convite do navegador pronto: basta um toque
  | 'iphone' // Safari do iPhone/iPad: Partilhar → Adicionar ao ecrã principal
  | 'android_menu' // Android sem convite (já recusado, outro navegador): menu ⋮ → Instalar/Adicionar
  | 'dentro_de_app' // navegador do Facebook/Instagram/TikTok: abrir no Chrome/Safari primeiro
  | 'nenhum'; // computador sem convite: não incomodar

function ua(): string {
  return typeof navigator === 'undefined' ? '' : navigator.userAgent || '';
}

export function estaInstalada(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return true;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function eIphone(): boolean {
  return /iPad|iPhone|iPod/.test(ua()) || (/Macintosh/.test(ua()) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);
}

export function navegadorDentroDeApp(): boolean {
  return /FBAN|FBAV|FB_IAB|Instagram|Messenger|TikTok|musical_ly|Snapchat|Line\//.test(ua());
}

export function modoInstalar(): ModoInstalar {
  if (estaInstalada()) return 'instalada';
  if (navegadorDentroDeApp()) return 'dentro_de_app';
  if ((window as JanelaMB).__mbInstalar) return 'botao';
  if (eIphone()) return 'iphone';
  if (/Android/.test(ua())) return 'android_menu';
  return 'nenhum';
}

/** Mostra o convite do navegador; devolve true se o cliente aceitou */
export async function pedirInstalacao(): Promise<boolean> {
  const w = window as JanelaMB;
  const e = w.__mbInstalar;
  if (!e) return false;
  w.__mbInstalar = null; // o navegador só deixa usar uma vez
  await e.prompt();
  const { outcome } = await e.userChoice;
  window.dispatchEvent(new Event('mb-instalar'));
  return outcome === 'accepted';
}

/** Modo de instalação, actualizado quando o navegador fica pronto ou a app é instalada */
export function useModoInstalar(): ModoInstalar {
  const [modo, setModo] = useState<ModoInstalar>(() => (Platform.OS === 'web' ? modoInstalar() : 'instalada'));
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window?.addEventListener !== 'function') return;
    const actualizar = () => setModo(modoInstalar());
    const instalada = () => {
      (window as JanelaMB).__mbInstalar = null;
      setModo('instalada');
    };
    actualizar();
    window.addEventListener('mb-instalar', actualizar);
    window.addEventListener('appinstalled', instalada);
    return () => {
      window.removeEventListener('mb-instalar', actualizar);
      window.removeEventListener('appinstalled', instalada);
    };
  }, []);
  return modo;
}

// «Agora não» esconde o convite por uns dias (só neste navegador)
const CHAVE_ADIADO = 'mb-instalar-adiado';
const DIAS_ADIADO = 7;

export function instalacaoAdiada(): boolean {
  try {
    const t = Number(window.localStorage.getItem(CHAVE_ADIADO) || 0);
    return Date.now() - t < DIAS_ADIADO * 24 * 3600 * 1000;
  } catch {
    return false;
  }
}

export function adiarInstalacao(): void {
  try {
    window.localStorage.setItem(CHAVE_ADIADO, String(Date.now()));
  } catch {
    // sem armazenamento: volta a aparecer na próxima visita
  }
}
