'use client';
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { ErrorState, LoadingState } from '@/components/query-state';
import { financeKey, useFinanceQuery, type FinanceContext } from '@/features/finance/finance-api';
import { financeErrorMessage, money } from '@/features/finance/finance-utils';
import { paymentApi, type PaymentEventFilter } from './payments-api';

const labels: Record<string, string> = {
  PENDENTE: 'Na fila', PROCESSANDO: 'Em processamento', FALHOU: 'Falha de processamento',
  REVISAO: 'Requer conferência', CONCLUIDO: 'Processado',
};
const errors: Record<string, string> = {
  INFINITEPAY_CREDENCIAL_INVALIDA: 'Credencial antiga ou indisponível. Solicite recuperação ao suporte antes de tentar novamente.',
  PAGAMENTO_VERIFICACAO_INDISPONIVEL: 'Não foi possível consultar o provedor.',
  INFINITEPAY_DIVERGENCIA: 'O pagamento apresentou divergências. Requer conferência.',
  EVENTO_EXIGE_CONFERENCIA: 'Evento que exige análise administrativa.',
};
const types: Record<string, string> = { paid: 'Pagamento', refunded: 'Estorno', canceled: 'Cancelamento' };
const formatTime = (value: string) => new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
}).format(new Date(value));

export function PaymentEventMonitor({ context, onInvoice }: { context: FinanceContext; onInvoice: (id: string) => void }) {
  const client = useQueryClient();
  const [filter, setFilter] = useState<PaymentEventFilter>('PENDENCIAS');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const lock = useRef(false);
  const [feedback, setFeedback] = useState<{ error: boolean; message: string } | null>(null);
  const query = useFinanceQuery(context, ['infinitepay-events', filter, page],
    (signal) => paymentApi.events(context, filter, page, signal));
  async function retry(id: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(id);
    setFeedback(null);
    try {
      await paymentApi.retryEvent(context, id);
      setFeedback({ error: false, message: 'Evento colocado na fila. A baixa depende da confirmação do provedor.' });
    } catch (error) {
      setFeedback({ error: true, message: financeErrorMessage(error, 'Não foi possível solicitar nova tentativa.') });
    } finally {
      await client.invalidateQueries({ queryKey: financeKey(context) });
      setBusy(null);
      lock.current = false;
    }
  }
  return (
    <div className="surface space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Conciliação InfinitePay</h2>
          <p className="mt-1 text-sm text-slate-600">Acompanhe os eventos da área selecionada. Uma nova tentativa não confirma o pagamento por si só.</p>
        </div>
        <Button variant="outline" disabled={query.isFetching || !!busy} onClick={() => void client.invalidateQueries({ queryKey: financeKey(context) })}>Atualizar situação</Button>
      </div>
      <label className="block max-w-sm">
        <span className="field-label">Situação dos eventos</span>
        <select className="select-field" value={filter} disabled={!!busy} onChange={(e) => { setFilter(e.target.value as PaymentEventFilter); setPage(1); setFeedback(null); }}>
          <option value="PENDENCIAS">Pendências</option>
          <option value="FALHOU">Falhas</option>
          <option value="REVISAO">Em análise</option>
          <option value="CONCLUIDO">Processados</option>
          <option value="TODOS">Todos</option>
        </select>
      </label>
      {feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'text-sm text-red-800' : 'text-sm text-teal-800'}>{feedback.message}</p>}
      {query.isPending ? <LoadingState rows={2} /> : query.isError ? (
        <ErrorState message="Não foi possível carregar os eventos de pagamento." retry={() => query.refetch()} />
      ) : !query.data.items.length ? (
        <p className="rounded-xl border border-slate-200 p-4 text-sm text-slate-600">Nenhum evento encontrado nesta página.</p>
      ) : (
        <div className="space-y-3">
          {query.data.items.map((item) => (
            <article key={item.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 p-4">
              <div className="min-w-0 space-y-1 text-sm">
                <p className="font-semibold">{types[item.tipo_evento] || 'Evento'} · {item.competencia.slice(0, 7).split('-').reverse().join('/')} · {money(item.valor)}</p>
                <p className="font-medium">{labels[item.status] || 'Situação indisponível'}</p>
                <p className="text-slate-600">Recebido em {formatTime(item.recebido_em)} · {item.tentativas} tentativa(s)</p>
                {item.erro && <p className="text-amber-800">{errors[item.erro] || 'A operação exige conferência. Consulte o suporte.'}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => onInvoice(item.mensalidade_id)}>Ver mensalidade</Button>
                {item.pode_reprocessar && <Button disabled={!!busy} onClick={() => void retry(item.id)}>{busy === item.id ? 'Solicitando...' : 'Reprocessar evento'}</Button>}
              </div>
            </article>
          ))}
        </div>
      )}
      <nav aria-label="Paginação de eventos" className="flex items-center justify-between gap-2 text-sm">
        <Button variant="outline" disabled={page === 1 || !!busy} onClick={() => setPage((n) => n - 1)}>Anterior</Button>
        <span>Página {page}</span>
        <Button variant="outline" disabled={!query.data?.tem_mais || page >= 200 || !!busy} onClick={() => setPage((n) => n + 1)}>Próxima</Button>
      </nav>
    </div>
  );
}
