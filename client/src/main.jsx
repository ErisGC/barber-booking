import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./index.css";
import { Auth0Provider } from "@auth0/auth0-react";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Auth0Provider
      domain="dev-k84gz15nyyr1jkc8.us.auth0.com"          // 👈 pon aquí tu Domain de Auth0
      clientId="6kiuIqtfASruiKxZPaCWdsLwLI6eicrT"               // 👈 y aquí tu Client ID
      authorizationParams={{
        redirect_uri: window.location.origin + "/customer",
      }}
      cacheLocation="localstorage"
    >
      <App />
    </Auth0Provider>
  </React.StrictMode>
);
