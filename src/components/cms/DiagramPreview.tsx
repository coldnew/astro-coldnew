import { Check, Circle, LoaderCircle } from 'lucide-react';
import { ArchifyDiagram } from '../ArchifyDiagram';
import {
  type DiagramProgress,
  type DiagramResult,
  diagramPreviewUrl,
  diagramSteps,
} from './diagram-steps';

/** The four diagram steps as a checklist, for screen readers too. */
export function DiagramSteps({ progress }: { progress: DiagramProgress }) {
  if (progress.at < 0) return null;
  return (
    <ol className="cms-diagram-steps" aria-label="圖表進度">
      {diagramSteps(progress).map((step) => (
        <li key={step.label} data-state={step.state}>
          {step.state === 'done' ? (
            <Check size={13} aria-hidden="true" />
          ) : step.state === 'active' ? (
            <LoaderCircle
              size={13}
              aria-hidden="true"
              className="cms-diagram-step-spin"
            />
          ) : (
            <Circle size={13} aria-hidden="true" />
          )}
          <span>
            {step.label}
            <span className="cms-sr-only">
              {step.state === 'done'
                ? '（完成）'
                : step.state === 'active'
                  ? '（進行中）'
                  : ''}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** A pending diagram in the same sandboxed frame the note will use. */
export function DiagramPreview({
  diagram,
  height = 420,
}: {
  diagram: DiagramResult;
  height?: number;
}) {
  return (
    <div className="cms-diagram-preview">
      <ArchifyDiagram
        src={diagramPreviewUrl(diagram.id)}
        title={diagram.title}
        repo={diagram.repo}
        commit={diagram.commit}
        date={diagram.date}
        height={String(height)}
      />
      {diagram.evidence === false && diagram.repo && (
        <small>
          這個 repository 沒有 https／SSH origin，圖中沒有來源連結。
        </small>
      )}
    </div>
  );
}
