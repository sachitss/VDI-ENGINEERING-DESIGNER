import { createRoot } from 'react-dom/client';
import '../ui/style.css';
import './parts.css';
import { PartsApp } from './PartsApp';

createRoot(document.getElementById('root')!).render(<PartsApp />);
