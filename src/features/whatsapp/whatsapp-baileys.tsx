'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { ApiError, api, clientes } from '@/lib/api';
import { queryError } from './whatsapp-display';
import type { WhatsappContext } from './whatsapp-api';

type Estado = {
  habilitado: boolean;
  status: 'DESABILITADO' | 'DESCONECTADO' | 'CONECTANDO' | 'QR_CODE' | 'CONECTADO' | 'ERRO';
  qr: string | null;
  salvo: boolean;
  ultimoTeste: string | null;
  destinatarioTeste: string | null;
  modo: 'DEMO' | 'ROTINA' | null;
  testado: boolean;
  rotinaAtiva: boolean;
  automaticoAtivo?: boolean;
  lembretes?: { d1: boolean; d0: boolean; d3: boolean };
  limiteDiario?: number;
  pausado?: boolean;
  numeroConectado?: string | null;
  demonstracao?: boolean;
  enviosReaisLiberados?: boolean;
};
const caminho = '/whatsapp/baileys';
const statusLabel: Record<Estado['status'], string> = {
  DESABILITADO: 'Não habilitado',
  DESCONECTADO: 'Desconectado',
  CONECTANDO: 'Conectando...',
  QR_CODE: 'Aguardando leitura do QR Code',
  CONECTADO: 'Conectado',
  ERRO: 'Falha na conexão',
};

export function WhatsappBaileys({ context }: { context: WhatsappContext }) {
  const [ocupado, setOcupado] = useState(false);
  const [confirmado, setConfirmado] = useState(false);
  const [testado, setTestado] = useState(false);
  const [aviso, setAviso] = useState('');
  const [falha, setFalha] = useState('');
  const [clienteTeste, setClienteTeste] = useState('');
  const [opcoes, setOpcoes] = useState<{
    automaticoAtivo: boolean;
    lembretes: { d1: boolean; d0: boolean; d3: boolean };
    limiteDiario: number;
  } | null>(null);
  const query = useQuery({
    queryKey: ['whatsapp', context.organizacaoId, context.areaId, 'baileys-demo'],
    queryFn: ({ signal }) => api<Estado>(caminho + '/status', { signal, cache: 'no-store' }, context),
    refetchInterval: (q) => {
      const s = q.state.data?.status;
      return s === 'CONECTANDO' || s === 'QR_CODE' || s === 'CONECTADO' ? 2500 : false;
    },
    refetchIntervalInBackground: false,
    retry: false,
    gcTime: 0,
  });
  const estado = query.data;
  const demonstracao = estado?.demonstracao ?? true;
  const configuracao = opcoes ?? {
    automaticoAtivo: estado?.automaticoAtivo ?? false,
    lembretes: estado?.lembretes ?? { d1: true, d0: true, d3: true },
    limiteDiario: estado?.limiteDiario ?? 20,
  };
  const clientesQuery = useQuery({
    queryKey: ['whatsapp', context.organizacaoId, context.areaId, 'clientes-teste'],
    queryFn: () => clientes(context.organizacaoId, context.areaId),
    enabled: estado?.habilitado === true && estado?.demonstracao === false,
    retry: false,
  });
  const clientesAutorizados = (clientesQuery.data ?? []).filter((cliente) =>
    cliente.ativo && cliente.aceite_whatsapp && cliente.telefone?.startsWith('+55'));
  const ativo = estado?.status === 'CONECTANDO' || estado?.status === 'QR_CODE' || estado?.status === 'CONECTADO';
  async function acao(operacao: 'conectar' | 'parar' | 'testar' | 'testar-cliente' | 'sessao') {
    setOcupado(true);
    setAviso('');
    setFalha('');
    try {
      if (operacao === 'testar' || operacao === 'testar-cliente') {
        setTestado(true);
        setConfirmado(false);
        const resultado = await api<{ status: string }>(caminho + '/' + operacao, {
          method: 'POST',
          body: JSON.stringify(operacao === 'testar' ? { confirmado: true } : { clienteId: clienteTeste }),
        }, context);
        setAviso(resultado.status === 'CANCELADO' ?
          'Teste cancelado porque a autorização do cliente mudou.' :
          'Mensagem submetida. Confirme o recebimento no celular de teste.');
      } else {
        await api(caminho + '/' + operacao, {
          method: operacao === 'sessao' ? 'DELETE' : 'POST',
        }, context);
        if (operacao === 'conectar') { setTestado(false); setConfirmado(false); }
        if (operacao === 'sessao') setAviso('Sessão apagada. Remova também o aparelho conectado no WhatsApp.');
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) setTestado(false);
      setFalha(error instanceof Error ? queryError(error) : 'Não foi possível concluir a operação.');
    } finally {
      await query.refetch();
      setOcupado(false);
    }
  }
  async function salvarConfiguracao(automaticoAtivo = configuracao.automaticoAtivo, retomar = false) {
    setOcupado(true);
    setFalha('');
    setAviso('');
    try {
      await api<Estado>(caminho + '/configuracao', {
        method: 'PUT',
        body: JSON.stringify({ ...configuracao, automaticoAtivo, retomar }),
      }, context);
      setOpcoes(null);
      setAviso(automaticoAtivo ? 'Preferências salvas. As cobranças dependem da liberação no servidor.' :
        'Cobranças automáticas desativadas para esta área.');
    } catch (error) {
      setFalha(error instanceof Error ? queryError(error) : 'Não foi possível salvar as preferências.');
    } finally {
      await query.refetch();
      setOcupado(false);
    }
  }
  return (
    <section className="surface space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Conectar por QR Code</h2>
          <p className="mt-1 text-sm text-slate-600">WhatsApp por QR Code{demonstracao ? ' · modo demonstração' : ''}</p>
        </div>
        <span role="status" className="rounded-full bg-teal-50 px-3 py-1 text-sm font-medium text-teal-900">
          {estado ? statusLabel[estado.status] : 'Consultando...'}
        </span>
      </div>
      <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
        Integração extraoficial com risco de bloqueio. Envie somente a clientes que autorizaram mensagens.
        {demonstracao && ' Nesta demonstração, os envios ficam limitados ao número de teste.'}
      </p>
      {query.isError && <p role="alert" className="text-sm text-red-700">{queryError(query.error)}</p>}
      {estado && !estado.habilitado && <p className="text-sm text-slate-600">Conexão por QR Code não disponível nesta área.</p>}
      {estado?.habilitado && (
        <>
          <div className="rounded-xl border border-slate-200 p-4">
            <p className="text-sm font-medium">{estado.salvo ? 'Sessão salva de forma criptografada' : 'Nenhuma sessão salva'}</p>
            {estado.numeroConectado && <p className="mt-1 text-sm">{estado.status === 'CONECTADO' ? 'Número conectado' : 'Número da sessão salva'}: {estado.numeroConectado}</p>}
            <p className="mt-1 text-sm text-slate-600">A conexão temporária dura no máximo três minutos. O servidor pode hibernar normalmente.</p>
            {estado.status === 'QR_CODE' && estado.qr && (
              <div className="mt-4 flex flex-col items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={estado.qr} alt="QR Code de conexão do WhatsApp" width={280} height={280} className="max-w-full rounded-lg" />
                <p className="text-center text-sm text-slate-600">No WhatsApp: Aparelhos conectados → Conectar um aparelho. Não compartilhe este QR Code.</p>
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button disabled={ocupado || ativo} onClick={() => void acao('conectar')}>
                {estado.salvo ? 'Reconectar WhatsApp' : 'Conectar WhatsApp'}
              </Button>
              <Button variant="outline" disabled={ocupado || !ativo || estado.modo === 'ROTINA'} onClick={() => void acao('parar')}>Encerrar conexão</Button>
              <Button variant="outline" disabled={ocupado || ativo || !estado.salvo} onClick={() => {
                if (window.confirm('Apagar sessão salva? Remova o aparelho também no WhatsApp.')) void acao('sessao');
              }}>Apagar sessão</Button>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 p-4 text-sm">
            <h3 className="font-semibold">Rotina de cobranças</h3>
            <p className="mt-2">{estado.automaticoAtivo && estado.rotinaAtiva && !estado.pausado ?
              'Cobranças programadas ativas' : 'Cobranças programadas desativadas'}</p>
            {estado.pausado && <p role="alert" className="mt-2 text-amber-900">Envios pausados após uma falha ou resultado incerto. Confira o histórico antes de retomar.</p>}
            <p className="mt-1 text-slate-600">Janela de envio: 09h às 19h, horário de Brasília. Agendador externo previsto para 09h, 12h, 15h e 18h. Sem conexão contínua.</p>
            <fieldset className="mt-4 space-y-2" disabled={ocupado}>
              <legend className="font-medium">Lembretes</legend>
              {([['d1', 'Um dia antes do vencimento'], ['d0', 'No dia do vencimento'], ['d3', 'Três dias após o vencimento']] as const).map(([chave, nome]) => (
                <label key={chave} className="flex items-center gap-2">
                  <input type="checkbox" checked={configuracao.lembretes[chave]}
                    onChange={(e) => setOpcoes({ ...configuracao, lembretes: { ...configuracao.lembretes, [chave]: e.target.checked } })} />
                  {nome}
                </label>
              ))}
              <label className="block">Limite de mensagens por dia nesta área
                <input type="number" min={1} max={100} value={configuracao.limiteDiario}
                  onChange={(e) => setOpcoes({ ...configuracao, limiteDiario: Number(e.target.value) })}
                  className="mt-1 block w-24 rounded-lg border border-slate-300 px-3 py-2" />
              </label>
            </fieldset>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="outline" disabled={ocupado} onClick={() => void salvarConfiguracao()}>Salvar preferências</Button>
              {configuracao.automaticoAtivo ?
                <Button variant="outline" disabled={ocupado} onClick={() => void salvarConfiguracao(false)}>Desativar cobranças</Button> :
                <Button disabled={ocupado || !estado.salvo || !estado.rotinaAtiva} onClick={() => void salvarConfiguracao(true, Boolean(estado.pausado))}>Ativar cobranças</Button>}
            </div>
            {!estado.rotinaAtiva && <p className="mt-2 text-slate-600">A ativação depende da configuração do agendador e da liberação do servidor.</p>}
          </div>
          <div className="space-y-3 rounded-xl border border-slate-200 p-4">
            <h3 className="font-semibold">Mensagem de teste</h3>
            {demonstracao ? <p className="text-sm">Destinatário autorizado: {estado.destinatarioTeste ?? 'Não configurado'}</p> :
              <label className="block text-sm">Cliente autorizado para o teste
                <select value={clienteTeste} onChange={(e) => setClienteTeste(e.target.value)}
                  className="mt-1 block w-full max-w-sm rounded-lg border border-slate-300 px-3 py-2">
                  <option value="">Selecione um cliente</option>
                  {clientesAutorizados.map((cliente) => <option key={cliente.id} value={cliente.id}>{cliente.nome} · {cliente.telefone}</option>)}
                </select>
              </label>}
            {!demonstracao && clientesQuery.isError && <p role="alert" className="text-sm text-red-700">{queryError(clientesQuery.error)}</p>}
            {!demonstracao && clientesQuery.isSuccess && clientesAutorizados.length === 0 &&
              <p className="text-sm text-slate-600">Nenhum cliente desta área autorizou mensagens com telefone válido.</p>}
            {!demonstracao && !estado.enviosReaisLiberados &&
              <p className="text-sm text-slate-600">O envio de teste será liberado após a homologação.</p>}
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={confirmado} onChange={(e) => setConfirmado(e.target.checked)} disabled={ocupado || testado || estado.testado || estado.modo !== 'DEMO'} />
              Confirmo que o destinatário autorizou receber esta mensagem de teste.
            </label>
            <Button disabled={ocupado || testado || estado.testado || estado.modo !== 'DEMO' || !confirmado ||
              (demonstracao ? !estado.destinatarioTeste : !clienteTeste || !estado.enviosReaisLiberados) || estado.status !== 'CONECTADO'}
              onClick={() => void acao(demonstracao ? 'testar' : 'testar-cliente')}>
              Enviar mensagem de teste
            </Button>
            {estado.ultimoTeste && <p className="text-sm text-slate-600">Último teste: {estado.ultimoTeste === 'SUBMETIDO' ? 'Submetido (entrega não confirmada)' :
              estado.ultimoTeste === 'CANCELADO' ? 'Cancelado antes do envio' : 'Resultado incerto — verifique o celular antes de repetir.'}</p>}
          </div>
        </>
      )}
      {aviso && <p role="status" className="text-sm text-teal-900">{aviso}</p>}
      {falha && <p role="alert" className="text-sm text-red-700">{falha}</p>}
      <Button variant="outline" disabled={ocupado || query.isFetching} onClick={() => void query.refetch()}>Atualizar status</Button>
    </section>
  );
}
