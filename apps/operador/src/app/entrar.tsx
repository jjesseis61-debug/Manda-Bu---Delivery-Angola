import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Marca } from '@/components/Marca';
import { Aviso, Botao, Campo, Paragrafo } from '@/components/ui';
import { guardarEntrada, lerUltimaEntrada, numeroComEspacos, numeroLocal } from '@/lib/entrada';
import { telefoneInternacional } from '@/lib/formatar';
import { supabase } from '@/lib/supabase';
import { cores, espaco, raio } from '@/lib/tema';

/**
 * Entrar com o número de telefone e o código recebido por SMS (Supabase Auth).
 * O número com que se entrou da última vez vem preenchido; se a sessão terminou sem a pessoa ter
 * saído, explica porquê (Bandura: não parece que a app se avariou). «+244» fica fixo (Prahalad).
 */
export default function Entrar() {
  const router = useRouter();
  const [telefone, setTelefone] = useState('');
  const [codigo, setCodigo] = useState('');
  const [enviadoPara, setEnviadoPara] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aEnviar, setAEnviar] = useState(false);
  const [lembrado, setLembrado] = useState<string | null>(null);
  const [terminou, setTerminou] = useState(false);

  useEffect(() => {
    let vivo = true;
    lerUltimaEntrada().then((u) => {
      if (!vivo || !u) return;
      setLembrado(u.numero);
      setTerminou(!u.saiu);
      setTelefone((t) => t || numeroComEspacos(u.numero));
    });
    return () => {
      vivo = false;
    };
  }, []);

  async function pedirCodigo() {
    setErro(null);
    const numero = telefoneInternacional(telefone);
    if (!numero) {
      setErro('Escreve um número angolano com 9 dígitos (ex.: 923 456 789).');
      return;
    }
    setAEnviar(true);
    const { error } = await supabase.auth.signInWithOtp({ phone: numero });
    setAEnviar(false);
    if (error) setErro('Não conseguimos enviar o SMS. Tenta outra vez dentro de um minuto.');
    else setEnviadoPara(numero);
  }

  async function confirmar() {
    if (!enviadoPara) return;
    setErro(null);
    setAEnviar(true);
    const { error } = await supabase.auth.verifyOtp({ phone: enviadoPara, token: codigo.trim(), type: 'sms' });
    setAEnviar(false);
    if (error) setErro('Código errado ou expirado.');
    else {
      await guardarEntrada(enviadoPara);
      router.replace('/');
    }
  }

  const preenchido = !!lembrado && numeroLocal(telefone) === lembrado;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: cores.fundo }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, padding: espaco.xl, justifyContent: 'center', gap: espaco.l }}>
        <Marca grande />
        {!enviadoPara ? (
          <>
            {terminou ? (
              <View
                style={{ backgroundColor: cores.avisoFundo, borderLeftWidth: 4, borderLeftColor: '#E8A33D', borderRadius: raio, padding: espaco.m, gap: 2 }}>
                <Text style={{ fontWeight: '700', fontSize: 16, color: cores.texto }}>A tua sessão terminou</Text>
                <Text style={{ color: cores.aviso, fontSize: 14, lineHeight: 20 }}>
                  Acontece quando a app fica muitos dias sem abrir ou quando se sai em todos os telemóveis. Entra outra vez: é rápido.
                </Text>
              </View>
            ) : (
              <Paragrafo>Entra com o teu número de telefone. Enviamos um código por SMS.</Paragrafo>
            )}
            <View>
              <Text style={{ fontSize: 13, color: cores.textoSuave, marginBottom: espaco.xs }}>{lembrado ? 'O teu número' : 'Telefone'}</Text>
              <View
                style={{
                  flexDirection: 'row',
                  borderWidth: preenchido ? 2 : 1,
                  borderColor: preenchido ? cores.marca : cores.contorno,
                  borderRadius: raio,
                  overflow: 'hidden',
                  backgroundColor: '#fff',
                }}>
                <View style={{ justifyContent: 'center', paddingHorizontal: espaco.m, backgroundColor: cores.fundoSuave, borderRightWidth: 1, borderRightColor: cores.linha }}>
                  <Text style={{ fontSize: 16, fontWeight: '700', color: cores.texto }}>🇦🇴 +244</Text>
                </View>
                <TextInput
                  accessibilityLabel="Telefone"
                  placeholder="923 456 789"
                  placeholderTextColor={cores.textoSuave}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  maxLength={13}
                  value={telefone}
                  onChangeText={(t) => setTelefone(numeroComEspacos(t))}
                  style={{ flex: 1, paddingHorizontal: espaco.m, paddingVertical: espaco.m, fontSize: 17, color: cores.texto }}
                />
              </View>
              <Text style={{ fontSize: 13, color: cores.textoSuave, marginTop: espaco.xs }}>
                {lembrado ? 'O mesmo número que a tua cozinha registou.' : 'Usa o número que a tua cozinha registou.'}
              </Text>
            </View>
            {erro && <Aviso tipo="erro">{erro}</Aviso>}
            <Botao titulo="Receber código" aoCarregar={pedirCodigo} aCarregar={aEnviar} />
            {preenchido && (
              <Botao
                titulo="Usar outro número"
                variante="texto"
                aoCarregar={() => {
                  setTelefone('');
                  setTerminou(false);
                }}
              />
            )}
            <View style={{ backgroundColor: cores.fundoSuave, borderRadius: raio, padding: espaco.m }}>
              <Text style={{ fontSize: 14, color: cores.texto, lineHeight: 20 }}>
                📞 <Text style={{ fontWeight: '700' }}>Não recebeste o SMS?</Text> Espera 1 minuto e tenta de novo. Se continuar, fala com o
                responsável da tua cozinha.
              </Text>
            </View>
          </>
        ) : (
          <>
            <Paragrafo>Escreve o código que enviámos para {enviadoPara}.</Paragrafo>
            <Campo
              rotulo="Código do SMS"
              placeholder="123456"
              keyboardType="number-pad"
              autoComplete="sms-otp"
              textContentType="oneTimeCode"
              value={codigo}
              onChangeText={setCodigo}
            />
            {erro && <Aviso tipo="erro">{erro}</Aviso>}
            <Botao titulo="Entrar" aoCarregar={confirmar} aCarregar={aEnviar} desactivado={codigo.trim().length < 4} />
            <Botao titulo="Mudar o número" variante="texto" aoCarregar={() => setEnviadoPara(null)} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
