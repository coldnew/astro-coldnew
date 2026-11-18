import { useContext, useEffect, useRef, useState } from 'react';
import { ArchifyDiagram } from '../ArchifyDiagram';
import { DiagramPreview, DiagramSteps } from './DiagramPreview';
import {
  type DiagramProgress,
  type DiagramResult,
  diagramProgress,
  NO_PROGRESS,
  readDiagram,
} from './diagram-steps';
import { noteImageUrl, PagePathContext } from './page-context';
import { aiRequest } from './ServerSettings';
import { postSse } from './sse-client';

type Props = Record<string, string | boolean>;
type Regeneration = {
  phase: 'running' | 'done' | 'error';
  progress: DiagramProgress;
  diagram?: DiagramResult | null;
  error?: string;
};

/**
 * The editor's archify diagram (AI13c): the same sandboxed frame as the
 * blog, and 重新產生, which redraws it from the repository's current HEAD
 * and shows the result before it replaces the block.
 */
export function ArchifyDiagramBlock({
  props,
  update,
}: {
  props: Props;
  update: (next: Props) => void;
}) {
  const pagePath = useContext(PagePathContext);
  const value = (key: string) => String(props[key] ?? '');
  const [regen, setRegen] = useState<Regeneration | null>(null);
  const [saving, setSaving] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const src = noteImageUrl(value('src'), pagePath) ?? '';
  const canRegenerate = Boolean(value('repo') && value('candidate'));

  const start = async () => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    let progress = NO_PROGRESS;
    setRegen({ phase: 'running', progress });
    let diagram: DiagramResult | null = null;
    try {
      await postSse(
        '/api/workspace/ai/inline',
        {
          instruction: '重新產生這張 archify 圖表',
          regenerate: {
            path: pagePath,
            candidate: value('candidate'),
            repo: value('repo'),
          },
        },
        controller.signal,
        (event) => {
          if (event.type === 'step') {
            progress = diagramProgress(progress, event);
            setRegen({ phase: 'running', progress });
          } else if (event.type === 'done')
            diagram = readDiagram(event.diagram);
        }
      );
      if (controller.signal.aborted) return;
      setRegen(
        diagram
          ? { phase: 'done', progress, diagram }
          : {
              phase: 'error',
              progress,
              error: 'AI 沒有產生新的圖表，請再試一次',
            }
      );
    } catch (error) {
      if (controller.signal.aborted) return;
      setRegen({
        phase: 'error',
        progress,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };
  const replace = async (diagram: DiagramResult) => {
    setSaving(true);
    try {
      const saved = await aiRequest<{ props: Props }>('ai/diagram/save', {
        id: diagram.id,
        path: pagePath,
      });
      update(saved.props);
      setRegen(null);
    } catch (error) {
      setRegen(
        (current) =>
          current && {
            ...current,
            error: error instanceof Error ? error.message : String(error),
          }
      );
    } finally {
      setSaving(false);
    }
  };
  const cancel = () => {
    abort.current?.abort();
    setRegen(null);
  };

  return (
    <div className="cms-archify-block">
      <ArchifyDiagram
        src={src}
        title={value('title')}
        repo={value('repo')}
        commit={value('commit')}
        date={value('date')}
        height={value('height')}
        actions={
          <button
            type="button"
            disabled={!canRegenerate || regen?.phase === 'running'}
            title={
              canRegenerate
                ? '以 repository 目前的 HEAD 重新產生'
                : '這張圖沒有來源 repository'
            }
            onClick={() => void start()}
          >
            重新產生
          </button>
        }
      />
      {regen && (
        <section
          className="cms-archify-regenerate"
          aria-label="重新產生的圖表"
          aria-live="polite"
        >
          <DiagramSteps progress={regen.progress} />
          {regen.phase === 'running' && <p>正在以目前 HEAD 重新產生…</p>}
          {regen.phase === 'done' && regen.diagram && (
            <DiagramPreview diagram={regen.diagram} height={360} />
          )}
          {regen.error && <p role="alert">{regen.error}</p>}
          <div className="cms-archify-regenerate-actions">
            {regen.phase === 'done' && regen.diagram && (
              <button
                type="button"
                disabled={saving}
                onClick={() => regen.diagram && void replace(regen.diagram)}
              >
                取代目前圖表
              </button>
            )}
            {regen.phase !== 'running' && (
              <button type="button" onClick={() => void start()}>
                再試一次
              </button>
            )}
            <button type="button" onClick={cancel}>
              {regen.phase === 'running' ? '停止' : '捨棄'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
