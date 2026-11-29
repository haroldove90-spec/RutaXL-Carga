import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Truck,
  User,
  Users,
} from 'lucide-react';
import { UserProfile, UserRole } from '../types';
import {
  requestPasswordReset,
  resendConfirmationEmail,
  signInUser,
  signUpUser,
  updateUserPassword,
} from '../lib/supabase';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  onAuthenticated: (user: UserProfile) => void;
  onContinueAsGuest: () => void;
  isPasswordRecoveryMode?: boolean;
  onPasswordRecoveryComplete?: () => void;
}

const LOGO_URL = 'https://daloocomercializadora.com.mx/rutapesadalogo.png';

const LICENSE_OPTIONS = [
  'Federal Tipo B (Carga General)',
  'Federal Tipo E (Doble Remolque / HAZMAT)',
  'Federal Tipo C (Rabón / Torton)',
  'Despachador / Administrador',
];

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthenticated,
  onContinueAsGuest,
  isPasswordRecoveryMode = false,
  onPasswordRecoveryComplete,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'reset' | 'update_password'>(
    isPasswordRecoveryMode ? 'update_password' : 'login'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('operador');
  const [companyName, setCompanyName] = useState('');
  const [economicNumber, setEconomicNumber] = useState('');
  const [licenseType, setLicenseType] = useState(LICENSE_OPTIONS[0]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResendingConfirm, setIsResendingConfirm] = useState(false);
  const [canResendConfirm, setCanResendConfirm] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isPasswordRecoveryMode) {
      setMode('update_password');
    }
  }, [isPasswordRecoveryMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);
    setIsSubmitting(true);

    try {
      if (mode === 'reset') {
        const res = await requestPasswordReset(email);
        if (res.error) {
          setErrorMessage(res.error);
        } else {
          setInfoMessage(
            'Te enviamos un enlace a tu correo electrónico para restablecer tu contraseña. Revisa también tu carpeta de spam.'
          );
          setMode('login');
        }
      } else if (mode === 'update_password') {
        if (password !== confirmPassword) {
          setErrorMessage('Las contraseñas no coinciden.');
          return;
        }
        const res = await updateUserPassword(password);
        if (res.error) {
          setErrorMessage(res.error);
        } else {
          setPassword('');
          setConfirmPassword('');
          setInfoMessage('Contraseña actualizada correctamente. Ya puedes iniciar sesión.');
          setMode('login');
          onPasswordRecoveryComplete?.();
        }
      } else if (mode === 'login') {
        const res = await signInUser(email, password);
        if (res.error) {
          setErrorMessage(res.error);
          if (res.error.toLowerCase().includes('confirmado')) {
            setCanResendConfirm(true);
          }
        } else if (res.user) {
          setCanResendConfirm(false);
          onAuthenticated(res.user);
        }
      } else {
        const res = await signUpUser({
          email,
          password,
          fullName,
          role,
          companyName: companyName.trim() || 'Independiente',
          economicNumber: economicNumber.trim(),
          licenseType,
        });
        if (res.error) {
          setErrorMessage(res.error);
          if (res.error.toLowerCase().includes('ya está registrado')) {
            setCanResendConfirm(true);
          }
        } else if (res.needsEmailConfirmation) {
          setCanResendConfirm(true);
          setInfoMessage(
            'Cuenta creada. Revisa tu correo electrónico para confirmar tu cuenta y luego inicia sesión.'
          );
          setMode('login');
        } else if (res.user) {
          setCanResendConfirm(false);
          onAuthenticated(res.user);
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendConfirmation = async () => {
    setErrorMessage(null);
    setInfoMessage(null);
    setIsResendingConfirm(true);
    try {
      const res = await resendConfirmationEmail(email);
      if (res.error) {
        setErrorMessage(res.error);
      } else {
        setInfoMessage('Correo de confirmación reenviado. Revisa tu bandeja de entrada o spam.');
      }
    } finally {
      setIsResendingConfirm(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#0E1820] text-slate-100 flex flex-col">
      <header className="sticky top-0 z-20 bg-[#14222D]/95 backdrop-blur-md border-b border-[#243949] px-4 lg:px-8 h-16 flex items-center justify-between gap-4">
        <img
          src={LOGO_URL}
          alt="Ruta Pesada"
          className="h-9 sm:h-10 w-auto object-contain shrink-0"
        />
        <PWAInstallButton />
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md space-y-5">
          <div className="text-center space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {mode === 'login'
                ? 'Acceso a Cabina'
                : mode === 'register'
                  ? 'Registro de Operador / Flotilla'
                  : mode === 'reset'
                    ? 'Recuperar Contraseña'
                    : 'Nueva Contraseña'}
            </h1>
            <p className="text-sm text-slate-300/80">
              {mode === 'reset'
                ? 'Ingresa el correo con el que te registraste y te enviaremos un enlace de recuperación.'
                : mode === 'update_password'
                  ? 'Define tu nueva contraseña de acceso para Ruta Pesada.'
                  : 'Guarda tus unidades, bitácora de rutas realizadas, gastos y reportes en tiempo real.'}
            </p>
          </div>

          <div className="bg-[#14222D] border border-[#243949] rounded-2xl p-5 shadow-2xl space-y-5">
            {/* Pestañas Iniciar Sesión / Crear Cuenta */}
            {(mode === 'login' || mode === 'register') && (
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0E1820] border border-[#243949]">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMessage(null);
                    setInfoMessage(null);
                  }}
                  className={`min-h-[42px] rounded-lg text-sm font-bold transition-colors cursor-pointer ${
                    mode === 'login'
                      ? 'bg-[#7ED21B] text-[#0E1820]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Iniciar Sesión
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setErrorMessage(null);
                    setInfoMessage(null);
                  }}
                  className={`min-h-[42px] rounded-lg text-sm font-bold transition-colors cursor-pointer ${
                    mode === 'register'
                      ? 'bg-[#7ED21B] text-[#0E1820]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Crear Cuenta
                </button>
              </div>
            )}

            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMessage(null);
                  setInfoMessage(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FDBE20] hover:text-[#FFE07D] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Volver a Iniciar Sesión</span>
              </button>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl bg-[#E97F35]/15 border border-[#E97F35]/60 px-3.5 py-2.5 text-xs sm:text-sm text-[#FDBE20]"
              >
                {errorMessage}
              </div>
            )}

            {infoMessage && (
              <div
                role="status"
                className="rounded-xl bg-[#7ED21B]/15 border border-[#7ED21B]/50 px-3.5 py-2.5 text-xs sm:text-sm text-[#D9F99D] flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-[#7ED21B] shrink-0 mt-0.5" />
                <span>{infoMessage}</span>
              </div>
            )}

            {canResendConfirm && email.includes('@') && (
              <button
                type="button"
                disabled={isResendingConfirm}
                onClick={handleResendConfirmation}
                className="w-full min-h-[40px] rounded-xl bg-[#0E1820] hover:bg-[#1A2C3A] border border-[#FDBE20]/50 text-[#FDBE20] text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
              >
                {isResendingConfirm
                  ? 'Reenviando correo...'
                  : 'Reenviar correo de confirmación'}
              </button>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  {/* Selector de Rol */}
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-slate-300">
                      Rol en la operación
                    </span>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setRole('operador')}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer min-h-[74px] flex flex-col justify-between ${
                          role === 'operador'
                            ? 'bg-[#7ED21B]/15 border-[#7ED21B] text-white'
                            : 'bg-[#0E1820] border-[#243949] text-slate-300 hover:border-[#324E63]'
                        }`}
                      >
                        <Truck className="w-5 h-5 text-[#7ED21B]" />
                        <div>
                          <p className="text-sm font-semibold leading-tight">Operador</p>
                          <p className="text-[11px] text-slate-400">Chofer / Hombre-camión</p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setRole('admin_flotilla')}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer min-h-[74px] flex flex-col justify-between ${
                          role === 'admin_flotilla'
                            ? 'bg-[#FDBE20]/15 border-[#FDBE20] text-white'
                            : 'bg-[#0E1820] border-[#243949] text-slate-300 hover:border-[#324E63]'
                        }`}
                      >
                        <Users className="w-5 h-5 text-[#FDBE20]" />
                        <div>
                          <p className="text-sm font-semibold leading-tight">Admin Flotilla</p>
                          <p className="text-[11px] text-slate-400">Dueño / Despachador</p>
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Nombre completo */}
                  <div className="space-y-1">
                    <label htmlFor="auth-fullname" className="block text-xs font-medium text-slate-300">
                      Nombre completo
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-fullname"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Ej. Carlos Hernández"
                        className="w-full h-12 pl-10 pr-3.5 rounded-xl bg-[#0E1820] border border-[#243949] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#7ED21B]"
                      />
                    </div>
                  </div>

                  {/* Empresa + Económico */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="auth-company" className="block text-xs font-medium text-slate-300">
                        Empresa / Flotilla
                      </label>
                      <div className="relative">
                        <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="auth-company"
                          type="text"
                          value={companyName}
                          onChange={(e) => setCompanyName(e.target.value)}
                          placeholder="Independiente"
                          className="w-full h-12 pl-10 pr-3.5 rounded-xl bg-[#0E1820] border border-[#243949] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#7ED21B]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="auth-eco" className="block text-xs font-medium text-slate-300">
                        No. Económico / Placas
                      </label>
                      <input
                        id="auth-eco"
                        type="text"
                        value={economicNumber}
                        onChange={(e) => setEconomicNumber(e.target.value)}
                        placeholder="Ej. Eco-204"
                        className="w-full h-12 px-3.5 rounded-xl bg-[#0E1820] border border-[#243949] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#7ED21B]"
                      />
                    </div>
                  </div>

                  {/* Licencia Federal */}
                  <div className="space-y-1">
                    <label htmlFor="auth-license" className="block text-xs font-medium text-slate-300">
                      Licencia Federal / Perfil
                    </label>
                    <select
                      id="auth-license"
                      value={licenseType}
                      onChange={(e) => setLicenseType(e.target.value)}
                      className="w-full h-12 px-3.5 rounded-xl bg-[#0E1820] border border-[#243949] text-sm text-white focus:outline-none focus:border-[#7ED21B]"
                    >
                      {LICENSE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt} className="bg-[#0E1820] text-white">
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              {/* Correo */}
              {mode !== 'update_password' && (
                <div className="space-y-1">
                  <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300">
                    Correo electrónico
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="operador@empresa.com"
                      className="w-full h-12 pl-10 pr-3.5 rounded-xl bg-[#0E1820] border border-[#243949] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#7ED21B]"
                    />
                  </div>
                </div>
              )}

              {/* Contraseña */}
              {mode !== 'reset' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300">
                      {mode === 'update_password' ? 'Nueva contraseña' : 'Contraseña'}
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('reset');
                          setErrorMessage(null);
                          setInfoMessage(null);
                        }}
                        className="text-xs font-medium text-[#FDBE20] hover:text-[#FFE07D] cursor-pointer"
                      >
                        ¿Olvidaste tu contraseña?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full h-12 pl-10 pr-12 rounded-xl bg-[#0E1820] border border-[#243949] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#7ED21B]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-[#FDBE20] transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'update_password' && (
                <div className="space-y-1">
                  <label htmlFor="auth-confirm-password" className="block text-xs font-medium text-slate-300">
                    Confirmar nueva contraseña
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repite tu nueva contraseña"
                      className="w-full h-12 pl-10 pr-12 rounded-xl bg-[#0E1820] border border-[#243949] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#7ED21B]"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[52px] rounded-xl bg-[#7ED21B] hover:bg-[#6EC012] disabled:opacity-60 text-[#0E1820] font-bold text-base flex items-center justify-center gap-2 transition-all shadow-lg shadow-black/40 cursor-pointer"
              >
                {isSubmitting ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : mode === 'reset' || mode === 'update_password' ? (
                  <KeyRound className="w-5 h-5" />
                ) : (
                  <ShieldCheck className="w-5 h-5" />
                )}
                <span>
                  {mode === 'login'
                    ? 'Entrar a Ruta Pesada'
                    : mode === 'register'
                      ? 'Crear Cuenta y Entrar'
                      : mode === 'reset'
                        ? 'Enviar Enlace de Recuperación'
                        : 'Guardar Nueva Contraseña'}
                </span>
              </button>
            </form>

            <div className="pt-2 border-t border-[#243949] text-center">
              <button
                type="button"
                onClick={onContinueAsGuest}
                className="text-xs sm:text-sm font-medium text-slate-300 hover:text-[#FDBE20] transition-colors min-h-[40px] px-3 cursor-pointer"
              >
                Continuar sin cuenta (Modo Invitado)
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
