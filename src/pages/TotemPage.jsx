import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../hooks/useAuth.js";
import { useCart } from "../context/CartContext.jsx";
import { api } from "../lib/api.js";
import {
  clearTotemMode,
  getTotemPendingOrder,
  requestTotemFullscreen,
  TOTEM_ID_KEY,
  TOTEM_FULLSCREEN_REQUESTED_KEY,
  TOTEM_MODE_KEY,
  TOTEM_NAME_KEY,
  TOTEM_SLUG_KEY,
  shouldForceExitTotem,
} from "../lib/totemMode.js";
import { setTotemVoiceEnabled } from "../lib/totemVoice.js";
import {
  assertOnline,
  isNetworkError,
  OFFLINE_TOKEN,
  totemTimeout,
} from "../lib/totemOffline.js";
const IDLE_TIME_MS = 60_000;
const WARNING_TIME = 15;
const ACTIVITY_EVENTS = [
  "click",
  "pointerdown",
  "keydown",
  "touchstart",
  "wheel",
];
const INPUT_CLS =
  "w-full rounded-2xl border border-border-soft bg-white px-5 py-5 text-xl font-semibold text-primary outline-none transition placeholder:text-text-muted/60 focus:border-secondary focus:ring-4 focus:ring-secondary/15";
const BUTTON_CLS =
  "w-full rounded-2xl bg-secondary px-6 py-5 text-xl font-black uppercase tracking-wide text-white shadow-card transition hover:bg-primary disabled:cursor-not-allowed disabled:opacity-60";
// Login por CPF desativado por enquanto: no totem todos entram como convidado.
// Trocar para true para voltar a mostrar o card "Entrar com CPF".
const TOTEM_CPF_LOGIN_ENABLED = false;

function onlyDigits(value) {
  return String(value || "").replace(/\D/g, "");
}

function TotemPage() {
  const navigate = useNavigate();
  const { totemSlug } = useParams();
  const { login, logout } = useAuth();
  const { clearCart, closeCart } = useCart();
  const [step, setStep] = useState("intro");
  const [totem, setTotem] = useState(null);
  const [totemLoading, setTotemLoading] = useState(Boolean(totemSlug));
  const [showIdleWarning, setShowIdleWarning] = useState(false);
  const [idleRemaining, setIdleRemaining] = useState(WARNING_TIME);
  const idleTimerRef = useRef(null);
  const finishIdleSessionRef = useRef(() => {});
  const resetTotemSessionRef = useRef(() => {});
  const [cpf, setCpf] = useState("");
  const [guestName, setGuestName] = useState("");
  const [registerForm, setRegisterForm] = useState({
    name: "",
    cpf: "",
    email: "",
    phone: "",
    password: "",
    address: "",
  });

  resetTotemSessionRef.current = () => {
    logout();
    clearCart();
    closeCart();
  };

  // Totem reiniciou no meio de um pagamento na maquininha: volta para a
  // tela de espera em vez de apagar a sessão do cliente.
  const resumePendingPayment = useCallback(() => {
    if (!getTotemPendingOrder() || !localStorage.getItem("pc_token")) {
      return false;
    }
    navigate("/checkout", { replace: true });
    return true;
  }, [navigate]);

  useEffect(() => {
    if (shouldForceExitTotem()) {
      clearTotemMode();
      window.dispatchEvent(new Event("pc_totem_mode_change"));
      window.dispatchEvent(new Event("pc_totem_fullscreen_request_change"));
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      window.location.replace("/");
      return;
    }

    if (!totemSlug) {
      localStorage.removeItem(TOTEM_ID_KEY);
      localStorage.removeItem(TOTEM_SLUG_KEY);
      localStorage.removeItem(TOTEM_NAME_KEY);
    } else if (!/^totem\d+$/i.test(totemSlug)) {
      window.location.replace("/");
      return;
    } else {
      let ignore = false;
      const normalizedSlug = totemSlug.toLowerCase();
      const fallbackTotem = {
        id: "",
        name: `Totem ${normalizedSlug.replace("totem", "")}`,
        number: Number.parseInt(normalizedSlug.replace("totem", ""), 10) || 0,
        slug: normalizedSlug,
      };

      setTotem(fallbackTotem);
      setTotemLoading(false);
      localStorage.setItem(TOTEM_SLUG_KEY, normalizedSlug);
      localStorage.setItem(TOTEM_NAME_KEY, fallbackTotem.name);
      localStorage.removeItem(TOTEM_ID_KEY);

      api
        .get(`/totens/slug/${normalizedSlug}`)
        .then((response) => {
          if (ignore) return;
          const currentTotem = response.data?.data;
          setTotem(currentTotem);
          localStorage.setItem(TOTEM_ID_KEY, currentTotem.id);
          localStorage.setItem(TOTEM_SLUG_KEY, currentTotem.slug);
          localStorage.setItem(TOTEM_NAME_KEY, currentTotem.name);
          setTotemVoiceEnabled(Boolean(currentTotem.voiceEnabled));
        })
        .catch(() => {
          if (!ignore) {
            setTotem(fallbackTotem);
            localStorage.setItem(TOTEM_SLUG_KEY, normalizedSlug);
            localStorage.setItem(TOTEM_NAME_KEY, fallbackTotem.name);
            localStorage.removeItem(TOTEM_ID_KEY);
          }
        })
        .finally(() => {
          if (!ignore) setTotemLoading(false);
        });

      localStorage.setItem(TOTEM_MODE_KEY, "true");
      window.dispatchEvent(new Event("pc_totem_mode_change"));
      if (!resumePendingPayment()) resetTotemSessionRef.current();
      return () => {
        ignore = true;
      };
    }

    localStorage.setItem(TOTEM_MODE_KEY, "true");
    window.dispatchEvent(new Event("pc_totem_mode_change"));
    if (!resumePendingPayment()) resetTotemSessionRef.current();
  }, [totemSlug, resumePendingPayment]);

  useEffect(() => {
    const clearIdleTimer = () => {
      if (idleTimerRef.current) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };

    if (step === "intro") {
      clearIdleTimer();
      return undefined;
    }

    const startIdleTimer = () => {
      clearIdleTimer();
      idleTimerRef.current = window.setTimeout(() => {
        setIdleRemaining(WARNING_TIME);
        setShowIdleWarning(true);
      }, IDLE_TIME_MS);
    };

    const handleActivity = () => {
      setShowIdleWarning(false);
      setIdleRemaining(WARNING_TIME);
      startIdleTimer();
    };

    ACTIVITY_EVENTS.forEach((eventName) =>
      window.addEventListener(eventName, handleActivity, { passive: true }),
    );
    startIdleTimer();

    return () => {
      ACTIVITY_EVENTS.forEach((eventName) =>
        window.removeEventListener(eventName, handleActivity),
      );
      clearIdleTimer();
    };
  }, [step]);

  finishIdleSessionRef.current = () => {
    logout();
    clearCart();
    closeCart();
    setShowIdleWarning(false);
    setIdleRemaining(WARNING_TIME);
    setStep("intro");
    const totemPath = totem?.slug
      ? `/${totem.slug}`
      : totemSlug
        ? `/${totemSlug}`
        : "/totem";
    navigate(totemPath, { replace: true });
  };

  useEffect(() => {
    if (!showIdleWarning) {
      return undefined;
    }

    const deadline = Date.now() + WARNING_TIME * 1000;

    const tick = () => {
      const remainingSeconds = Math.max(
        0,
        Math.ceil((deadline - Date.now()) / 1000),
      );
      setIdleRemaining(remainingSeconds);
    };

    setIdleRemaining(WARNING_TIME);
    tick();
    const intervalId = window.setInterval(tick, 250);
    const timeoutId = window.setTimeout(
      () => finishIdleSessionRef.current(),
      WARNING_TIME * 1000,
    );

    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(timeoutId);
    };
  }, [showIdleWarning]);

  const enterCardapio = (data, message) => {
    login(data);
    toast.success(message);
    navigate("/cardapio");
  };

  const cpfMutation = useMutation({
    mutationFn: async (payload) => {
      const response = await api.post("/auth/totem/cpf", payload);
      return response.data?.data;
    },
    onSuccess: (data) => enterCardapio(data, "Cliente encontrado!"),
    onError: (error) => {
      if (error.response?.status === 404) {
        const cleanCpf = onlyDigits(cpf);
        setRegisterForm((current) => ({ ...current, cpf: cleanCpf }));
        setStep("register");
        toast("CPF nao cadastrado. Vamos criar seu cadastro.");
        return;
      }
      toast.error(error.response?.data?.message || "Erro ao buscar CPF.");
    },
  });

  const guestMutation = useMutation({
    mutationFn: async (payload) => {
      assertOnline();
      const response = await api.post("/auth/totem/guest", payload, {
        timeout: totemTimeout(8000),
      });
      return response.data?.data;
    },
    onSuccess: (data) => enterCardapio(data, "Entrada liberada!"),
    onError: (error, payload) => {
      // Sem internet: o totem continua funcionando. O pedido sai impresso e
      // fica guardado até a conexão voltar.
      if (isNetworkError(error)) {
        login({
          accessToken: OFFLINE_TOKEN,
          user: { id: "totem-offline", name: payload?.name ?? "", role: "CLIENTE" },
        });
        navigate("/cardapio");
        return;
      }
      toast.error(error.response?.data?.message || "Erro ao entrar.");
    },
  });

  const registerMutation = useMutation({
    mutationFn: async (payload) => {
      const response = await api.post("/auth/register", payload);
      return response.data?.data;
    },
    onSuccess: (data) => enterCardapio(data, "Cadastro criado!"),
    onError: (error) =>
      toast.error(
        error.response?.data?.error?.message ||
          error.response?.data?.message ||
          "Erro ao criar cadastro.",
        { duration: 6000 },
      ),
  });

  const handleCpfSubmit = (event) => {
    event.preventDefault();
    const cleanCpf = onlyDigits(cpf);

    if (cleanCpf.length !== 11) {
      toast.error("Informe um CPF com 11 numeros.");
      return;
    }

    cpfMutation.mutate({ cpf: cleanCpf });
  };

  const handleGuestSubmit = (event) => {
    event.preventDefault();

    // Nome é opcional: sem nome o pedido sai como "Cliente".
    guestMutation.mutate({ name: guestName.trim() });
  };

  const handleRegisterSubmit = (event) => {
    event.preventDefault();
    const cleanCpf = onlyDigits(registerForm.cpf);

    if (cleanCpf.length !== 11) {
      toast.error("Informe um CPF com 11 numeros.");
      return;
    }

    if (!registerForm.email && !registerForm.phone) {
      toast.error("Informe email ou telefone.");
      return;
    }

    registerMutation.mutate({
      ...registerForm,
      cpf: cleanCpf,
      email: registerForm.email || undefined,
      phone: registerForm.phone || undefined,
      address: registerForm.address || undefined,
    });
  };

  const handleIntroClick = () => {
    sessionStorage.setItem(TOTEM_FULLSCREEN_REQUESTED_KEY, "true");
    window.dispatchEvent(new Event("pc_totem_fullscreen_request_change"));
    // Avança na hora: a tela cheia é pedida em paralelo e nunca segura o toque
    // (no Fully Kiosk o pedido de tela cheia pode não responder nunca).
    requestTotemFullscreen();
    setStep("identify");
  };

  if (totemLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-primary px-8 text-center text-white">
        <div>
          <img
            src="/LogoDuBob.png"
            alt="Dubob"
            className="mx-auto h-28 w-auto rounded-2xl bg-white/95 p-4 shadow-2xl"
          />
          <p className="mt-6 text-xl font-black uppercase tracking-wide">
            Carregando totem...
          </p>
        </div>
      </main>
    );
  }

  if (step === "intro") {
    return (
      <main
        className="relative min-h-screen cursor-pointer overflow-hidden bg-primary text-white"
        onClick={handleIntroClick}
      >
        <img
          src="/acai.webp"
          alt="Dubob"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <video
          className="absolute inset-0 h-full w-full object-cover"
          src="/totem.mp4"
          poster="/acai.webp"
          autoPlay
          muted
          loop
          playsInline
        />
        <div className="absolute inset-0 bg-gradient-to-r from-primary/90 via-primary/55 to-secondary/25" />
        <div className="relative flex min-h-screen items-center justify-center p-10 text-center">
          <div>
            <img
              src="/LogoDuBob.png"
              alt="Dubob"
              className="mx-auto h-32 w-auto rounded-2xl bg-white/95 p-4 shadow-2xl"
            />
            <p className="mt-8 text-sm font-black uppercase tracking-[0.32em] text-gold">
              Toque para iniciar
            </p>
            <h1 className="mt-3 text-6xl font-black leading-tight">
              Monte seu pedido
            </h1>
            {totem?.name ? (
              <p className="mt-4 text-xl font-black text-white/85">
                {totem.name}
              </p>
            ) : null}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-primary px-8 py-10 text-primary">
      <img
        src="/home/hero.webp"
        alt=""
        className="absolute inset-0 h-full w-full origin-bottom scale-125 object-cover blur-[1px] landscape:origin-center landscape:scale-110 landscape:object-[center_35%]"
        draggable="false"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-primary/30 via-primary/15 to-primary/50" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(91,6,56,0.35)_0%,_rgba(91,6,56,0)_60%)]" />

      <section className="relative z-10 mx-auto flex min-h-[calc(100vh-5rem)] max-w-6xl flex-col items-center justify-center">
        {step === "register" ? (
          <h1 className="mb-8 text-center text-5xl font-black text-white">
            Criar cadastro
          </h1>
        ) : null}

        {step === "identify" && !TOTEM_CPF_LOGIN_ENABLED ? (
          <form
            onSubmit={handleGuestSubmit}
            className="flex w-full max-w-2xl flex-col items-center"
          >
            <img
              src="/LogoDuBob.png"
              alt="Dubob"
              className="h-48 w-auto rounded-[2.5rem] shadow-2xl ring-4 ring-white/15 sm:h-60"
              draggable="false"
            />
            <div className="mt-14 w-full space-y-5">
              <input
                className="w-full rounded-2xl border-4 border-transparent bg-white px-7 py-7 text-center text-3xl font-bold text-primary shadow-2xl outline-none transition placeholder:font-semibold placeholder:text-text-muted/60 focus:border-gold"
                type="text"
                autoComplete="off"
                placeholder="Seu nome (opcional)"
                aria-label="Seu nome (opcional)"
                value={guestName}
                onChange={(event) => setGuestName(event.target.value)}
              />
              <button
                className="w-full rounded-2xl bg-secondary px-6 py-7 text-3xl font-black uppercase tracking-wide text-white shadow-card transition hover:bg-primary disabled:cursor-not-allowed disabled:opacity-60"
                type="submit"
                disabled={guestMutation.isPending}
              >
                {guestMutation.isPending ? "Abrindo..." : "Toque para pedir"}
              </button>
            </div>
          </form>
        ) : step === "identify" ? (
          <div className="grid w-full gap-6 lg:grid-cols-2">
            <form
              onSubmit={handleCpfSubmit}
              className="rounded-2xl border border-white/70 bg-white/90 p-6 shadow-2xl backdrop-blur-md"
            >
              <h2 className="text-3xl font-black">Entrar com CPF</h2>
              <p className="mt-2 text-lg text-text-muted">
                Entre com seu cadastro para acumular pontos e aproveitar
                vantagens nas proximas compras.
              </p>
              <div className="mt-6 space-y-4">
                <input
                  className={INPUT_CLS}
                  type="tel"
                  inputMode="numeric"
                  placeholder="Digite seu CPF"
                  value={cpf}
                  onChange={(event) => setCpf(event.target.value)}
                />
                <button
                  className={BUTTON_CLS}
                  type="submit"
                  disabled={cpfMutation.isPending}
                >
                  {cpfMutation.isPending ? "Buscando..." : "Continuar"}
                </button>
              </div>
            </form>

            <form
              onSubmit={handleGuestSubmit}
              className="rounded-2xl border border-white/70 bg-white/90 p-6 shadow-2xl backdrop-blur-md"
            >
              <h2 className="text-3xl font-black">Entrar sem cadastro</h2>
              <p className="mt-2 text-lg text-text-muted">
                Informe seu nome para seguir como convidado. Depois voce ja
                escolhe seu pedido no cardapio.
              </p>
              <div className="mt-6 space-y-4">
                <input
                  className={INPUT_CLS}
                  type="text"
                  placeholder="Seu nome"
                  value={guestName}
                  onChange={(event) => setGuestName(event.target.value)}
                />
                <button
                  className={BUTTON_CLS}
                  type="submit"
                  disabled={guestMutation.isPending}
                >
                  {guestMutation.isPending ? "Entrando..." : "Entrar"}
                </button>
              </div>
            </form>
          </div>
        ) : (
          <form
            onSubmit={handleRegisterSubmit}
            className="mx-auto w-full max-w-3xl rounded-2xl border border-white/70 bg-white/90 p-6 shadow-2xl backdrop-blur-md"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <input
                className={INPUT_CLS}
                type="text"
                required
                placeholder="Nome completo"
                value={registerForm.name}
                onChange={(event) =>
                  setRegisterForm((current) => ({
                    ...current,
                    name: event.target.value,
                  }))
                }
              />
              <input
                className={INPUT_CLS}
                type="tel"
                inputMode="numeric"
                required
                placeholder="CPF"
                value={registerForm.cpf}
                onChange={(event) =>
                  setRegisterForm((current) => ({
                    ...current,
                    cpf: event.target.value,
                  }))
                }
              />
              <input
                className={INPUT_CLS}
                type="email"
                placeholder="Email"
                value={registerForm.email}
                onChange={(event) =>
                  setRegisterForm((current) => ({
                    ...current,
                    email: event.target.value,
                  }))
                }
              />
              <input
                className={INPUT_CLS}
                type="tel"
                placeholder="Telefone"
                value={registerForm.phone}
                onChange={(event) =>
                  setRegisterForm((current) => ({
                    ...current,
                    phone: event.target.value,
                  }))
                }
              />
              <input
                className={INPUT_CLS}
                type="password"
                required
                placeholder="Senha"
                value={registerForm.password}
                onChange={(event) =>
                  setRegisterForm((current) => ({
                    ...current,
                    password: event.target.value,
                  }))
                }
              />
              <input
                className={INPUT_CLS}
                type="text"
                required
                placeholder="Endereco"
                value={registerForm.address}
                onChange={(event) =>
                  setRegisterForm((current) => ({
                    ...current,
                    address: event.target.value,
                  }))
                }
              />
            </div>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setStep("identify")}
                className="w-1/3 rounded-2xl border border-border-soft bg-white px-6 py-5 text-xl font-black text-primary transition hover:border-secondary"
              >
                Voltar
              </button>
              <button
                className={BUTTON_CLS}
                type="submit"
                disabled={registerMutation.isPending}
              >
                {registerMutation.isPending ? "Criando..." : "Criar e entrar"}
              </button>
            </div>
          </form>
        )}
      </section>

      {showIdleWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-primary/85 p-6 text-center text-white backdrop-blur-sm">
          <button
            type="button"
            onClick={() => {
              setShowIdleWarning(false);
              setIdleRemaining(WARNING_TIME);
            }}
            className="w-full max-w-xl rounded-2xl border border-white/30 bg-white p-8 text-primary shadow-2xl"
          >
            <p className="text-sm font-black uppercase tracking-[0.28em] text-secondary">
              Atendimento pausado
            </p>
            <h2 className="mt-3 text-4xl font-black">
              Alguem ainda esta mexendo?
            </h2>
            <p className="mt-4 text-lg text-text-muted">
              Toque para continuar. Voltando para o video em{" "}
              <strong className="text-secondary">{idleRemaining}s</strong>.
            </p>
          </button>
        </div>
      )}
    </main>
  );
}

export default TotemPage;
