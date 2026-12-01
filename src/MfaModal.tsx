import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { MfaPreset } from "./scenarios";
import "./mfa-legal.css";
import "./mfa-phone.css";

// Textos oficiais (documento de cenários de erro e exceção, 29/10/2026).
const MSG = {
  nameEmpty: "Informe o seu nome.",
  nameIncomplete: "Insira o nome completo",
  email: "Informe um e-mail válido, como voce@empresa.com.br.",
  codeInvalid: "Código inválido ou expirado. Confira os 6 dígitos ou peça um novo código.",
  tooManyAttempts: "Muitas tentativas com código errado para este e-mail. Aguarde 15 minutos e peça um novo código.",
  phone: "Informe o celular com DDD, como (11) 91234-5678.",
  phoneEmpty: "Informe o celular para receber as novidades e conteúdos.",
};

// Proposta (01/12/2026, Figma "MFA com celular"): aceite explícito de novidades e conteúdos
// por SMS ou WhatsApp. O campo Celular só aparece com o aceite marcado e passa a ser obrigatório.
// O código de confirmação continua indo para o e-mail; o celular não entra no fluxo do código.
// No protótipo, aparece só nos cenários 40 a 43 (painel "Cenários de erro").
const phoneDigits = (v: string) => v.replace(/\D/g, "").slice(0, 11);
const formatPhone = (v: string) => {
  const d = phoneDigits(v);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};
// Celular com DDD: 11 dígitos, com 9 depois do DDD.
const phoneOk = (v: string) => /^[1-9][1-9]9\d{8}$/.test(phoneDigits(v));

// Regras de validação definidas no design (anotações "Inputs de dados pessoais").
const nameOk = (v: string) => /^\S+(\s+\S+)+$/.test(v.trim());
// Aceita qualquer domínio com extensão válida (.com, .com.br, .org.br, .gov.br, .net...).
const emailOk = (v: string) => /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[a-z]{2,}$/i.test(v.trim());

const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;
const LOCK_SECONDS = 15 * 60;
// Protótipo: o back-end é simulado. 123456 valida; 000000 simula código expirado.
const DEMO_CODE = "123456";
const EXPIRED_CODE = "000000";
const PORTAL_URL = "https://www.anbima.com.br/pt_br/institucional/protecao-de-dados.htm";

// Aviso legal do acesso (Figma "ANBY / Gate / Legal Notice", passos 1 e 2, 19/11/2026).
// Texto oficial: não reescrever. O último parágrafo termina com o link "portal" (ver LegalNotice).
const LEGAL_NOTICE = [
  "A ANBY consiste em sistema de inteligência artificial desenvolvido pela ANBIMA para auxiliar nas dúvidas relacionadas aos dados do mercado financeiro do ANBIMA Data.",
  "Apesar de todo o esforço para assegurar a exatidão e a atualização das respostas, as informações fornecidas têm fins exclusivamente informativos, podendo conter imprecisões, omissões e/ou interpretações equivocadas.",
  "As respostas fornecidas pela ANBY não constituem, nem devem ser interpretadas como aconselhamento, consultoria, parecer, indicação de investimento ou orientação de natureza profissional, jurídica e/ou financeira, tampouco como recomendação, conselho, indicação, sugestão, aviso ou garantia de resultado.",
  "ANBIMA não responde por decisões, perdas ou danos decorrentes do uso das respostas e qualquer decisão de investimento ou de negócio é de responsabilidade exclusiva do usuário.",
  "As respostas são geradas automaticamente por IA e não há garantia de disponibilidade ou continuidade e não substitui a consulta as fontes oficiais.",
];

function LegalNotice() {
  return (
    <aside className="mfa-legal-notice" aria-label="Aviso sobre a ANBY e o uso de dados pessoais">
      <svg className="mfa-legal-icon" width="16" height="16" viewBox="0 0 12.8 12.8" fill="none" aria-hidden="true">
        <path d="M5.76 3.2h1.28v1.28H5.76V3.2Zm0 2.56h1.28V9.6H5.76V5.76ZM6.4 0a6.4 6.4 0 1 0 0 12.8A6.4 6.4 0 0 0 6.4 0Zm0 11.52a5.12 5.12 0 1 1 0-10.24 5.12 5.12 0 0 1 0 10.24Z" fill="#0095D9" />
      </svg>
      <div className="mfa-legal-copy">
        {LEGAL_NOTICE.map((text) => <p key={text}>{text}</p>)}
        <p>
          Os dados pessoais usados serão coletados e tratados em conformidade com a LGPD (Lei 13.709/18). Caso o titular dos dados pessoais deseje exercer algum de seus direitos, pode acessar nosso{" "}
          <a href={PORTAL_URL} target="_blank" rel="noreferrer">portal</a><span className="mfa-legal-accent">.</span>
        </p>
      </div>
    </aside>
  );
}

function MailIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="1.5" y="3" width="13" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.3" />
      <path d="m2 4 6 4.6L14 4" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  );
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

type Props = {
  open: boolean;
  expired: boolean;
  onClose: () => void;
  onVerified: (data: { name: string; email: string; phone?: string; consentAt?: string }) => void;
  /** Cenário de erro do protótipo: preenche o modal no estado do cenário. */
  preset?: MfaPreset | null;
};

export default function MfaModal({ open, expired, onClose, onVerified, preset }: Props) {
  // O estado vive no componente, que fica montado: fechar e reabrir devolve o usuário ao mesmo ponto.
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [touched, setTouched] = useState({ name: false, email: false, phone: false });
  const [withPhone, setWithPhone] = useState(false);
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const code = digits.join("");
  const [loading, setLoading] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [error, setError] = useState("");
  const [resendLeft, setResendLeft] = useState(0);
  const sentEmail = useRef("");
  // Erros vindos do "servidor" (cenários): aparecem sob os campos ou sob o botão Continuar.
  const [forced, setForced] = useState<{ name?: string; email?: string; phone?: string; form?: string }>({});
  const [forceLock, setForceLock] = useState(false);

  // O campo de celular só existe nos cenários que o pedem; sair do cenário volta ao passo 1 atual.
  useEffect(() => { setWithPhone(!!preset?.phoneField); }, [preset]);

  useEffect(() => {
    if (!preset) return;
    setStep(preset.step);
    setName(preset.name ?? "");
    setEmail(preset.email ?? "");
    sentEmail.current = preset.email ?? "";
    setTouched({ name: !!preset.nameError, email: !!preset.emailError, phone: !!preset.phoneError });
    setPhone(formatPhone(preset.phone ?? ""));
    setConsent(!!preset.consent);
    setDigits(Array.from({ length: 6 }, (_, i) => (preset.code ?? "")[i] ?? ""));
    setForced({ name: preset.nameError, email: preset.emailError, phone: preset.phoneError, form: preset.formError });
    setError(preset.codeError ?? "");
    setForceLock(!!preset.locked);
    setAttempts(preset.locked ? MAX_ATTEMPTS : 0);
    setResendLeft(preset.locked ? LOCK_SECONDS : preset.step === 2 ? RESEND_SECONDS : 0);
    setLoading(false);
  }, [preset]);

  useEffect(() => {
    if (resendLeft <= 0) return;
    const id = window.setTimeout(() => setResendLeft((value) => value - 1), 1000);
    return () => window.clearTimeout(id);
  }, [resendLeft]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const locked = attempts >= MAX_ATTEMPTS || forceLock;
  const nameMessage = forced.name || (touched.name && !nameOk(name) ? (name.trim() ? MSG.nameIncomplete : MSG.nameEmpty) : "");
  const emailMessage = forced.email || (touched.email && !emailOk(email) ? MSG.email : "");
  const nameError = !!nameMessage;
  const emailError = !!emailMessage;
  const askPhone = withPhone && consent;
  const phoneMessage = askPhone ? forced.phone || (touched.phone && !phoneOk(phone) ? (phoneDigits(phone) ? MSG.phone : MSG.phoneEmpty) : "") : "";
  const phoneError = !!phoneMessage;
  const canContinue = nameOk(name) && emailOk(email) && (!askPhone || phoneOk(phone)) && !loading;
  const toggleConsent = (checked: boolean) => {
    setConsent(checked);
    // Desmarcar o aceite esconde o campo e descarta o número digitado.
    if (!checked) { setPhone(""); setTouched((t) => ({ ...t, phone: false })); setForced((f) => ({ ...f, phone: undefined })); }
  };
  const canConfirm = code.length === 6 && !locked && !loading;

  const goNext = async () => {
    setLoading(true);
    await wait(900);
    // Se o e-mail mudou, um novo código é enviado e o tempo de reenvio recomeça.
    if (email.trim() !== sentEmail.current) {
      sentEmail.current = email.trim();
      setDigits(Array(6).fill("")); setAttempts(0); setError(""); setResendLeft(RESEND_SECONDS);
    }
    setLoading(false);
    setStep(2);
  };

  const confirm = async () => {
    setLoading(true);
    await wait(900);
    setLoading(false);
    if (code === DEMO_CODE) {
      // Celular e aceite só são gravados depois que o código é validado, com data e hora do aceite.
      onVerified({ name: name.trim(), email: email.trim(), ...(askPhone ? { phone: phoneDigits(phone), consentAt: new Date().toISOString() } : {}) });
      return;
    }
    // Código errado, vencido ou de e-mail sem acesso: a mensagem é a mesma de propósito.
    if (code === EXPIRED_CODE) { setError(MSG.codeInvalid); return; }
    const used = attempts + 1;
    setAttempts(used);
    if (used >= MAX_ATTEMPTS) { setError(MSG.tooManyAttempts); setResendLeft(LOCK_SECONDS); return; }
    setError(MSG.codeInvalid);
  };

  const changeDigit = (index: number, value: string) => {
    const typed = value.replace(/\D/g, "").slice(0, 6 - index);
    const next = [...digits];
    if (!typed) next[index] = "";
    else typed.split("").forEach((char, offset) => { next[index + offset] = char; });
    setDigits(next);
    if (!locked) setError("");
    if (typed) inputs.current[Math.min(index + typed.length, 5)]?.focus();
  };
  const keyDigit = (index: number, event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && !digits[index] && index > 0) inputs.current[index - 1]?.focus();
    if (event.key === "ArrowLeft" && index > 0) inputs.current[index - 1]?.focus();
    if (event.key === "ArrowRight" && index < 5) inputs.current[index + 1]?.focus();
  };

  const resend = () => { setDigits(Array(6).fill("")); setAttempts(0); setForceLock(false); setError(""); setResendLeft(RESEND_SECONDS); };

  return (
    <div className="mfa-backdrop">
      <section className="mfa" role="dialog" aria-modal="true" aria-labelledby="mfa-title">
        <button className="mfa-close" onClick={onClose} aria-label="Fechar">×</button>
        {expired && <p className="mfa-banner">Seu acesso expirou. Para conversar com a ANBY, valide seu e-mail novamente.</p>}
        <h2 id="mfa-title">Acesso rápido e seguro</h2>
        <div className="mfa-progress" role="progressbar" aria-label="Etapas do acesso" aria-valuemin={0} aria-valuemax={2} aria-valuenow={step}><i style={{ width: step === 1 ? "50%" : "100%" }} /></div>
        <p className="mfa-step">Passo {step}/2</p>

        {step === 1 ? (
          <form onSubmit={(event) => { event.preventDefault(); if (canContinue) void goNext(); }} noValidate>
            <h3>Dados pessoais</h3>
            {withPhone
              ? <p>Para garantir sua segurança, pedimos seu nome e e-mail. Você vai receber nesse <b>e-mail</b> um código de confirmação.</p>
              : <p>Para garantir sua segurança, pedimos seu nome e e-mail. Em seguida, você receberá um código para validar o acesso.</p>}
            <label className="mfa-field">
              <span>Nome completo</span>
              <input value={name} onChange={(event) => { setName(event.target.value); setForced((f) => ({ ...f, name: undefined, form: undefined })); }} onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                placeholder="Maria Silva" autoComplete="name" aria-invalid={nameError} className={nameError ? "invalid" : ""} autoFocus />
              {nameError && <small role="alert">{nameMessage}</small>}
            </label>
            <label className="mfa-field">
              <span>E-mail</span>
              <input type="email" value={email} onChange={(event) => { setEmail(event.target.value); setForced((f) => ({ ...f, email: undefined, form: undefined })); }} onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                placeholder="voce@empresa.com.br" autoComplete="email" aria-invalid={emailError} className={emailError ? "invalid" : ""}
                aria-describedby={withPhone && !emailError ? "mfa-email-hint" : undefined} />
              {emailError
                ? <small role="alert">{emailMessage}</small>
                : withPhone && <small className="mfa-hint" id="mfa-email-hint"><MailIcon /> O código de confirmação vai para este e-mail.</small>}
            </label>
            {withPhone && (
              <div className="mfa-optional">
                <label className="mfa-consent">
                  <input type="checkbox" checked={consent} onChange={(event) => toggleConsent(event.target.checked)} />
                  <span className="mfa-checkbox" aria-hidden="true" />
                  <span className="mfa-consent-text">Aceito receber novidades e conteúdos da ANBIMA por SMS ou WhatsApp</span>
                </label>
                {consent && (
                  <label className="mfa-field mfa-phone">
                    <span>Celular</span>
                    <input type="tel" inputMode="tel" value={phone} autoComplete="tel-national" required
                      onChange={(event) => { setPhone(formatPhone(event.target.value)); setForced((f) => ({ ...f, phone: undefined, form: undefined })); }}
                      onBlur={() => setTouched((t) => ({ ...t, phone: true }))}
                      placeholder="(11) 91234-5678" aria-invalid={phoneError} className={phoneError ? "invalid" : ""}
                      aria-describedby={phoneError ? "mfa-phone-error" : undefined} />
                    {phoneError && <small role="alert" id="mfa-phone-error">{phoneMessage}</small>}
                  </label>
                )}
              </div>
            )}
            <button className="mfa-primary" type="submit" disabled={!canContinue}>{loading ? <i className="mfa-spinner" aria-label="Validando" /> : "Continuar"}</button>
            {forced.form && <small className="mfa-form-error" role="alert">{forced.form}</small>}
          </form>
        ) : (
          <form onSubmit={(event) => { event.preventDefault(); if (canConfirm) void confirm(); }} noValidate>
            <h3>Validação de acesso</h3>
            <p>Enviamos um código de confirmação para o seu e-mail:<br /><b>{email.trim()}</b></p>
            <fieldset className="mfa-otp">
              <legend>Código de confirmação</legend>
              <div className="mfa-otp-row">
                {digits.map((digit, index) => (
                  <input key={index} ref={(el) => { inputs.current[index] = el; }} value={digit} inputMode="numeric" maxLength={6}
                    autoComplete={index === 0 ? "one-time-code" : "off"} aria-label={`Dígito ${index + 1} de 6`} autoFocus={index === 0}
                    disabled={locked} className={error ? "invalid" : ""}
                    onChange={(event) => changeDigit(index, event.target.value)} onKeyDown={(event) => keyDigit(index, event)}
                    onFocus={(event) => event.currentTarget.select()} />
                ))}
              </div>
              {error && <small role="alert">{error}</small>}
            </fieldset>
            {resendLeft > 0
              ? <p className="mfa-resend">Reenviar código em {clock(resendLeft)}min</p>
              : <button type="button" className="mfa-link" onClick={resend}>Reenviar código</button>}
            <p className="mfa-demo">Protótipo: use o código 123456 (000000 simula código expirado).</p>
            <div className="mfa-actions">
              <button type="button" className="mfa-secondary" onClick={() => setStep(1)}>Voltar</button>
              <button className="mfa-primary" type="submit" disabled={!canConfirm}>{loading ? <i className="mfa-spinner" aria-label="Validando" /> : "Confirmar"}</button>
            </div>
          </form>
        )}

        {/* Aviso legal: o mesmo nos passos 1 e 2, abaixo dos campos (Figma 19/11/2026). */}
        <LegalNotice />
      </section>
    </div>
  );
}
