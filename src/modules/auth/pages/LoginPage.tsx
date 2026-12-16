import { BrandMark } from '@/shared/ui/BrandMark';
import { lazy, Suspense, useState, type FormEvent } from 'react';
import { MotionConfig } from 'motion/react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '@/core/api';
import { useAuth } from '../context/AuthContext';
import { switchDataSource, USE_MOCK } from '@/core/config';
import { AtSignIcon, EyeIcon, EyeOffIcon, LockIcon, LogInIcon } from '@/shared/icons/animated';
import { AnimatedIconButton } from '@/shared/icons/AnimatedIconButton';
import { useIconAnimation } from '@/shared/icons/useIconAnimation';
import { useMediaQuery } from '@/shared/hooks/useMediaQuery';
import { SmoothCaretInput } from '@/shared/ui/SmoothCaretInput';

/** The staging test account from the assessment brief (and the mock's login). */
/* decorative, so it loads after the form — the form is usable first */
const LoginPreview = lazy(() => import('../components/LoginPreview').then((m) => ({ default: m.LoginPreview })));

const DEMO_LOGIN = { email: 'test@test.com', password: '1234567890' };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage() {
  const { token, login, signOutReason } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState({ email: false, password: false });
  const [submitted, setSubmitted] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const emailIcon = useIconAnimation();
  const lockIcon = useIconAnimation();
  const submitIcon = useIconAnimation();

  const wide = useMediaQuery('(min-width: 901px)');
  const finePointer = useMediaQuery('(pointer: fine)');

  if (token) return <Navigate to={from} replace />;

  // Errors appear once there is something to correct: a badly formed email after
  // you have typed and left the field, an empty field only after you try to log in.
  const emailError = !email.trim()
    ? submitted
      ? 'Enter your email address.'
      : null
    : touched.email && !EMAIL_RE.test(email.trim())
      ? 'Enter a valid email address.'
      : null;
  const passwordError = submitted && !password ? 'Enter your password.' : null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setTouched({ email: true, password: true });
    setSubmitted(true);
    if (!EMAIL_RE.test(email.trim()) || !password) return;

    setSubmitting(true);
    setError(null);
    try {
      await login(email.trim(), password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? 'Invalid email or password.'
          : (err as Error).message || 'Login failed. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    // its animated icons honour the OS "reduce motion" setting
    <MotionConfig reducedMotion="user">
    <div className="login">
      <section className="login__brand" aria-hidden>
        <div className="login__brand-inner">
          <div className="brand brand--light">
            <span className="brand__mark">
              <BrandMark />
            </span>
            <span className="brand__name">
              Crowd<span>Management</span>
            </span>
          </div>
          <h2>Know how busy every venue is, right now.</h2>
          <p>Live occupancy, footfall, visit lengths and demographics for every site, in one calm view that updates as people come and go.</p>

          {/* the mini dashboard only on wide screens; phones get the banner alone
              and never download the preview's code */}
          {wide && (
            <Suspense fallback={null}>
              <LoginPreview />
            </Suspense>
          )}
        </div>
      </section>

      <section className="login__panel">
        <form className="login__card" onSubmit={onSubmit} noValidate>
          <div className="login__intro">
            <h1>Welcome to the Crowd Management System</h1>
            <p className="muted">Sign in to your workspace to continue.</p>
          </div>

          {(error || signOutReason) && (
            <div className="form-error" role="alert">
              {error ?? signOutReason}
            </div>
          )}

          <label className="field">
            <span className="field__label">Email</span>
            <span className="input-group input-group--lead">
            <span className="input-group__lead" aria-hidden>
              <AtSignIcon {...emailIcon.icon} size={18} />
            </span>
            <SmoothCaretInput
              className={`input ${emailError ? 'input--invalid' : ''}`}
              type="email"
              autoComplete="username"
              placeholder="you@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onFocus={emailIcon.start}
              onBlur={() => {
                emailIcon.stop();
                setTouched((t) => ({ ...t, email: true }));
              }}
              aria-invalid={Boolean(emailError)}
              aria-describedby={emailError ? 'email-error' : undefined}
              // on touch screens, focusing on load would throw the keyboard over the page
              autoFocus={finePointer}
            />
            </span>
            {emailError && <span id="email-error" className="field__error">{emailError}</span>}
          </label>

          {/* "Forgot password?" sits beside the label visually but comes after the
              input in the DOM, so Tab goes email → password → forgot. */}
          <div className="field field--split">
            <label className="field__label" htmlFor="login-password">
              Password
            </label>
            <span className="input-group input-group--lead">
              <span className="input-group__lead" aria-hidden>
                <LockIcon {...lockIcon.icon} size={18} />
              </span>
              <SmoothCaretInput
                className={`input ${passwordError ? 'input--invalid' : ''}`}
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onFocus={lockIcon.start}
                onBlur={() => {
                  lockIcon.stop();
                  setTouched((t) => ({ ...t, password: true }));
                }}
                aria-invalid={Boolean(passwordError)}
                aria-describedby={passwordError ? 'password-error' : undefined}
              />
              <AnimatedIconButton
                key={showPassword ? 'hide' : 'show'}
                icon={showPassword ? EyeOffIcon : EyeIcon}
                size={20}
                className="input-group__btn"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              />
            </span>
            <button
              type="button"
              className="link-btn field__aside"
              aria-expanded={forgotOpen}
              aria-controls="forgot-help"
              onClick={() => setForgotOpen((o) => !o)}
            >
              Forgot password?
            </button>
            {passwordError && <span id="password-error" className="field__error">{passwordError}</span>}
            {/* The API has no self-service reset (only login, and an admin-only
                user/create), so say plainly who can help rather than fake one. */}
            <div id="forgot-help" className="forgot" role="note" hidden={!forgotOpen}>
              <strong>Password resets go through your administrator.</strong> Accounts are created and managed by your
              workspace's admins, so ask one of them to reset yours.
              {USE_MOCK && <> In this demo, use the test account below.</>}
            </div>
          </div>

          <button type="submit" className="btn btn--primary btn--block" disabled={submitting} {...submitIcon.trigger}>
            {submitting ? <span className="spinner spinner--sm" aria-hidden /> : <LogInIcon {...submitIcon.icon} size={18} />}
            {submitting ? 'Signing in…' : 'Log in'}
          </button>

          {USE_MOCK && (
            <div className="login__demo">
              <span>Demo data is on.</span>
              <button
                type="button"
                className="chip"
                onClick={() => {
                  setEmail(DEMO_LOGIN.email);
                  setPassword(DEMO_LOGIN.password);
                  setTouched({ email: false, password: false });
                  setSubmitted(false);
                  setError(null);
                }}
              >
                Use the test account
              </button>
            </div>
          )}

          {/* where the data comes from, and a way to try the other source */}
          <p className="login__source">
            {USE_MOCK ? 'Using demo data' : 'Signing in to the live API'}
            <span aria-hidden> · </span>
            <button type="button" className="link-btn" onClick={() => switchDataSource(USE_MOCK ? 'api' : 'mock')}>
              {USE_MOCK ? 'Use the live API instead' : 'Explore with demo data'}
            </button>
          </p>
        </form>
      </section>
    </div>
    </MotionConfig>
  );
}
