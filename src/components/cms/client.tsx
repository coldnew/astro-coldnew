import { createRoot } from 'react-dom/client';
import '../../styles/cms.css';
import { CmsApp } from './CmsApp';

const root = document.getElementById('cms-root');

if (root) {
  createRoot(root).render(<CmsApp />);
}

