import { createRoot } from "react-dom/client";
import App from "./App";
import { WindowButtons } from "./WindowButtons";
import { quietBars } from "./ui";
import "./widgets/widgets.css";
import "./widgets/looks.css";
import "./styles.css";

quietBars();
createRoot(document.getElementById("root")!).render(
  <>
    <App />
    <WindowButtons />
  </>,
);
