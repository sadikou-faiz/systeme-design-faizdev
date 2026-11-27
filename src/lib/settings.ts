// Réglages de l'app, gardés dans le navigateur.
import { useEffect, useState } from "react";

const KEY = "demos-afficher-lecteur";

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

/** Afficher ou non le lecteur (phrase, lecture / pause, étapes) en bas des démos. Désactivé par défaut. */
export function useShowPlayer(): [boolean, (v: boolean) => void] {
  const [show, setShow] = useState(read);

  useEffect(() => {
    const sync = () => setShow(read());
    window.addEventListener("storage", sync);
    window.addEventListener("demos-settings", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("demos-settings", sync);
    };
  }, []);

  const update = (v: boolean) => {
    try {
      localStorage.setItem(KEY, v ? "1" : "0");
    } catch {
      /* navigation privée : le réglage ne sera pas mémorisé */
    }
    setShow(v);
    window.dispatchEvent(new Event("demos-settings"));
  };

  return [show, update];
}
