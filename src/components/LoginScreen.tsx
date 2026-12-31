import { FormEvent, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';

interface LoginScreenProps {
  studioName: string;
  authMode: 'supabase' | 'server';
  configured: boolean;
  onAuthenticated: (payload: { token: string; username: string; envManaged: boolean }) => void;
}

export function LoginScreen({
  studioName,
  authMode,
  configured,
  onAuthenticated,
}: LoginScreenProps) {
  const isSupabaseMode = authMode === 'supabase';
  const [supabaseTab, setSupabaseTab] = useState<'login' | 'signup'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isSetupMode = isSupabaseMode ? supabaseTab === 'signup' : !configured;

  const translateSupabaseError = (msg: string): string => {
    const lower = msg.toLowerCase();
    if (lower.includes('invalid login credentials')) return 'E-mail ou senha incorretos.';
    if (lower.includes('email not confirmed')) {
      return 'Confirme seu e-mail pelo link enviado antes de entrar.';
    }
    if (lower.includes('user already registered')) {
      return 'Este e-mail já está cadastrado. Use a aba Entrar.';
    }
    if (lower.includes('password should be at least')) {
      return 'A senha deve ter pelo menos 6 caracteres.';
    }
    return 'Não foi possível autenticar. Confira seus dados e tente novamente.';
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    const trimmedUser = username.trim();
    if (isSupabaseMode) {
      if (!trimmedUser.includes('@')) {
        setError('Digite um e-mail válido.');
        return;
      }
    } else if (trimmedUser.length < 2) {
      setError('Digite seu login (mínimo de 2 caracteres).');
      return;
    }

    if (password.length < (isSetupMode ? 6 : 1)) {
      setError(isSetupMode ? 'A senha deve ter pelo menos 6 caracteres.' : 'Digite sua senha.');
      return;
    }

    if (isSetupMode && password !== confirmPassword) {
      setError('As senhas não conferem.');
      return;
    }

    setSubmitting(true);
    try {
      if (isSupabaseMode && supabase) {
        if (supabaseTab === 'signup') {
          const { data, error: signUpError } = await supabase.auth.signUp({
            email: trimmedUser,
            password,
          });
          if (signUpError) {
            setError(translateSupabaseError(signUpError.message));
            return;
          }
          if (!data.session) {
            setNotice(
              'Conta criada! Verifique seu e-mail para confirmar o acesso e depois clique em Entrar.',
            );
            setSupabaseTab('login');
            setPassword('');
            setConfirmPassword('');
            return;
          }
          onAuthenticated({
            token: data.session.access_token,
            username: data.user?.email || trimmedUser,
            envManaged: false,
          });
          return;
        }

        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedUser,
          password,
        });
        if (signInError || !data.session) {
          setError(translateSupabaseError(signInError?.message || ''));
          return;
        }
        onAuthenticated({
          token: data.session.access_token,
          username: data.user?.email || trimmedUser,
          envManaged: false,
        });
        return;
      }

      const endpoint = isSetupMode ? '/api/auth/setup' : '/api/auth/login';
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: trimmedUser, password }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        token?: string;
        username?: string;
        envManaged?: boolean;
        error?: string;
      };

      if (!response.ok || !data.token || !data.username) {
        setError(data.error || 'Não foi possível validar o acesso.');
        return;
      }

      onAuthenticated({
        token: data.token,
        username: data.username,
        envManaged: Boolean(data.envManaged),
      });
    } catch {
      setError('Sem conexão com o servidor. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const monogram = studioName.trim().charAt(0).toUpperCase() || 'M';
  const inputClass =
    'w-full rounded-md border border-[#25252C] bg-[#0B0B0D] pl-10 pr-10 py-2.5 text-sm text-[#F5F3EE] placeholder-[#6B675F] focus:border-[#D4AF37] focus:outline-none transition-colors';

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#0B0B0D] px-4 py-10 text-[#F5F3EE]">
      <div className="w-full max-w-sm">
        {/* Studio emblem */}
        <div className="flex flex-col items-center text-center mb-8">
          <div
            aria-hidden="true"
            className="flex h-12 w-12 items-center justify-center border border-[#D4AF37]/60 bg-[#1D190F] text-[#D4AF37] font-display text-xl font-semibold mb-4"
          >
            {monogram}
          </div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F5F3EE]">
            {studioName}
          </h1>
          <p className="mt-1.5 text-xs text-[#78746C]">
            {isSupabaseMode
              ? isSetupMode
                ? 'Crie sua conta para salvar tudo na nuvem'
                : 'Entre com seu e-mail e senha'
              : isSetupMode
                ? 'Primeiro acesso — crie seu login e senha'
                : 'Digite seu login e senha para entrar'}
          </p>
        </div>

        {/* Auth card */}
        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-[#2D2A20] bg-[#141418] p-6 space-y-4"
        >
          {isSupabaseMode && (
            <div className="flex border-b border-[#25252C] -mt-1 mb-1">
              <button
                type="button"
                onClick={() => {
                  setSupabaseTab('login');
                  setError('');
                  setNotice('');
                }}
                className={`flex-1 pb-2.5 text-xs font-medium border-b-2 transition-colors ${
                  supabaseTab === 'login'
                    ? 'border-[#D4AF37] text-[#D4AF37]'
                    : 'border-transparent text-[#78746C] hover:text-[#F5F3EE]'
                }`}
              >
                Entrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setSupabaseTab('signup');
                  setError('');
                  setNotice('');
                }}
                className={`flex-1 pb-2.5 text-xs font-medium border-b-2 transition-colors ${
                  supabaseTab === 'signup'
                    ? 'border-[#D4AF37] text-[#D4AF37]'
                    : 'border-transparent text-[#78746C] hover:text-[#F5F3EE]'
                }`}
              >
                Criar conta
              </button>
            </div>
          )}

          <div>
            <label htmlFor="auth-username" className="block text-xs font-medium text-[#A6A29A] mb-1.5">
              {isSupabaseMode ? 'E-mail' : 'Login'}
            </label>
            <div className="relative">
              {isSupabaseMode ? (
                <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#6B675F]" />
              ) : (
                <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#6B675F]" />
              )}
              <input
                id="auth-username"
                name="username"
                type={isSupabaseMode ? 'email' : 'text'}
                autoComplete={isSupabaseMode ? 'email' : 'username'}
                autoFocus
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={isSupabaseMode ? 'seu@email.com' : 'Seu usuário ou e-mail'}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-[#A6A29A] mb-1.5">
              Senha
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#6B675F]" />
              <input
                id="auth-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSetupMode ? 'Mínimo de 6 caracteres' : 'Sua senha'}
                className={inputClass}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ocultar senha' : 'Ver senha'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#78746C] hover:text-[#F5F3EE] transition-colors"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {isSetupMode && (
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="block text-xs font-medium text-[#A6A29A] mb-1.5"
              >
                Confirmar senha
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#6B675F]" />
                <input
                  id="auth-confirm-password"
                  name="confirmPassword"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita a senha"
                  className={inputClass}
                />
              </div>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="rounded-md border border-[#D4AF37]/40 bg-[#1D190F] px-3 py-2 text-xs text-[#E5C35A]"
            >
              {notice}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-md border border-[#F87171]/35 bg-[#2A1414] px-3 py-2 text-xs text-[#FCA5A5]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#0B0B0D] hover:bg-[#E5C35A] disabled:opacity-60 transition-colors"
          >
            {submitting
              ? isSetupMode
                ? 'Criando acesso...'
                : 'Entrando...'
              : isSupabaseMode
                ? isSetupMode
                  ? 'Criar conta'
                  : 'Entrar'
                : isSetupMode
                  ? 'Criar login e entrar'
                  : 'Entrar'}
          </button>
        </form>

        <p className="mt-5 text-center text-[11px] text-[#6B675F]">
          {isSupabaseMode
            ? 'Dados sincronizados e protegidos pela sua conta no Supabase.'
            : isSetupMode
              ? 'Depois de criado, você poderá alterar sua senha em Configurações.'
              : 'Acesso protegido por senha no servidor.'}
        </p>
      </div>
    </div>
  );
}
