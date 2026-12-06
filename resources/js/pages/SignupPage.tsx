import { useState, useEffect } from 'react';
import { Mail, CheckCircle2, MapPinned, ArrowRight, ArrowLeft, ShieldCheck, RefreshCw, Crown } from 'lucide-react';
import PhoneInput, { COUNTRY_CODES, useGeoCountry, getInternationalPhone, type CountryCode } from '@/components/PhoneInput';
import { useForm, Head, Link, usePage } from '@inertiajs/react';
import { toast } from 'sonner';
import { isValidEmail, isValidPhone, normalizeEmail } from '@/lib/validation';
import { getCsrfToken } from '@/context/AppContext';
import { useBusinessModels } from '@/hooks/useBusinessModels';

const CURRENCIES = ['KSh', 'USD', 'EUR', 'GBP', 'TZS', 'UGX', 'ETB', 'SSP', 'RWF', 'BIF'];

function maskEmailDisplay(email: string): string {
  const clean = normalizeEmail(email);
  const parts = clean.split('@');
  if (parts.length !== 2) return clean;
  const [local, domain] = parts;
  if (local.length <= 1) return `*@${domain}`;
  if (local.length === 2) return `${local[0]}*@${domain}`;
  return `${local[0]}${'*'.repeat(Math.min(4, local.length - 2))}${local[local.length - 1]}@${domain}`;
}

export default function SignupPage() {
  const { props } = usePage<any>();
  const availablePlans: any[] = Array.isArray(props?.plans)
    ? props.plans.filter((p: any) => !['trial', 'free'].includes(String(p.name || '').toLowerCase()))
    : [];
  const [selectedPlanId, setSelectedPlanId] = useState<string>('trial');
  const [step, setStep] = useState(1);
  const totalSteps = 3;
  const { businessModels } = useBusinessModels();

  const { data, setData, post, processing, errors, setError, clearErrors, transform } = useForm({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
    storeName: '',
    storePhone: '',
    storeLocation: '',
    currency: '$',
    businessType: 'standard_retail' as string,
    accepted_terms: false,
  });

  useEffect(() => {
    if (businessModels.length === 0) return;
    const isCurrentValid = businessModels.some((m) => m.slug === data.businessType);
    if (!isCurrentValid) {
      setData('businessType', businessModels[0].slug);
    }
  }, [businessModels, data.businessType, setData]);

  const [selectedCountry, setSelectedCountry] = useState<CountryCode>(COUNTRY_CODES[0]);
  const [phoneError, setPhoneError] = useState('');

  // Email OTP Verification state
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [resendingOtp, setResendingOtp] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [maskedEmail, setMaskedEmail] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [verificationToken, setVerificationToken] = useState('');

  const { detect, detecting } = useGeoCountry((country) => {
    setSelectedCountry(country);
    toast.success(`Country detected: ${country.country} (${country.dialCode})`);
  });

  useEffect(() => {
    detect();
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const validateStep1 = () => {
    clearErrors();
    let valid = true;
    const trimmedEmail = normalizeEmail(data.email);
    if (!data.fullName.trim()) {
      setError('fullName', 'Full name is required.');
      valid = false;
    }
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      setError('email', 'Please enter a valid email address (e.g. name@example.com).');
      valid = false;
    } else if (trimmedEmail !== data.email) {
      setData('email', trimmedEmail);
    }
    if (data.password.length < 6) {
      setError('password', 'Password must be at least 6 characters.');
      valid = false;
    }
    if (data.password !== data.confirmPassword) {
      setError('confirmPassword', 'Passwords do not match.');
      valid = false;
    }
    if (!data.accepted_terms) {
      setError('accepted_terms', 'You must accept the Terms and Conditions and Privacy Policy to continue.');
      valid = false;
    }
    return valid;
  };

  const validateStep3 = () => {
    clearErrors();
    if (!data.storeName.trim()) {
      setError('storeName', 'Store name is required.');
      return false;
    }
    if (data.storePhone) {
      const fullPhone = getInternationalPhone(selectedCountry, data.storePhone);
      if (data.storePhone.length !== selectedCountry.phoneLength || !isValidPhone(fullPhone)) {
        setPhoneError(`Phone number must contain ${selectedCountry.phoneLength} digits for ${selectedCountry.country}.`);
        return false;
      }
    }
    setPhoneError('');
    return true;
  };

  const handleStep1Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sendingOtp || !validateStep1()) return;

    const cleanEmail = normalizeEmail(data.email);

    // If this exact email was already OTP-verified in the current flow, continue directly to Store Details
    if (verificationToken && verifiedEmail === cleanEmail) {
      setStep(3);
      return;
    }

    setSendingOtp(true);
    try {
      const csrf = getCsrfToken();
      const res = await fetch('/signup/send-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(csrf ? { 'X-XSRF-TOKEN': csrf } : {}),
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          fullName: data.fullName.trim(),
          email: cleanEmail,
          password: data.password,
          resend: false,
        }),
      });

      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (resData?.errors && typeof resData.errors === 'object') {
          if (resData.errors.email?.[0]) setError('email', String(resData.errors.email[0]));
          if (resData.errors.fullName?.[0]) setError('fullName', String(resData.errors.fullName[0]));
          if (resData.errors.password?.[0]) setError('password', String(resData.errors.password[0]));
        } else {
          setError('email', String(resData?.message || 'Unable to send verification code.'));
        }
        return;
      }

      setMaskedEmail(resData.masked_email || maskEmailDisplay(cleanEmail));
      setOtpCode('');
      setOtpError('');
      setResendCooldown(Number(resData.cooldown_seconds ?? 60));
      setStep(2);
      toast.success('6-digit verification code sent to your email.');
    } catch (_) {
      setError('email', 'Network error while sending verification code. Please try again.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyingOtp) return;

    const cleanEmail = normalizeEmail(data.email);
    const cleanOtp = otpCode.replace(/\D/g, '').slice(0, 6);
    if (cleanOtp.length !== 6) {
      setOtpError('Please enter the 6-digit verification code sent to your email.');
      return;
    }

    setOtpError('');
    setVerifyingOtp(true);
    try {
      const csrf = getCsrfToken();
      const res = await fetch('/signup/verify-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(csrf ? { 'X-XSRF-TOKEN': csrf } : {}),
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          email: cleanEmail,
          otp: cleanOtp,
        }),
      });

      const resData = await res.json().catch(() => ({}));
      if (!res.ok || !resData?.verified) {
        const msg = resData?.errors?.otp?.[0] || resData?.message || 'Invalid or expired verification code.';
        setOtpError(String(msg));
        return;
      }

      setVerifiedEmail(cleanEmail);
      setVerificationToken(String(resData.verification_token || ''));
      setOtpError('');
      setStep(3);
      toast.success('Email verified! Now complete your store details.');
    } catch (_) {
      setOtpError('Network error while verifying code. Please try again.');
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendingOtp || resendCooldown > 0) return;

    const cleanEmail = normalizeEmail(data.email);
    setResendingOtp(true);
    setOtpError('');
    try {
      const csrf = getCsrfToken();
      const res = await fetch('/signup/send-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(csrf ? { 'X-XSRF-TOKEN': csrf } : {}),
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          fullName: data.fullName.trim(),
          email: cleanEmail,
          resend: true,
        }),
      });

      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 429 && resData?.retry_after) {
          setResendCooldown(Number(resData.retry_after));
        }
        setOtpError(String(resData?.message || 'Unable to resend verification code.'));
        return;
      }

      setOtpCode('');
      setResendCooldown(Number(resData.cooldown_seconds ?? 60));
      toast.success('A new 6-digit verification code has been sent to your email.');
    } catch (_) {
      setOtpError('Network error while resending code. Please try again.');
    } finally {
      setResendingOtp(false);
    }
  };

  const handleBack = () => {
    clearErrors();
    setPhoneError('');
    setOtpError('');
    setStep(1);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep3()) return;

    const cleanEmail = normalizeEmail(data.email);
    if (!data.accepted_terms) {
      setError('accepted_terms', 'You must accept the Terms and Conditions and Privacy Policy to create an account.');
      setStep(1);
      return;
    }
    if (!verificationToken || verifiedEmail !== cleanEmail) {
      setError('email', 'Please verify your email address with the 6-digit code first.');
      setStep(1);
      return;
    }

    const internationalPhone = data.storePhone ? getInternationalPhone(selectedCountry, data.storePhone) : '';

    transform((formData) => ({
      ...formData,
      email: cleanEmail,
      storePhone: internationalPhone,
      verification_token: verificationToken,
      selected_plan_id: selectedPlanId,
    }));

    post('/signup-with-store', {
      onSuccess: () => {
        toast.success('Account created! Your store is ready.');
      },
      onError: (serverErrors) => {
        if (serverErrors.email || serverErrors.password || serverErrors.fullName) {
          setVerificationToken('');
          setVerifiedEmail('');
          setStep(1);
        }
      },
    });
  };

  const stepLabel = step === 1 ? 'Your Details' : step === 2 ? 'Verify Email' : 'Store Details';

  return (
    <div className="min-h-screen w-full flex bg-background">
      <Head title="Create Account" />

      {/* Left Panel: Form */}
      <div className="w-full lg:w-1/2 flex flex-col justify-center items-center p-6 sm:p-12 lg:p-24 relative z-10 overflow-y-auto">
        <div className="w-full max-w-[420px]">

          <div className="flex flex-col items-start mb-8">
            <h1 className="text-3xl font-light text-foreground tracking-tight capitalize">Create <span className="font-semibold">Account</span></h1>
            <p className="text-sm text-muted-foreground mt-2">Start your 14-day free trial. No credit card required.</p>

            <div className="w-full mt-6">
              <div className="flex justify-between text-xs font-semibold text-muted-foreground  capitalize tracking-wider mb-2">
                <span>{stepLabel}</span>
                <span>Step {step} of {totalSteps}</span>
              </div>
              <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-500 ease-in-out"
                  style={{ width: `${(step / totalSteps) * 100}%` }}
                />
              </div>
            </div>
          </div>

          {step === 1 && (
            <form onSubmit={handleStep1Submit} className="animate-in fade-in slide-in-from-right-4 duration-300">
              <div className="space-y-5">
                {(errors.email || errors.fullName || errors.password || errors.confirmPassword || errors.accepted_terms) && (
                  <div className="bg-destructive/10 border border-destructive/20 text-destructive text-sm p-3 rounded-md space-y-1">
                    {errors.fullName && <p>{errors.fullName}</p>}
                    {errors.email && <p>{errors.email}</p>}
                    {errors.password && <p>{errors.password}</p>}
                    {errors.confirmPassword && <p>{errors.confirmPassword}</p>}
                    {errors.accepted_terms && <p>{errors.accepted_terms}</p>}
                  </div>
                )}

                <div className="space-y-2">
                  <label className="text-xs font-bold text-muted-foreground  capitalize tracking-wider">Full Name *</label>
                  <input
                    type="text"
                    value={data.fullName}
                    onChange={e => setData('fullName', e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full px-4 h-11 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all shadow-sm"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-muted-foreground  capitalize tracking-wider">Email Address *</label>
                  <input
                    type="email"
                    value={data.email}
                    onChange={e => {
                      const nextEmail = e.target.value;
                      setData('email', nextEmail);
                      if (verifiedEmail && normalizeEmail(nextEmail) !== verifiedEmail) {
                        setVerificationToken('');
                        setVerifiedEmail('');
                      }
                    }}
                    placeholder="Enter your email"
                    className="w-full px-4 h-11 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all shadow-sm"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-muted-foreground  capitalize tracking-wider">Password *</label>
                    <input
                      type="password"
                      value={data.password}
                      onChange={e => setData('password', e.target.value)}
                      placeholder="Min 6 chars"
                      className="w-full px-4 h-11 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all shadow-sm"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-muted-foreground  capitalize tracking-wider">Confirm *</label>
                    <input
                      type="password"
                      value={data.confirmPassword}
                      onChange={e => setData('confirmPassword', e.target.value)}
                      placeholder="Repeat password"
                      className="w-full px-4 h-11 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all shadow-sm"
                      required
                    />
                  </div>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-muted-foreground cursor-pointer select-none pt-1">
                  <input
                    type="checkbox"
                    checked={Boolean(data.accepted_terms)}
                    onChange={(e) => setData('accepted_terms', e.target.checked)}
                    className="mt-0.5 rounded border-input text-primary focus:ring-primary"
                  />
                  <span className="leading-relaxed">
                    I agree to the{' '}
                    <a
                      href="/terms-and-conditions"
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary font-semibold hover:underline"
                    >
                      Terms and Conditions
                    </a>{' '}
                    and{' '}
                    <a
                      href="/privacy-policy"
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary font-semibold hover:underline"
                    >
                      Privacy Policy
                    </a>
                    .
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={sendingOtp}
                  className="w-full h-11 flex items-center justify-center gap-2 rounded-md bg-primary text-primary-foreground text-sm font-bold shadow-sm hover:opacity-90 transition-opacity disabled:opacity-50 mt-4 capitalize"
                >
                  {sendingOtp ? 'Sending Code...' : (
                    <>Continue <ArrowRight size={16} /></>
                  )}
                </button>
              </div>

              <div className="pt-6 border-t border-border mt-8 text-center">
                <p className="text-sm text-muted-foreground">
                  Already have an account?{' '}
                  <Link href="/login" className="text-foreground hover:text-primary font-semibold transition-colors">
                    Sign in
                  </Link>
                </p>
              </div>
            </form>
          )}

          {step === 2 && (
            <form onSubmit={handleVerifyOtp} className="animate-in fade-in slide-in-from-right-4 duration-300">
              <div className="space-y-5">
                <div className="bg-primary/5 border border-primary/20 rounded-lg p-4 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-full bg-primary/15 flex items-center justify-center text-primary shrink-0 mt-0.5">
                    <Mail size={18} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-foreground">Email Verification Code</h2>
                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                      We sent a 6-digit verification code to{' '}
                      <span className="font-semibold text-foreground break-all">{maskedEmail || normalizeEmail(data.email)}</span>
                      {maskedEmail && normalizeEmail(data.email) && maskedEmail !== normalizeEmail(data.email) && (
                        <span className="block text-[11px] text-muted-foreground/80 break-all">({normalizeEmail(data.email)})</span>
                      )}
                      . It expires in 10 minutes.
                    </p>
                  </div>
                </div>

                {otpError && (
                  <div className="bg-destructive/10 border border-destructive/20 text-destructive text-sm p-3 rounded-md">
                    {otpError}
                  </div>
                )}

                <div className="space-y-2">
                  <label className="text-xs font-bold text-muted-foreground capitalize tracking-wider flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-primary" />
                    <span>6-Digit Verification Code *</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    data-testid="otp-input"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setOtpCode(digits);
                      if (otpError) setOtpError('');
                    }}
                    placeholder="000000"
                    className="w-full px-4 h-12 rounded-md border border-input bg-background text-center text-xl font-bold tracking-[0.5em] font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all shadow-sm"
                    autoFocus
                    required
                  />
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Didn't receive the code?</span>
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={resendingOtp || resendCooldown > 0}
                    className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
                  >
                    <RefreshCw size={12} className={resendingOtp ? 'animate-spin' : ''} />
                    {resendingOtp
                      ? 'Sending...'
                      : resendCooldown > 0
                        ? `Resend Code (${resendCooldown}s)`
                        : 'Resend Code'}
                  </button>
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleBack}
                    className="flex-1 h-11 flex items-center justify-center gap-2 rounded-md bg-muted text-foreground text-sm font-semibold hover:bg-accent transition-colors capitalize"
                  >
                    <ArrowLeft size={16} /> Back
                  </button>
                  <button
                    type="submit"
                    disabled={verifyingOtp || otpCode.length !== 6}
                    className="flex-[2] h-11 flex items-center justify-center gap-2 rounded-md bg-primary text-primary-foreground text-sm font-bold shadow-sm hover:opacity-90 transition-opacity disabled:opacity-50"
                  >
                    {verifyingOtp ? 'Verifying...' : 'Verify & Continue'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {step === 3 && (
            <form onSubmit={handleSubmit} className="animate-in fade-in slide-in-from-right-4 duration-300">
              <div className="space-y-5">
                {(errors.storeName || errors.email) && (
                  <div className="bg-destructive/10 border border-destructive/20 text-destructive text-sm p-3 rounded-md space-y-1">
                    {errors.storeName && <p>{errors.storeName}</p>}
                    {errors.email && <p>{errors.email}</p>}
                  </div>
                )}

                <div className="space-y-2">
                  <label className="text-xs font-bold text-muted-foreground  capitalize tracking-wider">Store Name *</label>
                  <input
                    type="text"
                    value={data.storeName}
                    onChange={e => setData('storeName', e.target.value)}
                    placeholder="What is your business called?"
                    className="w-full px-4 h-11 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all shadow-sm"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <label className="flex items-center justify-between text-xs font-bold text-muted-foreground  capitalize tracking-wider">
                    <span>Business Phone</span>
                    {detecting && (
                      <span className="flex items-center gap-1 text-primary lowercase normal-case text-[10px]">
                        <MapPinned size={10} className="animate-pulse" /> detecting country...
                      </span>
                    )}
                  </label>
                  <PhoneInput
                    value={data.storePhone}
                    onChange={(digits) => { setData('storePhone', digits); setPhoneError(''); }}
                    selectedCountry={selectedCountry}
                    onCountryChange={setSelectedCountry}
                    error={phoneError}
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-muted-foreground  capitalize tracking-wider">Store Location</label>
                  <input
                    type="text"
                    value={data.storeLocation}
                    onChange={e => setData('storeLocation', e.target.value)}
                    placeholder="City, Area, or full address"
                    className="w-full px-4 h-11 rounded-md border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all shadow-sm"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-muted-foreground capitalize tracking-wider">Business Type / Module *</label>
                  <select
                    value={data.businessType}
                    onChange={e => setData('businessType', e.target.value)}
                    className="w-full px-4 h-11 rounded-md border border-input bg-background text-sm text-foreground font-medium focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary transition-all shadow-sm"
                    required
                  >
                    {businessModels.map((model) => (
                      <option key={model.slug} value={model.slug}>
                        {model.name}{model.description ? ` (${model.description})` : ''}
                      </option>
                    ))}
                  </select>
                  {(() => {
                    const selectedModel = businessModels.find((m) => m.slug === data.businessType);
                    return selectedModel?.description ? (
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        {selectedModel.description}
                      </p>
                    ) : null;
                  })()}
                  {errors.businessType && (
                    <p className="text-xs text-destructive font-medium">{errors.businessType}</p>
                  )}
                </div>

                {/* Plan Packages + 14-Day Free Trial Selector */}
                <div className="space-y-2.5 pt-2">
                  <label className="text-xs font-bold text-muted-foreground capitalize tracking-wider flex items-center gap-1.5">
                    <Crown size={13} className="text-primary" />
                    <span>Choose Plan or Start 14-Day Free Trial</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setSelectedPlanId('trial')}
                    className={`w-full text-left rounded-md p-3.5 border transition-all flex items-start gap-3 ${
                      selectedPlanId === 'trial'
                        ? 'bg-primary/10 border-primary shadow-sm'
                        : 'bg-card border-border hover:border-primary/40'
                    }`}
                  >
                    <CheckCircle2 size={18} className={`mt-0.5 shrink-0 ${selectedPlanId === 'trial' ? 'text-primary' : 'text-muted-foreground'}`} />
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-bold text-foreground">Continue with 14-Day Free Trial</p>
                        <span className="text-[11px] font-bold text-primary bg-primary/15 px-2 py-0.5 rounded-full">Free • 14 Days</span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                        Generates an active 14-day trial license for your store immediately. No credit card required.
                      </p>
                    </div>
                  </button>

                  {availablePlans.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {availablePlans.map((plan: any) => {
                        const isSelected = selectedPlanId === plan.id;
                        return (
                          <button
                            key={plan.id}
                            type="button"
                            onClick={() => setSelectedPlanId(plan.id)}
                            className={`text-left rounded-md p-3 border transition-all ${
                              isSelected
                                ? 'bg-primary/10 border-primary shadow-sm'
                                : 'bg-card border-border hover:border-primary/40'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-foreground capitalize truncate">{plan.name}</span>
                              <span className="text-xs font-black text-primary">${Number(plan.monthly_price || 0).toFixed(0)}/mo</span>
                            </div>
                            <p className="text-[11px] text-muted-foreground mt-1">
                              Up to {plan.max_users || 5} users • {plan.max_devices || 2} devices
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex gap-3 pt-4">
                  <button
                    type="button"
                    onClick={handleBack}
                    className="flex-1 h-11 flex items-center justify-center gap-2 rounded-md bg-muted text-foreground text-sm font-semibold hover:bg-accent transition-colors capitalize"
                  >
                    <ArrowLeft size={16} /> Back
                  </button>
                  <button
                    type="submit"
                    disabled={processing}
                    className="flex-[2] h-11 flex items-center justify-center rounded-md bg-primary text-primary-foreground text-sm font-bold shadow-sm hover:opacity-90 transition-opacity disabled:opacity-50 capitalize"
                  >
                    {processing ? 'Creating...' : 'Create Store'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Right Panel: Decorative (Hidden on mobile) */}
      <div className="hidden lg:flex w-1/2 bg-muted relative overflow-hidden items-center justify-center border-l border-border">
        {/* Subtle architectural/geometric pattern or gradient */}
        <div className="absolute inset-0 bg-gradient-to-br from-primary/10 to-background/50"></div>
        <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: 'radial-gradient(circle at 2px 2px, black 1px, transparent 0)', backgroundSize: '32px 32px' }}></div>

        <div className="relative z-10 max-w-lg p-12">
          <div className="grid grid-cols-2 gap-8">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold">1</div>
              <h3 className="font-semibold text-foreground capitalize">Sign Up</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">Create your account in seconds without any payment details.</p>
            </div>
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold">2</div>
              <h3 className="font-semibold text-foreground capitalize">Setup Store</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">Add your business details to configure your receipt branding.</p>
            </div>
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold">3</div>
              <h3 className="font-semibold text-foreground capitalize">Add Products</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">Easily import your inventory or create products individually.</p>
            </div>
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold">4</div>
              <h3 className="font-semibold text-foreground capitalize">Start Selling</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">Use the POS interface to ring up sales and track your cash flow.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
