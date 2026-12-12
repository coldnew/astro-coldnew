import { ALL_WORKSPACES } from '../../lib/template-scope';
import {
  featureLabel,
  type WorkspaceFeature,
} from '../../lib/workspace-features';

type WorkspaceChoice = { id: string; name: string; features?: string[] };

/**
 * Where a template page is offered: always its own workspace, plus every
 * workspace or the ones ticked. A feature template stays where its
 * feature is on, whatever is chosen here.
 */
export function TemplateScope({
  own,
  value,
  workspaces,
  feature,
  onChange,
}: {
  own: string;
  value: string[];
  workspaces: WorkspaceChoice[];
  feature?: WorkspaceFeature;
  onChange: (next: string[]) => void;
}) {
  const all = value.includes(ALL_WORKSPACES);
  const others = workspaces.filter((workspace) => workspace.id !== own);
  const chosen = others.filter((workspace) => value.includes(workspace.id));
  const summary = all
    ? '所有工作區'
    : chosen.length
      ? `此工作區與 ${chosen.map((workspace) => workspace.name).join('、')}`
      : '只有此工作區';
  const toggle = (id: string, on: boolean) =>
    onChange(
      on ? [...value, id] : value.filter((item) => item !== id && item !== '')
    );
  return (
    <details className="cms-template-scope">
      <summary>範本可用於：{summary}</summary>
      <fieldset aria-label="範本可用於的工作區">
        <label>
          <input
            type="checkbox"
            checked={all}
            onChange={(event) =>
              onChange(event.target.checked ? [ALL_WORKSPACES] : [])
            }
          />
          所有工作區
        </label>
        {others.map((workspace) => {
          const missing = Boolean(
            feature && !workspace.features?.includes(feature)
          );
          return (
            <label key={workspace.id}>
              <input
                type="checkbox"
                disabled={all}
                checked={all || value.includes(workspace.id)}
                onChange={(event) => toggle(workspace.id, event.target.checked)}
              />
              {workspace.name}
              {missing && (
                <small>（未開啟{featureLabel(feature ?? '')}）</small>
              )}
            </label>
          );
        })}
      </fieldset>
      {feature && (
        <p>
          這是「{featureLabel(feature)}
          」功能的範本，只會在開啟這項功能的工作區出現。
        </p>
      )}
    </details>
  );
}
