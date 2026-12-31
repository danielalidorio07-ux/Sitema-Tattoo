import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import { Download, KeyRound, RotateCcw, Upload, X } from 'lucide-react';
import { StudioDataState, StudioSettings } from '../types';
import { supabase } from '../lib/supabaseClient';
import { downloadTextFile, formatDateISO } from '../utils/format';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: StudioSettings;
  fullData: StudioDataState;
  onSaveSettings: (patch: Partial<StudioSettings>) => void;
  onImportBackup: (json: string) => boolean;
  onResetSeed: () => void;
  authToken?: string | null;
  authUsername?: string;
  authEnvManaged?: boolean;
  authMode?: 'supabase' | 'server';
  onAuthUpdated?: (payload: { token: string; username: string }) => void;
}

export function SettingsModal({
  open,
  onClose,
  settings,
  fullData,
  onSaveSettings,
  onImportBackup,
  onResetSeed,
  authToken,
  authUsername = '',
  authEnvManaged = false,
  authMode = 'server',
  onAuthUpdated,
}: SettingsModalProps) {
  const [form, setForm] = useState<StudioSettings>(settings);
  const [feedback, setFeedback] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [loginUsername, setLoginUsername] = useState(authUsername);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [authFeedback, setAuthFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null,
  );
  const [savingAuth, setSavingAuth] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(settings);
      setFeedback('');
      setConfirmReset(false);
      setLoginUsername(authUsername);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setAuthFeedback(null);
    }
  }, [open, settings, authUsername]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSaveSettings(form);
    onClose();
  };

  const handleExport = () => {
    downloadTextFile(
      `moreno-tattoo-backup-${formatDateISO(new Date())}.json`,
      JSON.stringify(fullData, null, 2),
      'application/json',
    );
    setFeedback('Backup exportado com sucesso.');
  };

  const handleImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const ok = onImportBackup(String(reader.result || ''));
      setFeedback(
        ok
          ? 'Backup restaurado com sucesso.'
          : 'Arquivo inválido. Selecione um backup JSON do Moreno Tattoo.',
      );
    };
    reader.readAsText(file);
  };

  const handleUpdateCredentials = async () => {
    setAuthFeedback(null);
    if (!authToken) {
      setAuthFeedback({ type: 'error', text: 'Sessão inválida. Entre novamente.' });
      return;
    }
    if (authMode !== 'supabase' && !currentPassword) {
      setAuthFeedback({ type: 'error', text: 'Informe sua senha atual.' });
      return;
    }
    if (newPassword.length < 6) {
      setAuthFeedback({ type: 'error', text: 'A nova senha deve ter pelo menos 6 caracteres.' });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setAuthFeedback({ type: 'error', text: 'A confirmação da nova senha não confere.' });
      return;
    }

    setSavingAuth(true);
    try {
      if (authMode === 'supabase' && supabase) {
        const { data, error } = await supabase.auth.updateUser({ password: newPassword });
        if (error) {
          setAuthFeedback({ type: 'error', text: 'Não foi possível atualizar a senha.' });
          return;
        }
        setNewPassword('');
        setConfirmNewPassword('');
        setAuthFeedback({ type: 'ok', text: 'Senha atualizada com sucesso.' });
        if (data.user?.email && authToken) {
          onAuthUpdated?.({ token: authToken, username: data.user.email });
        }
        return;
      }

      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          username: loginUsername.trim(),
          currentPassword,
          newPassword,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        token?: string;
        username?: string;
        error?: string;
      };
      if (!response.ok || !data.token || !data.username) {
        setAuthFeedback({
          type: 'error',
          text: data.error || 'Não foi possível atualizar o acesso.',
        });
        return;
      }

      onAuthUpdated?.({ token: data.token, username: data.username });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setAuthFeedback({ type: 'ok', text: 'Login e senha atualizados.' });
    } catch {
      setAuthFeedback({ type: 'error', text: 'Erro de conexão com o servidor.' });
    } finally {
      setSavingAuth(false);
    }
  };

  const inputClass =
    'w-full rounded-md border border-[#25252C] bg-[#0B0B0D] px-3 py-2 text-sm text-[#F5F3EE] placeholder-[#6B675F] focus:border-[#D4AF37] focus:outline-none';
  const labelClass = 'block text-xs font-medium text-[#A6A29A] mb-1.5';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-lg border border-[#2D2A20] bg-[#141418] text-[#F5F3EE]"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#25252C]">
          <h2 className="font-display text-lg font-semibold">Configurações do estúdio</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1.5 text-[#A6A29A] hover:text-[#F5F3EE]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Nome do estúdio</label>
              <input
                type="text"
                value={form.studioName}
                onChange={(e) => setForm({ ...form, studioName: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Seu nome (tatuador)</label>
              <input
                type="text"
                value={form.artistName}
                onChange={(e) => setForm({ ...form, artistName: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>WhatsApp do estúdio</label>
              <input
                type="tel"
                value={form.studioPhone}
                onChange={(e) => setForm({ ...form, studioPhone: e.target.value })}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Sinal padrão (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                value={form.defaultDepositPercent}
                onChange={(e) =>
                  setForm({ ...form, defaultDepositPercent: Number(e.target.value) || 0 })
                }
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Endereço completo (usado nos lembretes)</label>
            <input
              type="text"
              value={form.studioAddress}
              onChange={(e) => setForm({ ...form, studioAddress: e.target.value })}
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Chave Pix (para cobrança de sinal)</label>
              <input
                type="text"
                value={form.pixKey}
                onChange={(e) => setForm({ ...form, pixKey: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>Favorecido Pix</label>
              <input
                type="text"
                value={form.pixName}
                onChange={(e) => setForm({ ...form, pixName: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>

          {/* Backup local */}
          <div className="pt-4 border-t border-[#25252C] space-y-3">
            <div className="text-xs font-medium text-[#D4AF37]">Backup local dos dados</div>
            <p className="text-xs text-[#78746C]">
              Seus dados ficam salvos neste navegador. Exporte um backup JSON regularmente para segurança.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border border-[#25252C] rounded-md text-[#F5F3EE] hover:border-[#D4AF37]/50 transition-colors"
              >
                <Download className="h-3.5 w-3.5 text-[#D4AF37]" />
                <span>Exportar JSON</span>
              </button>
              <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border border-[#25252C] rounded-md text-[#F5F3EE] hover:border-[#D4AF37]/50 cursor-pointer transition-colors">
                <Upload className="h-3.5 w-3.5 text-[#D4AF37]" />
                <span>Importar backup</span>
                <input
                  type="file"
                  accept="application/json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </label>
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#A6A29A] hover:text-[#F87171] transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Apagar todos os dados</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onResetSeed();
                    setConfirmReset(false);
                    setFeedback('Todos os dados foram apagados.');
                  }}
                  className="px-3 py-2 text-xs font-medium bg-[#2A1414] border border-[#F87171]/40 text-[#FCA5A5] rounded-md"
                >
                  Confirmar: apagar tudo
                </button>
              )}
            </div>
            {feedback && <p className="text-xs text-[#D4AF37]">{feedback}</p>}
          </div>

          {/* Acesso e senha */}
          {authToken && (
            <div className="pt-4 border-t border-[#25252C] space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#D4AF37]">
                <KeyRound className="h-3.5 w-3.5" />
                <span>Acesso e senha</span>
              </div>
              {authEnvManaged ? (
                <p className="text-xs text-[#78746C]">
                  Login atual: <span className="text-[#F5F3EE] font-medium">{authUsername}</span>.
                  As credenciais estão definidas nas variáveis de ambiente do servidor.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {authMode === 'supabase' ? (
                      <div className="sm:col-span-2">
                        <p className="text-xs text-[#78746C]">
                          Conta conectada:{' '}
                          <span className="text-[#F5F3EE] font-medium">{authUsername}</span>
                        </p>
                      </div>
                    ) : (
                      <>
                        <div>
                          <label className={labelClass}>Login</label>
                          <input
                            type="text"
                            autoComplete="username"
                            value={loginUsername}
                            onChange={(e) => setLoginUsername(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Senha atual</label>
                          <input
                            type="password"
                            autoComplete="current-password"
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            placeholder="Digite a senha atual"
                            className={inputClass}
                          />
                        </div>
                      </>
                    )}
                    <div>
                      <label className={labelClass}>Nova senha</label>
                      <input
                        type="password"
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Confirmar nova senha</label>
                      <input
                        type="password"
                        autoComplete="new-password"
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        placeholder="Repita a nova senha"
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={savingAuth}
                      onClick={handleUpdateCredentials}
                      className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border border-[#D4AF37]/40 rounded-md text-[#D4AF37] hover:bg-[#1D190F] disabled:opacity-60 transition-colors"
                    >
                      <span>
                        {savingAuth
                          ? 'Atualizando...'
                          : authMode === 'supabase'
                            ? 'Alterar senha'
                            : 'Atualizar login e senha'}
                      </span>
                    </button>
                    {authFeedback && (
                      <p
                        className={`text-xs ${
                          authFeedback.type === 'ok' ? 'text-[#D4AF37]' : 'text-[#FCA5A5]'
                        }`}
                      >
                        {authFeedback.text}
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[#25252C]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-[#A6A29A] hover:text-[#F5F3EE] border border-[#25252C] rounded-md"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm font-semibold bg-[#D4AF37] text-[#0B0B0D] hover:bg-[#E5C35A] rounded-md"
            >
              Salvar configurações
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
