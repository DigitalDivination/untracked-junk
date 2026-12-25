import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

document.body.dataset.platform = window.easydoc.platform;
const container = document.getElementById('root');
if (!container) throw new Error('Root container missing');
createRoot(container).render(<App />);
