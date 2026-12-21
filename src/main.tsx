import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./theme.css";
import { UpdateNotice } from "./UpdateNotice";
import { findUpdate } from "./updates";
import { CrashScreen } from "./CrashScreen";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <CrashScreen>
      <App />
    </CrashScreen>
    <UpdateNotice find={findUpdate} />
  </React.StrictMode>,
);
