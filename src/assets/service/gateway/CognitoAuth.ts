// CognitoAuth.ts
// Login OAuth 2.0 / OpenID Connect con Cognito Hosted UI (Authorization Code + PKCE).
// Requiere en el .env del front (Vite):
//   VITE_COGNITO_DOMAIN=https://TU-PREFIJO.auth.us-east-1.amazoncognito.com
//   VITE_COGNITO_CLIENT_ID=7335ahr2470qjvv7635kfr7d4n
//   VITE_COGNITO_REDIRECT_URI=http://localhost:5173

const DOMAIN = String(import.meta.env.VITE_COGNITO_DOMAIN ?? "").replace(/\/$/, "");
const CLIENT_ID = import.meta.env.VITE_COGNITO_CLIENT_ID as string;
const REDIRECT_URI = import.meta.env.VITE_COGNITO_REDIRECT_URI as string;

export type Sesion = {
  sub: string;
  correo: string;
  nombre: string;
  rol: "Admin" | "Cliente" | null;
};

// ─── helpers PKCE ────────────────────────────────────────────────

const base64Url = (bytes: ArrayBuffer | Uint8Array): string => {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = "";
  arr.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const randomString = (len = 64): string => {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return base64Url(bytes).slice(0, len);
};

const sha256 = async (text: string): Promise<ArrayBuffer> =>
  crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));

const decodeJwt = (token: string): Record<string, any> => {
  const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(decodeURIComponent(escape(atob(payload))));
};

// ─── flujo de login ──────────────────────────────────────────────

/** Redirige al Hosted UI de Cognito. Llámalo desde el botón "Iniciar sesión". */
export const login = async (): Promise<void> => {
  const verifier = randomString(64);
  const state = randomString(24);
  sessionStorage.setItem("pkce_verifier", verifier);
  sessionStorage.setItem("pkce_state", state);

  const challenge = base64Url(await sha256(verifier));
  const params = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: "openid email phone",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  window.location.assign(`${DOMAIN}/oauth2/authorize?${params}`);
};

/**
 * Procesa el regreso de Cognito (?code=...&state=...).
 * Llámalo UNA vez al cargar la app (por ejemplo en main.tsx o en App.tsx dentro de un useEffect).
 * Devuelve la sesión si venía de un login, o null si no había código en la URL.
 */
let callbackEnCurso: Promise<Sesion | null> | null = null;

// Memoizado: React StrictMode ejecuta los efectos dos veces en desarrollo y el code de Cognito es de un solo uso.
export const procesarCallback = (): Promise<Sesion | null> => {
  if (!callbackEnCurso) callbackEnCurso = procesarCallbackInterno();
  return callbackEnCurso;
};

const procesarCallbackInterno = async (): Promise<Sesion | null> => {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("code");
  if (!code) return null;

  const state = url.searchParams.get("state");
  const verifier = sessionStorage.getItem("pkce_verifier");
  if (!verifier || state !== sessionStorage.getItem("pkce_state")) {
    throw new Error("Estado de login inválido");
  }

  const res = await fetch(`${DOMAIN}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: CLIENT_ID,
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: verifier,
    }),
  });
  if (!res.ok) throw new Error("No se pudo obtener el token de Cognito");

  const tokens = await res.json();
  // Se guarda el ACCESS token en "token": es el que valida el gateway y el que ya usa tu GatewayService.
  localStorage.setItem("token", tokens.access_token);
  localStorage.setItem("idToken", tokens.id_token);

  sessionStorage.removeItem("pkce_verifier");
  sessionStorage.removeItem("pkce_state");
  window.history.replaceState({}, document.title, window.location.pathname); // limpia ?code=

  const sesion = getSesion();
  if (sesion) guardarUsuarioLocal(sesion);
  return sesion;
};

/** El resto de la app lee "usuario" y "rol" de localStorage (rol en mayúsculas: ADMIN / CLIENTE). */
const guardarUsuarioLocal = (s: Sesion): void => {
  const rol = s.rol === "Admin" ? "ADMIN" : "CLIENTE";
  localStorage.setItem(
    "usuario",
    JSON.stringify({ id: 0, sub: s.sub, nombre: s.nombre, correo: s.correo, rol })
  );
  localStorage.setItem("rol", rol);
};

/** Datos del usuario logueado (o null). Rol sale del grupo de Cognito: Admin o Cliente. */
export const getSesion = (): Sesion | null => {
  const access = localStorage.getItem("token");
  const id = localStorage.getItem("idToken");
  if (!access) return null;
  try {
    const a = decodeJwt(access);
    if (a.exp && a.exp * 1000 < Date.now()) return null; // token vencido
    const grupos: string[] = a["cognito:groups"] ?? [];
    const rol = grupos.includes("Admin") ? "Admin" : grupos.includes("Cliente") ? "Cliente" : null;
    const correo: string = id ? decodeJwt(id).email ?? a.username : a.username;
    const nombre: string = (id && decodeJwt(id).name) || correo.split("@")[0];
    return { sub: a.sub, correo, nombre, rol };
  } catch {
    return null;
  }
};

/** Cierra sesión local y en Cognito. */
export const logout = (): void => {
  ["token", "idToken", "usuario", "rol"].forEach((k) => localStorage.removeItem(k));
  const params = new URLSearchParams({ client_id: CLIENT_ID, logout_uri: REDIRECT_URI });
  window.location.assign(`${DOMAIN}/logout?${params}`);
};