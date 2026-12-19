import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Boxes,
  Eye,
  EyeOff,
  LoaderCircle,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || submitting) return;
    setError(null);
    setVisible(false);
    setSubmitting(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    setSubmitting(false);
    if (signInError)
      setError(
        "No se pudo iniciar sesión. Revisa tus credenciales o consulta al administrador.",
      );
  }

  return (
    <main className="login-shell">
      <section className="login-panel" aria-labelledby="login-title">
        <div className="brand-mark">
          <Boxes size={22} strokeWidth={2.1} />
        </div>
        <div className="brand-copy">
          <span>REYSIN</span>
          <small>OPERACIONES</small>
        </div>
        <div className="login-intro">
          <span className="eyebrow">ACCESO INTERNO</span>
          <h1 id="login-title">Bienvenido de vuelta</h1>
          <p>Ingresa con la cuenta que te proporcionó el administrador.</p>
        </div>
        {!supabase ? (
          <div className="notice notice-warning" role="status">
            <strong>Falta conectar Supabase</strong>
            <span>
              Completa las variables VITE_SUPABASE_URL y
              VITE_SUPABASE_PUBLISHABLE_KEY para habilitar el acceso.
            </span>
          </div>
        ) : (
          <form className="login-form" onSubmit={submit}>
            <label htmlFor="email">Correo electrónico</label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              required
              readOnly={submitting}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <label htmlFor="password">Contraseña</label>
            <div className="password-field">
              <input
                id="password"
                type={visible ? "text" : "password"}
                autoComplete="current-password"
                required
                readOnly={submitting}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                type="button"
                aria-label={
                  visible ? "Ocultar contraseña" : "Mostrar contraseña"
                }
                aria-controls="password"
                disabled={submitting}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setVisible(!visible)}
              >
                {visible ? (
                  <EyeOff aria-hidden size={19} />
                ) : (
                  <Eye aria-hidden size={19} />
                )}
              </button>
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <Button
              className="primary-button"
              type="submit"
              disabled={submitting}
              aria-busy={submitting}
            >
              {submitting ? (
                <>
                  <LoaderCircle aria-hidden className="spin" size={18} />{" "}
                  Iniciando sesión…
                </>
              ) : (
                <>
                  Iniciar sesión <ArrowRight size={17} />
                </>
              )}
            </Button>
          </form>
        )}
        <div className="login-footnote">
          <ShieldCheck size={16} /> Acceso protegido con Supabase Auth
        </div>
      </section>
      <aside className="login-aside">
        <div className="aside-orbit orbit-one" />
        <div className="aside-orbit orbit-two" />
        <div className="aside-content">
          <span className="eyebrow eyebrow-light">SISTEMA INTEGRAL</span>
          <h2>
            Control claro.
            <br />
            Operación en marcha.
          </h2>
          <p>
            Una base única para administrar inventario y operaciones de forma
            segura.
          </p>
          <div className="aside-rule" />
          <span className="aside-caption">
            INVENTARIO · COMPRAS · OPERACIONES
          </span>
        </div>
        <div className="aside-number">
          01 <span>/ REYSIN</span>
        </div>
      </aside>
    </main>
  );
}
