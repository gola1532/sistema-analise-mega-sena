import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { AlertCircle, CheckCircle2, Lock, Mail, User } from 'lucide-react';

export const AuthScreen: React.FC = () => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro ao autenticar com Google.';
      if (message.includes('popup-closed-by-user')) {
        setErrorMsg('Janela de autenticação fechada antes da conclusão.');
      } else {
        setErrorMsg(`Falha na autenticação Google: ${message}`);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim() || password.length < 6) {
      setErrorMsg('Informe um e-mail válido e senha com pelo menos 6 caracteres.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim() });
        }
        await sendEmailVerification(cred.user);
        setInfoMsg(
          'Conta criada. Enviamos um link de confirmação para o seu e-mail para liberar a gravação em nuvem.'
        );
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : String(err);
      if (code.includes('auth/operation-not-allowed')) {
        setErrorMsg(
          'Login por E-mail/Senha ainda não foi ativado no Console do Firebase (Authentication → Sign-in method → E-mail/senha). Utilize o botão Entrar com Google acima ou ative o provedor no console.'
        );
      } else if (code.includes('auth/invalid-credential') || code.includes('auth/wrong-password')) {
        setErrorMsg('E-mail ou senha incorretos.');
      } else if (code.includes('auth/email-already-in-use')) {
        setErrorMsg('Este e-mail já está cadastrado. Alterne para Entrar.');
      } else {
        setErrorMsg(`Não foi possível autenticar: ${code}`);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080d0b] text-slate-100 grid lg:grid-cols-12 items-stretch">
      {/* Left Brand & Showcase Column */}
      <div className="lg:col-span-7 relative overflow-hidden border-b lg:border-b-0 lg:border-r border-[#1c2b24] flex flex-col justify-between p-8 lg:p-14 min-h-[340px]">
        {!imgFailed ? (
          <img
            src="/src/assets/images/login_vault_backdrop_1796769847650.jpg"
            alt="Estrutura estatística Mega-Sena Inteligência 360"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-45"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0b1f17] via-[#080d0b] to-[#1a1609]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#080d0b] via-[#080d0b]/70 to-[#080d0b]/45" />

        <div className="relative z-10 flex items-center justify-between">
          <div className="font-display text-lg font-bold tracking-tight text-white">
            MEGA SENA <span className="text-[#d4af37]">INTELIGÊNCIA 360</span>
          </div>
          <span className="text-xs text-slate-400 font-mono">50.063.860 combinações</span>
        </div>

        <div className="relative z-10 max-w-xl space-y-5 my-10">
          <h1
            className="font-display font-bold text-white leading-tight tracking-tight"
            style={{ fontSize: 'clamp(2rem, 3.6vw, 3.25rem)', textWrap: 'balance' }}
          >
            Inteligência estatística e auditoria matemática para a Mega-Sena
          </h1>
          <p className="text-slate-300 text-base leading-relaxed">
            Valide o histórico oficial da Caixa Econômica Federal, identifique combinações inéditas com indexação exata,
            analise frequências reais e gere jogos estruturados sem duplicidades.
          </p>
          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/10 text-xs">
            <div>
              <div className="font-mono text-lg font-semibold text-emerald-400 tabular-nums">100%</div>
              <div className="text-slate-400 mt-0.5">Auditoria de integridade</div>
            </div>
            <div>
              <div className="font-mono text-lg font-semibold text-[#f3d675] tabular-nums">50.063.860</div>
              <div className="text-slate-400 mt-0.5">Espaço combinatório</div>
            </div>
            <div>
              <div className="font-mono text-lg font-semibold text-slate-100 tabular-nums">6 a 20</div>
              <div className="text-slate-400 mt-0.5">Dezenas por volante</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-400 flex flex-wrap items-center gap-3">
          <span>Dados isolados por usuário</span>
          <span aria-hidden="true">·</span>
          <span>Operações matemáticas verificáveis</span>
          <span aria-hidden="true">·</span>
          <span>Exportação TXT, CSV e Excel</span>
        </div>
      </div>

      {/* Right Authentication Column */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-[#0a110e]">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl font-semibold text-white">
              {mode === 'login' ? 'Acessar painel analítico' : 'Criar conta de analista'}
            </h2>
            <p className="text-sm text-slate-400">
              Entre para carregar sua base validada, favoritos e histórico de auditorias.
            </p>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={handleGoogleLogin}
            className="w-full flex items-center justify-center gap-3 py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            <span>Entrar com Google</span>
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-[#1e2c25]" />
            <span className="shrink mx-3 text-xs text-slate-500">ou com e-mail e senha</span>
            <div className="flex-grow border-t border-[#1e2c25]" />
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0d1713] border border-[#1c2b24]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'login' ? 'bg-[#17261f] text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'register' ? 'bg-[#17261f] text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Cadastrar
            </button>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-950/40 border border-red-800/60 text-xs text-red-200">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-emerald-950/40 border border-emerald-700/60 text-xs text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          <form onSubmit={handleEmailAuth} className="space-y-4">
            {mode === 'register' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Nome completo</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Carlos Eduardo"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#0d1612] border border-[#1f3028] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">E-mail</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@empresa.com.br"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#0d1612] border border-[#1f3028] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Senha</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo de 6 caracteres"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#0d1612] border border-[#1f3028] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-lg bg-[#d4af37] hover:bg-[#e0be4b] text-[#080d0b] font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Processando...' : mode === 'login' ? 'Entrar no Sistema' : 'Criar Conta'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
