import { FormEvent, useMemo, useState } from 'react';
import { MessageCircle, Plus, Search, Trash2, X } from 'lucide-react';
import { Appointment, Client } from '../types';
import {
  buildWhatsAppUrl,
  formatCurrency,
  formatDateBR,
  formatPhoneBR,
  getDebtBalance,
  PAYMENT_METHOD_LABELS,
  STATUS_LABELS,
} from '../utils/format';

interface ClientsViewProps {
  clients: Client[];
  appointments: Appointment[];
  onUpsertClient: (client: Omit<Client, 'id' | 'createdAt'> & { id?: string }) => Client;
  onDeleteClient: (clientId: string) => void;
  onScheduleForClient: (clientId: string) => void;
}

export function ClientsView({
  clients,
  appointments,
  onUpsertClient,
  onDeleteClient,
  onScheduleForClient,
}: ClientsViewProps) {
  const [search, setSearch] = useState('');
  const [selectedClientId, setSelectedClientId] = useState<string>(clients[0]?.id || '');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [instagram, setInstagram] = useState('');
  const [notes, setNotes] = useState('');

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.instagram || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [clients, search]);

  const appointmentsByClient = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const apt of appointments) {
      const list = map.get(apt.clientId) || [];
      list.push(apt);
      map.set(apt.clientId, list);
    }
    map.forEach((list) =>
      list.sort((a, b) => (b.date + b.startTime).localeCompare(a.date + a.startTime)),
    );
    return map;
  }, [appointments]);

  const selectedClient =
    clients.find((c) => c.id === selectedClientId) || filteredClients[0] || null;
  const selectedApts = selectedClient ? appointmentsByClient.get(selectedClient.id) || [] : [];
  const selectedTotalSpent = selectedApts
    .filter((a) => a.status !== 'cancelado')
    .reduce((sum, a) => sum + a.totalPrice, 0);

  const openNew = () => {
    setEditing(null);
    setName('');
    setPhone('');
    setInstagram('');
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (client: Client) => {
    setEditing(client);
    setName(client.name);
    setPhone(client.phone);
    setInstagram(client.instagram || '');
    setNotes(client.notes || '');
    setModalOpen(true);
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    const saved = onUpsertClient({
      id: editing?.id,
      name,
      phone,
      instagram,
      notes,
    });
    setSelectedClientId(saved.id);
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="h-3.5 w-3.5 text-[#78746C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente, telefone ou Instagram..."
            className="w-full rounded-md border border-[#25252C] bg-[#141418] pl-9 pr-3 py-2 text-xs text-[#F5F3EE] placeholder-[#6B675F] focus:border-[#D4AF37] focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold bg-[#D4AF37] text-[#0B0B0D] hover:bg-[#E5C35A] rounded-md transition-colors whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Novo cliente</span>
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-6 items-start">
        {/* Directory list */}
        <div className="rounded-lg border border-[#25252C] bg-[#141418] divide-y divide-[#25252C] overflow-hidden">
          {filteredClients.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#A6A29A]">
              Nenhum cliente encontrado.
            </div>
          ) : (
            filteredClients.map((client) => {
              const apts = appointmentsByClient.get(client.id) || [];
              const active = client.id === selectedClient?.id;
              return (
                <button
                  key={client.id}
                  type="button"
                  onClick={() => setSelectedClientId(client.id)}
                  className={`w-full p-4 text-left transition-colors flex items-center justify-between gap-3 ${
                    active ? 'bg-[#1D190F]' : 'hover:bg-[#19191E]'
                  }`}
                >
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-medium truncate ${
                        active ? 'text-[#D4AF37]' : 'text-[#F5F3EE]'
                      }`}
                    >
                      {client.name}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-[#78746C] tabular-nums">
                      {formatPhoneBR(client.phone)}
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono text-xs text-[#A6A29A] tabular-nums">
                    {apts.length} {apts.length === 1 ? 'sessão' : 'sessões'}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Selected client detail */}
        {selectedClient ? (
          <div className="rounded-lg border border-[#25252C] bg-[#141418] p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[#25252C]">
              <div className="space-y-1">
                <h2 className="font-display text-xl font-semibold text-[#F5F3EE]">
                  {selectedClient.name}
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#A6A29A]">
                  <span className="font-mono tabular-nums">
                    {formatPhoneBR(selectedClient.phone)}
                  </span>
                  {selectedClient.instagram && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{selectedClient.instagram}</span>
                    </>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={buildWhatsAppUrl(
                    selectedClient.phone,
                    `Olá, ${selectedClient.name.split(' ')[0]}! Tudo bem?`,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#22C55E]/35 bg-[#122419] text-[#4ADE80] hover:bg-[#193322] transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={() => onScheduleForClient(selectedClient.id)}
                  className="px-3 py-2 text-xs font-semibold rounded-md bg-[#D4AF37] text-[#0B0B0D] hover:bg-[#E5C35A] transition-colors whitespace-nowrap"
                >
                  Nova sessão
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(selectedClient)}
                  className="px-3 py-2 text-xs font-medium rounded-md border border-[#25252C] text-[#A6A29A] hover:text-[#F5F3EE] transition-colors"
                >
                  Editar
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <div>
                <div className="text-xs text-[#78746C]">Total em sessões</div>
                <div className="mt-1 font-mono text-lg font-medium text-[#D4AF37] tabular-nums">
                  {formatCurrency(selectedTotalSpent)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#78746C]">Sessões registradas</div>
                <div className="mt-1 font-mono text-lg font-medium text-[#F5F3EE] tabular-nums">
                  {selectedApts.length}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#78746C]">Cliente desde</div>
                <div className="mt-1 font-mono text-sm text-[#A6A29A] tabular-nums">
                  {formatDateBR(selectedClient.createdAt)}
                </div>
              </div>
            </div>

            {selectedClient.notes && (
              <div className="space-y-1 pt-2 border-t border-[#25252C]">
                <div className="text-xs font-medium text-[#D4AF37]">Ficha e observações</div>
                <p className="text-sm text-[#A6A29A] leading-relaxed">{selectedClient.notes}</p>
              </div>
            )}

            <div className="space-y-3 pt-2 border-t border-[#25252C]">
              <div className="text-xs font-medium text-[#A6A29A]">Histórico de sessões</div>
              {selectedApts.length === 0 ? (
                <p className="text-xs text-[#78746C]">Nenhuma sessão registrada ainda.</p>
              ) : (
                <div className="divide-y divide-[#25252C]">
                  {selectedApts.map((apt) => {
                    const debt = getDebtBalance(apt);
                    return (
                      <div
                        key={apt.id}
                        className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="text-sm font-medium text-[#F5F3EE]">
                            {apt.title || 'Sessão de tatuagem'}
                          </div>
                          <div className="text-[#78746C]">
                            {formatDateBR(apt.date)} · {apt.startTime}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] tabular-nums">
                            {apt.depositStatus === 'pago' && apt.depositPaidAt && (
                              <span className="text-[#D4AF37]">
                                Sinal: {formatDateBR(apt.depositPaidAt)}
                                {apt.depositMethod
                                  ? ` (${PAYMENT_METHOD_LABELS[apt.depositMethod]})`
                                  : ''}
                              </span>
                            )}
                            {apt.balancePaid && apt.balancePaidAt && (
                              <span className="text-[#4ADE80]">
                                {apt.depositStatus === 'isento' ? 'Valor total' : 'Restante'}:{' '}
                                {formatDateBR(apt.balancePaidAt)}
                                {apt.balanceMethod
                                  ? ` (${PAYMENT_METHOD_LABELS[apt.balanceMethod]})`
                                  : ''}
                              </span>
                            )}
                            {!apt.balancePaid && debt > 0 && (
                              <span className="text-[#E5B84B]">
                                Saldo devedor: {formatCurrency(debt)}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          <div className="text-[#F5F3EE]">{formatCurrency(apt.totalPrice)}</div>
                          <div className="text-[#A6A29A]">{STATUS_LABELS[apt.status]}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-[#25252C] bg-[#141418] p-12 text-center text-sm text-[#A6A29A]">
            Selecione um cliente para ver detalhes.
          </div>
        )}
      </div>

      {/* Add/Edit client modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-[2px]">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-lg border border-[#2D2A20] bg-[#141418] text-[#F5F3EE]"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#25252C]">
              <h2 className="font-display text-base font-semibold">
                {editing ? 'Editar cliente' : 'Novo cliente'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-[#A6A29A] hover:text-[#F5F3EE]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4">
              <div>
                <label className="block text-xs text-[#A6A29A] mb-1.5">Nome completo *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-md border border-[#25252C] bg-[#0B0B0D] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#A6A29A] mb-1.5">WhatsApp *</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(11) 99999-0000"
                    className="w-full rounded-md border border-[#25252C] bg-[#0B0B0D] px-3 py-2 text-sm font-mono text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A6A29A] mb-1.5">Instagram</label>
                  <input
                    type="text"
                    value={instagram}
                    onChange={(e) => setInstagram(e.target.value)}
                    placeholder="@usuario"
                    className="w-full rounded-md border border-[#25252C] bg-[#0B0B0D] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#A6A29A] mb-1.5">
                  Observações (alergias, pele, preferências)
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-md border border-[#25252C] bg-[#0B0B0D] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#25252C]">
                {editing ? (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteClient(editing.id);
                      setModalOpen(false);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs text-[#F87171] hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Excluir
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 text-xs text-[#A6A29A] border border-[#25252C] rounded-md"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold bg-[#D4AF37] text-[#0B0B0D] hover:bg-[#E5C35A] rounded-md"
                  >
                    Salvar
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
