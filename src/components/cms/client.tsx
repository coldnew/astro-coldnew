import '../../styles/finance.css';
import '../../styles/video-embed.css';
import '../../styles/toc-block.css';
import '../../styles/note-colors.css';
import '../../styles/link-buttons.css';
import '../../styles/image-grid.css';
import { createRoot } from 'react-dom/client';
import '../../styles/cms.css';
import '../../styles/reading.css';
import '../../styles/x-post.css';
import { CmsApp } from './CmsApp';

const root = document.getElementById('cms-root');

if (root) {
  createRoot(root).render(<CmsApp />);
}

if (import.meta.hot) import.meta.hot.send('cms:workspace');
