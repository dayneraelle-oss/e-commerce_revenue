import { useEffect, useState } from "react";

export default function InstallAppButton() {
  const [promptEvent, setPromptEvent] = useState(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (event) => {
      event.preventDefault();
      setPromptEvent(event);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || !promptEvent) return null;

  const handleInstall = async () => {
    const event = promptEvent;
    setPromptEvent(null);
    event.prompt();
    try {
      await event.userChoice;
    } catch {
      // Ignore a dismissed prompt; the browser menu can still install the app.
    }
  };

  return (
    <button type="button" onClick={handleInstall} className="btn-primary btn-sm">
      Install app
    </button>
  );
}
