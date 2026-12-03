import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PaymentEventMonitor } from './payment-event-monitor';
import { paymentApi, type PaymentEvent } from './payments-api';

vi.mock('./payments-api', () => ({ paymentApi: { events: vi.fn(), retryEvent: vi.fn() } }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it('solicita nova tentativa somente por ação explícita, sem declarar pagamento confirmado', async () => {
  const context = { organizacaoId: 'org', areaId: 'area' };
  const item: PaymentEvent = {
    id: 'evento', mensalidade_id: 'mensalidade', cobranca_id: 'cobranca',
    competencia: '2026-12-01', valor: '1.00', cobranca_status: 'AGUARDANDO_PAGAMENTO',
    tipo_evento: 'paid', status: 'FALHOU', tentativas: 8, erro: 'PAGAMENTO_VERIFICACAO_INDISPONIVEL',
    recebido_em: '2026-12-01T12:00:00Z', processado_em: null, pode_reprocessar: true,
  };
  vi.mocked(paymentApi.events).mockResolvedValue({ items: [item, { ...item, id: 'revisao', status: 'REVISAO', pode_reprocessar: false }], pagina: 1, tem_mais: false });
  vi.mocked(paymentApi.retryEvent).mockResolvedValue({ id: 'evento', status: 'PENDENTE' });
  const open = vi.fn();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PaymentEventMonitor context={context} onInvoice={open} /></QueryClientProvider>);
  const button = await screen.findByRole('button', { name: 'Reprocessar evento' });
  expect(screen.getAllByRole('button', { name: 'Reprocessar evento' })).toHaveLength(1);
  expect(paymentApi.retryEvent).not.toHaveBeenCalled();
  fireEvent.click(button);
  await screen.findByText('Evento colocado na fila. A baixa depende da confirmação do provedor.');
  expect(paymentApi.retryEvent).toHaveBeenCalledWith(context, 'evento');
  fireEvent.click(screen.getAllByRole('button', { name: 'Ver mensalidade' })[0]);
  expect(open).toHaveBeenCalledWith('mensalidade');
});
