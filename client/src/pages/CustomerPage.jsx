import { useAuth0 } from "@auth0/auth0-react";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import BookingProgress from "../components/BookingProgress";

export default function CustomerPage() {
  const { user, loginWithRedirect, isAuthenticated, isLoading } = useAuth0();
  const navigate = useNavigate();

  // Cuando ya está autenticado, pasamos a la página de confirmación
  useEffect(() => {
    if (isAuthenticated && user) {
      navigate("/confirm");
    }
  }, [isAuthenticated, user, navigate]);

  const handleGoogle = () => {
    loginWithRedirect({
      connection: "google-oauth2",
    });
  };

  const handleMicrosoft = () => {
    // el nombre de la conexión puede ser "windowslive" o similar según Auth0
    loginWithRedirect({
      connection: "windowslive",
    });
  };

   if (isLoading) {
    return (
      <>
        <BookingProgress currentStep={3} />
        <div className="max-w-md mx-auto px-4 py-10">
          <p className="text-center text-goldSoft">Loading…</p>
        </div>
      </>
    );
  }

  if (isLoading) {
    return (
      <div className="max-w-md mx-auto px-4 py-10">
        <p className="text-center text-goldSoft">Loading…</p>
      </div>
    );
  }

  return (
     <>
      <BookingProgress
        currentStep={3}
        onBack={() => navigate("/availability")}
        onStepClick={(step) => {
          if (step === 1) navigate("/");
          if (step === 2) navigate("/availability");
        }}
      />

    <div className="max-w-md mx-auto px-4 py-10">
      <h1 className="text-2xl font-semibold mb-2">Sign in to continue</h1>
      <p className="text-sm text-goldSoft mb-6">
        Sign in with your existing email account to confirm your booking and
        receive notifications.
      </p>

      <div className="bg-charcoal/70 border border-woodLight rounded-2xl p-6">
        <button
          onClick={handleGoogle}
          className="w-full mb-3 px-4 py-2 rounded-full bg-gold text-charcoal font-semibold hover:bg-goldSoft transition"
        >
          Continue with Google
        </button>

        <button
          onClick={handleMicrosoft}
          className="w-full px-4 py-2 rounded-full border border-gold text-gold font-semibold hover:bg-gold/10 transition"
        >
          Continue with Microsoft
        </button>
      </div>
    </div>
    </> 
  );
}
