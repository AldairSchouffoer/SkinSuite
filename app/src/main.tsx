import { createRoot } from "react-dom/client";
import App from "./App";
import "./widgets/widgets.css";
import "./widgets/looks.css";
import "./styles.css";

createRoot(document.getElementById("root")!).render(<App />);
