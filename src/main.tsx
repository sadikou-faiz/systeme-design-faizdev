import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";

// Pas de StrictMode : il exécuterait deux fois les effets (et redémarrerait les serveurs deux fois)
createRoot(document.getElementById("root")!).render(<App />);
