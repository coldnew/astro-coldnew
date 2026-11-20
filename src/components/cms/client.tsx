import '../../styles/finance.css';
import '../../styles/video-embed.css';
import '../../styles/toc-block.css';
import '../../styles/note-colors.css';
import '../../styles/link-buttons.css';
import '../../styles/diagram.css';
import '../../styles/image-grid.css';
import { createRoot } from 'react-dom/client';
import '../../styles/cms.css';
import '../../styles/cms-touch.css';
import '../../styles/cms-touch-drag.css';
import '../../styles/cms-block-picking.css';
import '../../styles/cms-phone.css';
import '../../styles/cms-blockquote.css';
import '../../styles/cms-link-card.css';
import '../../styles/cms-note-tags.css';
import '../../styles/cms-ai.css';
import '../../styles/reading.css';
import '../../styles/x-post.css';
import { CmsApp } from './CmsApp';
import { initializeDraftSession } from './draft-session';
import { NotesPwaStatus } from './NotesPwaStatus';

const root = document.getElementById('cms-root');

if (root) {
  root.setAttribute('role', 'status');
  root.textContent = '正在準備本機草稿…';
  void initializeDraftSession()
    .then(() => {
      root.removeAttribute('role');
      root.classList.remove('cms-boot');
      createRoot(root).render(
        <>
          <NotesPwaStatus />
          <CmsApp />
        </>
      );
    })
    .catch(() => {
      root.textContent = '本機草稿初始化失敗，請重新整理；既有草稿未移除。';
    });
}

if (import.meta.hot) import.meta.hot.send('cms:workspace');
