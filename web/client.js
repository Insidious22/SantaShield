// El cliente web solo recibe IDs públicos. Todas las decisiones de acceso se validan en AWS.
let config;
const storageKey = "santashield.session.v1";

async function settings() {
  if (!config) {
    const response = await fetch("/config.json", { cache: "no-store" });
    if (!response.ok)
      throw new Error("No se pudo cargar la configuración de la aplicación.");
    config = await response.json();
  }
  return config;
}

function session() {
  try {
    const current = JSON.parse(localStorage.getItem(storageKey));
    if (current && (current.expires > Date.now() || current.refresh)) return current;
  } catch {
    /* Sesión inválida o vencida */
  }
  localStorage.removeItem(storageKey);
  return null;
}

function claimsOf(token) {
  const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(
    new TextDecoder().decode(Uint8Array.from(atob(part), (c) => c.charCodeAt(0))),
  );
}

function store(access, refresh) {
  const claims = claimsOf(access);
  const s = {
    user: claims.username,
    admin: (claims["cognito:groups"] || []).includes("admins"),
    access,
    refresh,
    expires: claims.exp * 1000 - 60000,
  };
  localStorage.setItem(storageKey, JSON.stringify(s));
  return s;
}

// Renueva el token de acceso con el refresh token antes de que venza.
let renewing;
async function fresh() {
  const s = session();
  if (!s) return null;
  if (s.expires > Date.now()) return s;
  if (!s.refresh) return null;
  renewing ??= (async () => {
    try {
      const cfg = await settings();
      const r = await cognito("InitiateAuth", {
        AuthFlow: "REFRESH_TOKEN_AUTH",
        ClientId: cfg.clientId,
        AuthParameters: { REFRESH_TOKEN: s.refresh },
      });
      return store(r.AuthenticationResult.AccessToken, s.refresh);
    } catch {
      localStorage.removeItem(storageKey);
      return null;
    } finally {
      renewing = undefined;
    }
  })();
  return renewing;
}

async function cognito(action, data) {
  const cfg = await settings();
  const res = await fetch(
    "https://cognito-idp." + cfg.region + ".amazonaws.com/",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-amz-json-1.1",
        "X-Amz-Target": "AWSCognitoIdentityProviderService." + action,
      },
      body: JSON.stringify(data),
    },
  );
  const payload = await res.json();
  if (!res.ok) {
    if (payload.__type?.includes("TooManyRequests"))
      throw new Error("Espera un momento antes de volver a intentar.");
    throw new Error(
      "No pudimos iniciar sesión. Comprueba el usuario y la contraseña.",
    );
  }
  return payload;
}

export async function init() {
  const cfg = await settings();
  if (cfg.local) return { user: "Ensayo local", admin: true, local: true, lab: cfg.lab === true };
  const s = await fresh();
  return s ? { user: s.user, admin: s.admin, local: false } : null;
}

export async function login(username, password) {
  const cfg = await settings();
  if (cfg.local) return init();
  const response = await cognito("InitiateAuth", {
    AuthFlow: "USER_PASSWORD_AUTH",
    ClientId: cfg.clientId,
    AuthParameters: { USERNAME: username.trim(), PASSWORD: password },
  });
  const access = response.AuthenticationResult?.AccessToken;
  if (!access)
    throw new Error(
      "La cuenta requiere completar un paso de acceso. Consulta al administrador.",
    );
  store(access, response.AuthenticationResult.RefreshToken);
  return init();
}

export async function logout() {
  const s = session();
  localStorage.removeItem(storageKey);
  if (s)
    await cognito("GlobalSignOut", { AccessToken: s.access }).catch(() => {});
}

export async function api(path, method = "GET", body) {
  const cfg = await settings();
  const headers = {};
  if (!cfg.local) {
    const s = await fresh();
    if (!s) {
      location.reload();
      throw new Error("Vuelve a iniciar sesión.");
    }
    headers.Authorization = "Bearer " + s.access;
  }
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(cfg.apiUrl + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (response.status === 401 && !cfg.local) {
    localStorage.removeItem(storageKey);
    location.reload();
    throw new Error("Tu sesión venció. Vuelve a ingresar.");
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      payload.error || "No se pudo completar la solicitud. Inténtalo de nuevo.",
    );
  return payload;
}
