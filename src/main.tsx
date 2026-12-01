import {createRoot} from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import App from './App.tsx';
import './index.css';

try {
  const temaSalvo = localStorage.getItem('cbmmg_cad_theme');
  if (temaSalvo === 'light') {
    document.documentElement.classList.remove('dark');
  } else {
    document.documentElement.classList.add('dark');
  }
} catch {
  // Fallback mantém tema padrão
}

createRoot(document.getElementById('root')!).render(<App />);
