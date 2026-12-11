// GatewayService/GatewayService.ts
// Requiere en el .env del front:  VITE_API_URL=http://localhost:8080
// Login: Cognito Hosted UI (ver CognitoAuth.ts, debe estar en esta misma carpeta).

import type * as Dtos from "./Dto/Dtos";

export { login as loginCognito, logout, procesarCallback, getSesion } from "./CognitoAuth";

const BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8080";

// ─── Helpers ─────────────────────────────────────────────────────

const getToken = () => localStorage.getItem("token");

// Headers para rutas privadas: manda el ACCESS token de Cognito (solo si existe).
const authHeaders = (): Record<string, string> => {
  const token = getToken();
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

// multipart: sin Content-Type, el browser define el boundary
const authHeadersMultipart = (): Record<string, string> => {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const handleResponse = async (response: Response) => {
  if (response.status === 401) {
    // Token ausente, vencido o que no es de Cognito
    ["token", "idToken", "usuario", "rol"].forEach((k) => localStorage.removeItem(k));
    window.location.assign("/Login");
    throw new Error("Sesión expirada o no autorizada. Inicia sesión nuevamente.");
  }
  if (response.status === 403) {
    throw new Error("No tienes permisos para realizar esta acción.");
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || `Error ${response.status}`);
  }
  const text = await response.text();
  return text ? JSON.parse(text) : undefined;
};

// ─── AUTH ────────────────────────────────────────────────────────
// El login ya no se hace con /api/usuarios/login: se usa loginCognito() (redirige al Hosted UI)
// y al volver, procesarCallback() guarda el access token en localStorage.token.

// Registro en la base del backend (NO crea el usuario en Cognito).
export const registro = async (data: Dtos.RegistroRequest): Promise<void> => {
  const response = await fetch(`${BASE_URL}/api/usuarios/registro`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return handleResponse(response);
};

export const crearadmin = async (data: Dtos.RegistroRequest): Promise<void> => {
  const response = await fetch(`${BASE_URL}/api/usuarios/registro/admin`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(data),
  });
  return handleResponse(response);
};

// ─── RECUPERAR CONTRASEÑA (públicas, usan la cola RabbitMQ q.cmd.email) ──

export const solicitarRecuperacion = async (correo: string): Promise<void> => {
  const response = await fetch(
    `${BASE_URL}/api/usuarios/recuperar-contrasena?correo=${encodeURIComponent(correo)}`,
    { method: "POST" }
  );
  return handleResponse(response);
};

export const cambiarContraseña = async (data: Dtos.CambiarContraseña): Promise<void> => {
  const response = await fetch(`${BASE_URL}/api/usuarios/cambiar-contrasena`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return handleResponse(response);
};

// ─── USUARIOS (rutas privadas) ───────────────────────────────────

export const getUsuarios = async () => {
  const response = await fetch(`${BASE_URL}/api/usuarios`, {
    headers: authHeaders(),
  });
  return handleResponse(response);
};

export const actualizarUsuario = async (id: number, data: Dtos.ActualizarUsuario): Promise<Dtos.Usuario> => {
  const response = await fetch(`${BASE_URL}/api/usuarios/${id}`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(data),
  });
  return handleResponse(response);
};

export const toggleActivarUsuario = async (id: number): Promise<void> => {
  const response = await fetch(`${BASE_URL}/api/usuarios/${id}/toggle-activo`, {
    method: "PATCH",
    headers: authHeaders(),
  });
  return handleResponse(response);
};

export const cambiarContrasenaSinCodigo = async (data: {
  correo: string;
  contrasenaActual: string;
  nuevaContrasena: string;
}): Promise<void> => {
  const response = await fetch(`${BASE_URL}/api/usuarios/cambiar-contrasena-sin-codigo`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(data),
  });
  return handleResponse(response);
};

// ─── PRODUCTOS (inventario-service) ─────────────────────────────
// Las lecturas (GET) son públicas: no mandan token.

export const getProductos = async (): Promise<Dtos.Producto[]> => {
  const response = await fetch(`${BASE_URL}/api/productos`);
  return handleResponse(response);
};

export const getProductoBusqueda = async (busqueda: string): Promise<Dtos.Producto[]> => {
  const response = await fetch(`${BASE_URL}/api/productos/buscar/${encodeURIComponent(busqueda)}`);
  return handleResponse(response);
};

export async function getProductoPorId(id: string): Promise<Dtos.Producto> {
  const response = await fetch(`${BASE_URL}/api/productos/${id}`);
  if (!response.ok) throw new Error("Producto no encontrado");
  return response.json();
}

// Escrituras: requieren token con grupo Admin.

export const eliminarProducto = async (id: number): Promise<void> => {
  const response = await fetch(`${BASE_URL}/api/productos/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  return handleResponse(response);
};

export const createProducto = async (
  data: Dtos.CrearProducto,
  imagen?: File
): Promise<Dtos.Producto> => {
  const formData = new FormData();
  formData.append("producto", new Blob([JSON.stringify(data)], { type: "application/json" }));
  if (imagen) formData.append("imagen", imagen);

  const response = await fetch(`${BASE_URL}/api/productos`, {
    method: "POST",
    headers: authHeadersMultipart(),
    body: formData,
  });
  return handleResponse(response);
};

export const actualizarStock = async (id: number, nuevoStock: number): Promise<Dtos.Producto> => {
  const response = await fetch(`${BASE_URL}/api/productos/${id}/stock?nuevoStock=${nuevoStock}`, {
    method: "PUT",
    headers: authHeaders(),
  });
  return handleResponse(response);
};

export const actualizarProducto = async (
  id: number,
  data: Partial<Dtos.Producto>,
  imagen?: File
): Promise<Dtos.Producto> => {
  const formData = new FormData();
  formData.append("producto", new Blob([JSON.stringify(data)], { type: "application/json" }));
  if (imagen) formData.append("imagen", imagen);

  const response = await fetch(`${BASE_URL}/api/productos/${id}`, {
    method: "PATCH",
    headers: authHeadersMultipart(),
    body: formData,
  });
  return handleResponse(response);
};

// ─── PEDIDOS (pedidos-service) ───────────────────────────────────

// Solo Admin
export const getPedidos = async () => {
  const response = await fetch(`${BASE_URL}/api/v1/pedidos`, {
    headers: authHeaders(),
  });
  return handleResponse(response);
};

// El usuarioId de los pedidos es el "sub" de Cognito: usa getSesion()?.sub
export async function getPedidosPorUsuario(usuarioId: string) {
  const response = await fetch(
    `${BASE_URL}/api/v1/pedidos/usuario/${encodeURIComponent(usuarioId)}`,
    { headers: authHeaders() }
  );
  return handleResponse(response);
}

// Genera el comando RabbitMQ kitchen.ticket y el evento Kafka PEDIDO_CREADO
export const crearPedido = async (body: {
  detalles: { productoId: number; cantidad: number; precioUnitario: number }[];
}) => {
  const response = await fetch(`${BASE_URL}/api/v1/pedidos`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  return handleResponse(response);
};

// Reserva stock y genera el comando RabbitMQ invoice.gen
export const completarPedido = async (pedidoId: number) => {
  const response = await fetch(
    `${BASE_URL}/api/v1/pedidos/${pedidoId}/estado?nuevoEstado=COMPLETADO`,
    { method: "PATCH", headers: authHeaders() }
  );
  return handleResponse(response);
};