import './login.css'
import Logo from "../../img/logosmart.png";
import { useNavigate } from "react-router-dom";
import { useState } from "react";
import { loginCognito } from "../../service/gateway/gatewayService";

// El inicio de sesión lo resuelve Cognito (Hosted UI, OAuth 2.0 / OpenID Connect con PKCE).
// Al volver, AppRouter procesa el callback y guarda el usuario.
export default function Login(_props: { onLogin: () => void }) {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await loginCognito();
    } catch (err: any) {
      setError(err.message || "No se pudo iniciar sesión");
      setLoading(false);
    }
  };

  return (
    <main className="login">
      <div className="login-card">

        {/* PANEL IZQUIERDO */}
        <div className="login-visual">
          <img
            onClick={() => navigate("/")}
            className="logo-gog"
            src={Logo}
            alt="logo"
          />
          <h3>Domina tu próxima partida</h3>
          <p>Compra, gestiona y revela tus claves de juego en un solo lugar</p>
        </div>

        {/* PANEL DERECHO */}
        <form className="login-form" onSubmit={handleSubmit}>
          <h2>Bienvenido</h2>
          <p className="login-subtitle">Inicia sesión para continuar</p>

          {error && <p className="error-msg">{error}</p>}

          <button type="submit" disabled={loading}>
            {loading ? "Redirigiendo..." : "Iniciar sesión con Cognito"}
          </button>

          <div className='crear-cuenta'>
            <p>¿nuevo usuario?</p>
            <a className='btn-crearcuenta' onClick={() => navigate("/register")}>
              Crea una cuenta
            </a>
          </div>
          <div className='recuperar-contraseña'>
            <a className='btn-crearcuenta' onClick={() => navigate("/password-recovery")}>¿Olvidaste tu contraseña?</a>
          </div>
        </form>

      </div>
    </main>
  );
}