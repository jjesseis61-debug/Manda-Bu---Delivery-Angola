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

// ---------------------------------------------------------------- Balcão da cozinha
// Parede de azulejos com uma bancada de inox por baixo de cada fila de panelas, e as panelas vistas
// de frente (corpo de inox ou de barro, pegas, concha), com a comida à vista na boca da panela.

/** Parede de azulejos (fica por trás de todo o balcão) */
export function Azulejos({ largura, altura, lado = 36 }: { largura: number; altura: number; lado?: number }) {
  const id = useChave('az');
  if (largura <= 0 || altura <= 0) return null;
  let d = '';
  for (let x = lado; x < largura; x += lado) d += `M ${x} 0 V ${altura} `;
  for (let y = lado; y < altura; y += lado) d += `M 0 ${y} H ${largura} `;
  return (
    <Svg width={largura} height={altura} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#F7F4EF" />
          <Stop offset="1" stopColor="#ECE6DD" />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={largura} height={altura} fill={`url(#${id})`} />
      <Path d={d} stroke="#D6CEC3" strokeWidth={1.2} />
      <Path d={d} stroke="#FFFFFF" strokeWidth={0.6} opacity={0.7} transform="translate(1 1)" />
    </Svg>
  );
}

/** Bancada de inox escovado (ou prateleira de vidro na geleira) por baixo de uma fila */
export function Bancada({ vidro = false }: { vidro?: boolean }) {
  const id = useChave('banc');
  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          {(vidro
            ? ([[0, '#FFFFFF', 0.9], [0.12, '#D5E9F3', 0.8], [1, '#BFDCEB', 0.6]] as const)
            : ([[0, '#F4F6F8', 1], [0.08, '#C9CED4', 1], [0.35, '#E9ECEF', 1], [0.7, '#B9BFC6', 1], [1, '#9AA1A9', 1]] as const)
          ).map(([o, c, op]) => (
            <Stop key={o} offset={o} stopColor={c} stopOpacity={op} />
          ))}
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={100} height={100} fill={`url(#${id})`} />
      <Rect x={0} y={0} width={100} height={1.5} fill="#FFFFFF" opacity={0.9} />
    </Svg>
  );
}

/** Corpo da panela visto de frente: inox (ou barro), pegas e concha; a comida vai por cima, na boca */
export function CorpoPanela({ l, a, barro = false, concha = true }: { l: number; a: number; barro?: boolean; concha?: boolean }) {
  const id = useChave('pan');
  const boca = a * 0.27; // altura da boca (elipse) em cima
  const rx = l * 0.44;
  const cx = l / 2;
  const cy = boca;
  const corpo = barro
    ? ['#5E2A12', '#9B5530', '#C27A4E', '#8A4626', '#4E220E']
    : ['#7B828A', '#E9EDF1', '#BFC5CC', '#F7F9FA', '#8D949C'];
  return (
    <Svg width={l} height={a} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
      <Defs>
        <LinearGradient id={`${id}c`} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={corpo[0]} />
          <Stop offset="0.22" stopColor={corpo[1]} />
          <Stop offset="0.45" stopColor={corpo[2]} />
          <Stop offset="0.62" stopColor={corpo[3]} />
          <Stop offset="1" stopColor={corpo[4]} />
        </LinearGradient>
        <LinearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={barro ? '#C98A5E' : '#F1F3F5'} />
          <Stop offset="1" stopColor={barro ? '#7A3A1A' : '#9AA1A9'} />
        </LinearGradient>
        <RadialGradient id={`${id}s`} cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#000" stopOpacity={0.35} />
          <Stop offset="1" stopColor="#000" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      {/* sombra na bancada */}
      <Ellipse cx={cx} cy={a - 3} rx={rx * 0.95} ry={5} fill={`url(#${id}s)`} />
      {/* pegas */}
      <Rect x={l * 0.02} y={cy + boca * 0.45} width={l * 0.13} height={boca * 0.5} rx={4} fill="#262626" />
      <Rect x={l * 0.85} y={cy + boca * 0.45} width={l * 0.13} height={boca * 0.5} rx={4} fill="#262626" />
      {/* corpo */}
      <Path
        d={`M ${cx - rx} ${cy} L ${cx - rx * 0.96} ${a - 12} Q ${cx - rx * 0.94} ${a - 4} ${cx - rx * 0.8} ${a - 4} L ${cx + rx * 0.8} ${a - 4} Q ${cx + rx * 0.94} ${a - 4} ${cx + rx * 0.96} ${a - 12} L ${cx + rx} ${cy} Z`}
        fill={`url(#${id}c)`}
      />
      {/* reflexo vertical */}
      <Rect x={cx - rx * 0.55} y={cy + 6} width={rx * 0.12} height={a - cy - 18} rx={3} fill="#FFFFFF" opacity={barro ? 0.12 : 0.35} />
      {/* aro da boca */}
      <Ellipse cx={cx} cy={cy} rx={rx + 2} ry={boca * 0.55} fill={`url(#${id}b)`} />
      <Ellipse cx={cx} cy={cy} rx={rx - 3} ry={boca * 0.42} fill={barro ? '#3A1A0A' : '#5F666E'} />
      {concha && <Concha cx={cx} cy={cy} rx={rx} boca={boca} />}
    </Svg>
  );
}

function Concha({ cx, cy, rx, boca }: { cx: number; cy: number; rx: number; boca: number }) {
  return (
    <G>
      <Path d={`M ${cx + rx * 0.4} ${cy + 1} L ${cx + rx * 0.95} ${cy - boca * 1.7}`} stroke="#8D949C" strokeWidth={5} strokeLinecap="round" />
      <Path d={`M ${cx + rx * 0.4} ${cy + 1} L ${cx + rx * 0.95} ${cy - boca * 1.7}`} stroke="#EEF1F3" strokeWidth={2} strokeLinecap="round" />
    </G>
  );
}

/** Só a concha, por cima da comida (a comida é uma fotografia desenhada entre o corpo e a concha) */
export function ConchaPanela({ l, a }: { l: number; a: number }) {
  const boca = a * 0.27;
  return (
    <Svg width={l} height={a} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
      <Concha cx={l / 2} cy={boca} rx={l * 0.44} boca={boca} />
    </Svg>
  );
}
