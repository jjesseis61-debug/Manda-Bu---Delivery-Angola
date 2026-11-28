// A loiça e o tabuleiro desenhados com luz e sombra (SVG), para o prato servido parecer real:
// tabuleiro de madeira com veios, aba levantada e pegas; pratos de porcelana com aba, poço e reflexo;
// guardanapo com garfo e faca; brilho no vidro do copo. Tudo vectorial: sem imagens para descarregar
// (Prahalad: poupa dados) e nítido em qualquer ecrã.
import { useId } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

/** Identificador único (os gradientes SVG são globais na página web) */
function useChave(prefixo: string) {
  return prefixo + useId().replace(/[^a-zA-Z0-9]/g, '');
}

/** Veios da madeira: curvas suaves, sempre iguais para o mesmo tabuleiro (sem sorteio a cada desenho) */
function veios(l: number, a: number, x0: number, y0: number) {
  const linhas: { d: string; o: number; w: number }[] = [];
  const n = Math.max(6, Math.round(a / 9));
  for (let i = 0; i < n; i++) {
    const y = y0 + ((i + 0.5) * a) / n;
    const amp = 1.5 + ((i * 37) % 5) * 0.6;
    const fase = (i * 53) % 7;
    const p = (t: number) => y + Math.sin(t / 23 + fase) * amp;
    let d = `M ${x0} ${p(0).toFixed(1)}`;
    for (let x = 18; x <= l; x += 18) {
      d += ` Q ${(x0 + x - 9).toFixed(1)} ${(p(x - 9) + (i % 2 ? 1.2 : -1.2)).toFixed(1)} ${(x0 + x).toFixed(1)} ${p(x).toFixed(1)}`;
    }
    linhas.push({ d, o: 0.1 + ((i * 29) % 4) * 0.035, w: 0.6 + ((i * 17) % 3) * 0.35 });
  }
  // Dois nós da madeira
  return linhas;
}

/** O tabuleiro de madeira (fica por trás do que está em cima dele) */
export function FundoTabuleiro({ largura, altura, k }: { largura: number; altura: number; k: number }) {
  const id = useChave('tab');
  if (largura <= 0 || altura <= 0) return null;
  const raio = 16 * k + 4;
  const aba = Math.max(4, 9 * k);
  const pegaL = Math.max(5, 9 * k);
  const pegaA = Math.min(altura * 0.32, 46 * k + 8);
  const xi = aba;
  const yi = aba;
  const li = largura - 2 * aba;
  const ai = altura - 2 * aba;
  return (
    <Svg width={largura} height={altura} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
      <Defs>
        <LinearGradient id={`${id}aba`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#C8925A" />
          <Stop offset="0.5" stopColor="#A86E38" />
          <Stop offset="1" stopColor="#82522A" />
        </LinearGradient>
        <LinearGradient id={`${id}chao`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#D6A56B" />
          <Stop offset="0.45" stopColor="#C38F55" />
          <Stop offset="1" stopColor="#B07B43" />
        </LinearGradient>
        <LinearGradient id={`${id}sombra`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#3B2410" stopOpacity="0.35" />
          <Stop offset="0.12" stopColor="#3B2410" stopOpacity="0" />
        </LinearGradient>
      </Defs>
      {/* aba (a borda levantada), com luz em cima e sombra em baixo */}
      <Rect x="0" y="0" width={largura} height={altura} rx={raio} fill={`url(#${id}aba)`} />
      <Rect x="0.75" y="0.75" width={largura - 1.5} height={altura - 1.5} rx={raio - 0.5} fill="none" stroke="#FFFFFF" strokeOpacity="0.28" strokeWidth="1.2" />
      {/* fundo do tabuleiro com os veios */}
      <Rect x={xi} y={yi} width={li} height={ai} rx={Math.max(4, raio - aba)} fill={`url(#${id}chao)`} />
      <G opacity={1}>
        {veios(li, ai, xi, yi).map((v, i) => (
          <Path key={i} d={v.d} stroke="#6B4220" strokeOpacity={v.o} strokeWidth={v.w} fill="none" />
        ))}
        <Ellipse cx={xi + li * 0.72} cy={yi + ai * 0.3} rx={6 * k + 2} ry={2.4 * k + 1} fill="none" stroke="#6B4220" strokeOpacity="0.18" strokeWidth="0.9" />
        <Ellipse cx={xi + li * 0.18} cy={yi + ai * 0.78} rx={4 * k + 2} ry={1.8 * k + 1} fill="none" stroke="#6B4220" strokeOpacity="0.15" strokeWidth="0.8" />
      </G>
      {/* sombra da aba sobre o fundo (a borda é mais alta) e verniz */}
      <Rect x={xi} y={yi} width={li} height={ai} rx={Math.max(4, raio - aba)} fill={`url(#${id}sombra)`} />
      <Rect x={xi} y={yi} width={li} height={ai} rx={Math.max(4, raio - aba)} fill="none" stroke="#4A2C12" strokeOpacity="0.35" strokeWidth="1" />
      <Path d={`M ${xi + li * 0.08} ${yi + 3} L ${xi + li * 0.55} ${yi + 3}`} stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth={1.5} strokeLinecap="round" />
      {/* pegas recortadas nas pontas */}
      {[aba / 2 - pegaL / 2 + 0.5, largura - aba / 2 - pegaL / 2 - 0.5].map((x, i) => (
        <G key={i}>
          <Rect x={x} y={altura / 2 - pegaA / 2} width={pegaL} height={pegaA} rx={pegaL / 2} fill="#3E2410" />
          <Rect x={x + 1} y={altura / 2 - pegaA / 2 + 1.5} width={pegaL - 2} height={pegaA * 0.35} rx={(pegaL - 2) / 2} fill="#000000" fillOpacity="0.25" />
        </G>
      ))}
    </Svg>
  );
}

/**
 * Prato de porcelana visto de cima: aba com brilho, poço ligeiramente fundo e sombra no tabuleiro.
 * `poco` devolve o diâmetro da parte onde se serve a comida.
 */
export const pocoDoPrato = (d: number) => d * 0.76;

export function PratoPorcelana({ d }: { d: number }) {
  const id = useChave('pr');
  const r = d / 2;
  const poco = pocoDoPrato(d) / 2;
  return (
    <Svg width={d + 8} height={d + 8} style={{ position: 'absolute', left: -2, top: -1 }} pointerEvents="none">
      <Defs>
        <RadialGradient id={`${id}sombra`} cx="50%" cy="50%" r="50%">
          <Stop offset="0.82" stopColor="#2A1606" stopOpacity="0.38" />
          <Stop offset="1" stopColor="#2A1606" stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id={`${id}aba`} cx="42%" cy="38%" r="62%">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.72" stopColor="#F8F7F4" />
          <Stop offset="0.93" stopColor="#E7E3DC" />
          <Stop offset="1" stopColor="#D3CEC5" />
        </RadialGradient>
        <RadialGradient id={`${id}poco`} cx="56%" cy="58%" r="55%">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.8" stopColor="#F4F2EE" />
          <Stop offset="1" stopColor="#E2DED6" />
        </RadialGradient>
      </Defs>
      {/* sombra do prato no tabuleiro, um pouco para baixo e para a direita */}
      <Circle cx={r + 4} cy={r + 6} r={r + 3} fill={`url(#${id}sombra)`} />
      <Circle cx={r + 2} cy={r + 1} r={r} fill={`url(#${id}aba)`} stroke="#CFC9BF" strokeWidth="0.8" />
      {/* friso fino da aba */}
      <Circle cx={r + 2} cy={r + 1} r={r * 0.93} fill="none" stroke="#E9E4DC" strokeWidth={Math.max(0.6, d / 160)} />
      {/* poço: degrau com sombra do lado da luz e brilho do outro */}
      <Circle cx={r + 2} cy={r + 1} r={poco + 1.2} fill="none" stroke="#C9C3B8" strokeOpacity="0.7" strokeWidth={Math.max(1, d / 90)} />
      <Circle cx={r + 2} cy={r + 1} r={poco} fill={`url(#${id}poco)`} />
      {/* brilho da luz na aba (canto de cima à esquerda) */}
      <Path
        d={`M ${r + 2 - r * 0.78} ${r + 1 - r * 0.38} A ${r * 0.87} ${r * 0.87} 0 0 1 ${r + 2 - r * 0.2} ${r + 1 - r * 0.85}`}
        stroke="#FFFFFF"
        strokeOpacity="0.95"
        strokeWidth={Math.max(1.5, d / 45)}
        strokeLinecap="round"
        fill="none"
      />
    </Svg>
  );
}

/** Por cima da comida: a curva do poço (sombra nos bordos) e um reflexo leve, para a comida assentar no prato */
export function VolumeDaComida({ d }: { d: number }) {
  const id = useChave('vol');
  return (
    <Svg width={d} height={d} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
      <Defs>
        <RadialGradient id={`${id}`} cx="46%" cy="44%" r="54%">
          <Stop offset="0.62" stopColor="#000000" stopOpacity="0" />
          <Stop offset="1" stopColor="#1E1208" stopOpacity="0.32" />
        </RadialGradient>
        <RadialGradient id={`${id}b`} cx="30%" cy="26%" r="38%">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.28" />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Circle cx={d / 2} cy={d / 2} r={d / 2} fill={`url(#${id})`} />
      <Circle cx={d / 2} cy={d / 2} r={d / 2} fill={`url(#${id}b)`} />
    </Svg>
  );
}

/** Guardanapo de pano dobrado com garfo e faca de inox, ao lado do prato */
export function Talheres({ altura }: { altura: number }) {
  const id = useChave('tal');
  const l = altura * 0.3;
  const a = altura;
  const xg = l * 0.33; // garfo
  const xf = l * 0.7; // faca
  return (
    <Svg width={l + 4} height={a + 4} pointerEvents="none">
      <Defs>
        <LinearGradient id={`${id}pano`} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.55" stopColor="#F3F1EC" />
          <Stop offset="1" stopColor="#E2DED6" />
        </LinearGradient>
        <LinearGradient id={`${id}inox`} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#8E979F" />
          <Stop offset="0.35" stopColor="#F4F6F8" />
          <Stop offset="0.6" stopColor="#C3CAD0" />
          <Stop offset="1" stopColor="#7D868E" />
        </LinearGradient>
      </Defs>
      {/* sombra e guardanapo */}
      <Rect x="3" y="4" width={l} height={a - 2} rx="3" fill="#2A1606" fillOpacity="0.22" />
      <Rect x="1" y="1" width={l} height={a - 2} rx="3" fill={`url(#${id}pano)`} stroke="#DAD5CC" strokeWidth="0.6" />
      <Path d={`M 1 ${a * 0.34} L ${l + 1} ${a * 0.3}`} stroke="#CFC9BE" strokeWidth="0.9" />
      <Path d={`M 1 ${a * 0.35} L ${l + 1} ${a * 0.31}`} stroke="#FFFFFF" strokeWidth="0.8" />
      {/* garfo: 4 dentes, pescoço e cabo */}
      <G>
        {[0, 1, 2, 3].map((i) => (
          <Rect key={i} x={xg - l * 0.1 + i * l * 0.066} y={a * 0.06} width={Math.max(0.8, l * 0.035)} height={a * 0.16} rx="0.5" fill={`url(#${id}inox)`} />
        ))}
        <Path
          d={`M ${xg - l * 0.11} ${a * 0.2} Q ${xg} ${a * 0.3} ${xg + l * 0.11} ${a * 0.2} L ${xg + l * 0.05} ${a * 0.36} L ${xg - l * 0.05} ${a * 0.36} Z`}
          fill={`url(#${id}inox)`}
        />
        <Rect x={xg - l * 0.055} y={a * 0.35} width={l * 0.11} height={a * 0.6} rx={l * 0.05} fill={`url(#${id}inox)`} stroke="#6F7880" strokeWidth="0.4" />
      </G>
      {/* faca: lâmina com fio e cabo */}
      <G>
        <Path
          d={`M ${xf - l * 0.06} ${a * 0.5} L ${xf - l * 0.06} ${a * 0.1} Q ${xf - l * 0.02} ${a * 0.04} ${xf + l * 0.08} ${a * 0.08} L ${xf + l * 0.06} ${a * 0.5} Z`}
          fill={`url(#${id}inox)`}
          stroke="#6F7880"
          strokeWidth="0.4"
        />
        <Rect x={xf - l * 0.07} y={a * 0.49} width={l * 0.14} height={a * 0.46} rx={l * 0.06} fill={`url(#${id}inox)`} stroke="#6F7880" strokeWidth="0.4" />
      </G>
    </Svg>
  );
}

/** Brilho do vidro (copo) ou do alumínio (lata), por cima da bebida */
export function BrilhoBebida({ largura, altura, tipo }: { largura: number; altura: number; tipo: 'copo' | 'lata' }) {
  const id = useChave('br');
  return (
    <View style={{ position: 'absolute', left: 0, top: 0, width: largura, height: altura }} pointerEvents="none">
      <Svg width={largura} height={altura}>
        <Defs>
          <LinearGradient id={`${id}`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#000000" stopOpacity={tipo === 'lata' ? 0.25 : 0.12} />
            <Stop offset="0.22" stopColor="#FFFFFF" stopOpacity={tipo === 'lata' ? 0.55 : 0.6} />
            <Stop offset="0.34" stopColor="#FFFFFF" stopOpacity="0" />
            <Stop offset="0.8" stopColor="#000000" stopOpacity="0" />
            <Stop offset="1" stopColor="#000000" stopOpacity={tipo === 'lata' ? 0.3 : 0.15} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={largura} height={altura} fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
