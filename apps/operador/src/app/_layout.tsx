import * as Notifications from 'expo-notifications';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { rotaDaNotificacao } from '@/lib/push';
import { SessaoProvider } from '@/lib/sessao';
import { cores } from '@/lib/tema';

/** Abre o ecrã certo ao tocar numa notificação (N12 -> Equipa) */
function AbrirNotificacoes() {
  const router = useRouter();
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((resposta) => {
      const rota = rotaDaNotificacao(resposta.notification.request.content.data);
      if (rota) router.push(rota);
    });
    return () => sub.remove();
  }, [router]);
  return null;
}

export default function LayoutRaiz() {
  return (
    <SessaoProvider>
      <AbrirNotificacoes />
      <Stack
        screenOptions={{
          headerTintColor: cores.marca,
          headerTitleStyle: { color: cores.texto },
          headerBackButtonDisplayMode: 'minimal',
        }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="entrar" options={{ headerShown: false }} />
        <Stack.Screen name="sem-acesso" options={{ headerShown: false }} />
        <Stack.Screen name="inicio" options={{ title: 'Manda Bué · Operador', headerBackVisible: false }} />
        <Stack.Screen name="notificacoes" options={{ title: 'Notificações' }} />
        <Stack.Screen name="receitas" options={{ title: 'Receitas' }} />
        <Stack.Screen name="painel" options={{ title: 'Painel do programa' }} />
        <Stack.Screen name="verificacao" options={{ title: 'Verificação' }} />
        <Stack.Screen name="levantamentos" options={{ title: 'Levantamentos' }} />
        <Stack.Screen name="caixa" options={{ title: 'Caixa' }} />
        <Stack.Screen name="conferencia" options={{ title: 'Conferência' }} />
        <Stack.Screen name="reclamacoes" options={{ title: 'Reclamações' }} />
        <Stack.Screen name="analista" options={{ title: 'Analista' }} />
        <Stack.Screen name="teste-fotos" options={{ title: 'Teste das fotografias' }} />
        <Stack.Screen name="habito" options={{ title: 'Hábito dos clientes' }} />
        <Stack.Screen name="teste-balcao" options={{ title: 'Teste do balcão de panelas' }} />
        <Stack.Screen name="equipas/index" options={{ title: 'Equipas no trabalho' }} />
        <Stack.Screen name="equipas/[id]" options={{ title: 'Equipa' }} />
        <Stack.Screen name="teste-compromisso" options={{ title: 'Teste do compromisso' }} />
        <Stack.Screen name="pagamentos-antes" options={{ title: 'Pagamentos antes' }} />
        <Stack.Screen name="encomendas" options={{ title: 'Encomendas' }} />
        <Stack.Screen name="vigilancia" options={{ title: 'Vigilância do Convida' }} />
        <Stack.Screen name="saldos-expirados" options={{ title: 'Saldos expirados' }} />
        <Stack.Screen name="zonas-vendas" options={{ title: 'O que se compra em cada zona' }} />
        <Stack.Screen name="condominios" options={{ title: 'Condomínios' }} />
        <Stack.Screen name="campanhas" options={{ title: 'Campanhas' }} />
        <Stack.Screen name="turno" options={{ title: 'Gerente de turno' }} />
        <Stack.Screen name="compras" options={{ title: 'Stock e compras' }} />
        <Stack.Screen name="atendimento" options={{ title: 'Atendimento' }} />
        <Stack.Screen name="estimulos" options={{ title: 'Estímulos do mês' }} />
        <Stack.Screen name="pedido/[id]" options={{ title: 'Histórico do pedido' }} />
        <Stack.Screen name="pacotes" options={{ title: 'Pacotes do mês' }} />
        <Stack.Screen name="zonas" options={{ title: 'Zonas de entrega' }} />
        <Stack.Screen name="embaixadores" options={{ title: 'Embaixadores' }} />
        <Stack.Screen name="parametros" options={{ title: 'Parâmetros e interruptores' }} />
        <Stack.Screen name="cozinhas/index" options={{ title: 'Cozinhas' }} />
        <Stack.Screen name="cozinhas/[id]/index" options={{ title: 'Cozinha' }} />
        <Stack.Screen name="cozinhas/[id]/cardapio" options={{ title: 'Cardápio' }} />
        <Stack.Screen name="cozinhas/[id]/custos" options={{ title: 'Custos e margens' }} />
        <Stack.Screen name="cozinhas/[id]/despesas" options={{ title: 'Despesas da cozinha' }} />
        <Stack.Screen name="cozinhas/opcoes/[prato]" options={{ title: 'Opções do prato', presentation: 'modal' }} />
        <Stack.Screen name="cozinhas/horarios/[prato]" options={{ title: 'Horários do prato', presentation: 'modal' }} />
        <Stack.Screen name="cozinhas/historico" options={{ title: 'Histórico do cardápio' }} />
        <Stack.Screen name="cozinhas/impacto-preco" options={{ title: 'Impacto do preço' }} />
        <Stack.Screen name="relatorios" options={{ title: 'Relatórios de cozinha' }} />
        <Stack.Screen name="entregas" options={{ title: 'Pedidos e entregas' }} />
        <Stack.Screen name="agendados" options={{ title: 'Pedidos agendados' }} />
        <Stack.Screen name="estafetas" options={{ title: 'Estafetas' }} />
        <Stack.Screen name="moderacao" options={{ title: 'Moderação' }} />
        <Stack.Screen name="auditoria" options={{ title: 'Auditoria' }} />
        <Stack.Screen name="equipa" options={{ title: 'Equipa' }} />
        <Stack.Screen name="grupos" options={{ title: 'Grupos do dia' }} />
        <Stack.Screen name="acertos" options={{ title: 'Acertos com as cozinhas' }} />
        <Stack.Screen name="faturas" options={{ title: 'Faturas das vendas' }} />
        <Stack.Screen name="compensacoes" options={{ title: 'Compensações' }} />
        <Stack.Screen name="contas-empresas" options={{ title: 'Contas das empresas' }} />
        <Stack.Screen name="estafetas-pagamentos" options={{ title: 'Pagamento dos estafetas' }} />
        <Stack.Screen name="servico-entregas" options={{ title: 'Serviço de entregas contratado' }} />
        <Stack.Screen name="resultados" options={{ title: 'Resultados do mês' }} />
        <Stack.Screen name="obrigacoes" options={{ title: 'Obrigações e tesouraria' }} />
        <Stack.Screen name="rh/index" options={{ title: 'Fichas e contratos' }} />
        <Stack.Screen name="rh/[id]" options={{ title: 'Ficha do trabalhador' }} />
        <Stack.Screen name="rh-folha" options={{ title: 'Folha de salários' }} />
        <Stack.Screen name="rh-parametros" options={{ title: 'Tabela do IRT e Segurança Social' }} />
      </Stack>
      <StatusBar style="dark" />
    </SessaoProvider>
  );
}
