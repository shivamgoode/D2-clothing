import { createRoot, hydrateRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles/index.css";
import "./styles/d2.css";
import "./styles/motion.css";

const root = document.getElementById("root");
const data = document.getElementById("d2-page-data");
if (data) hydrateRoot(root, <App initial={JSON.parse(data.textContent)} />);
else createRoot(root).render(<App />);
