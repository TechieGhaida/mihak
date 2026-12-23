import "@fontsource-variable/familjen-grotesk";
import "@fontsource-variable/kufam";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import { createRoot } from "react-dom/client";
import { App } from "./ui/App";
import "./ui/style.css";

createRoot(document.getElementById("root")!).render(<App />);
