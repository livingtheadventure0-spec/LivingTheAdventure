import { StrictMode } from 'react'
import ReactDOM from 'react-dom/client'
import { createRoot } from 'react-dom/client'
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import './index.css'
import './dark.css'
import App from './App.jsx'

// After a new version is published, an open admin tab may ask for a page file
// that no longer exists. Reload once to pick up the new version.
window.addEventListener('vite:preloadError', (event) => {
  if (sessionStorage.getItem('reloaded-for-update')) return;
  event.preventDefault();
  sessionStorage.setItem('reloaded-for-update', '1');
  window.location.reload();
});
window.addEventListener('load', () => setTimeout(() => sessionStorage.removeItem('reloaded-for-update'), 10000));

ReactDOM.createRoot(document.getElementById("root")).render(
  <>
    <App />
    <ToastContainer
      position="top-right"
      autoClose={3000}
      theme={document.documentElement.classList.contains("dark") ? "dark" : "colored"}
    />
  </>
);
