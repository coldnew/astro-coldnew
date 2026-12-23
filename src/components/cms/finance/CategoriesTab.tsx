import { Pencil, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { uniqueId } from '../browser-utils';
import { type Category, categoryTree } from '../finance-app-model';
import { ask, askText } from './ask';
import { CategorySuggestions } from './CategorySuggestions';
import { missingCategories } from './category-template';
import type { Shared } from './finance-types';
import { PayeesSection } from './PayeesSection';
import { RulesSection } from './RulesSection';
import { TagsSection } from './TagsSection';
import { message } from './use-finance';

export function CategoriesTab({
  overview,
  call,
  version,
  onSaved,
  onError,
}: Shared) {
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const tree = categoryTree(overview.categories, kind);
  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    try {
      await call('/categories', {
        id: uniqueId(),
        kind,
        name: name.trim(),
        parentId: parentId || null,
      });
      setName('');
      onSaved(`已新增分類「${name.trim()}」`);
    } catch (reason) {
      onError(message(reason));
    }
  };
  // 建議分類: creates the template's missing categories, keeps the rest.
  const applyTemplate = async () => {
    const missing = missingCategories(
      new Set(overview.categories.map((item) => `${item.kind}:${item.path}`))
    );
    if (!missing.length) return onSaved('建議分類都已經有了');
    if (
      !(await ask(
        `新增 ${missing.length} 個建議分類？已有的分類與交易不會改動。`,
        '新增'
      ))
    )
      return;
    const ids = new Map(
      overview.categories
        .filter((item) => !item.parentId)
        .map((item) => [`${item.kind}:${item.name}`, item.id])
    );
    try {
      for (const item of missing) {
        const key = `${item.kind}:${item.name}`;
        const id = uniqueId();
        await call('/categories', {
          id,
          kind: item.kind,
          name: item.child || item.name,
          icon: item.child ? '' : item.icon,
          parentId: item.child ? ids.get(key) : null,
        });
        if (!item.child) ids.set(key, id);
      }
      onSaved(`已新增 ${missing.length} 個建議分類`);
    } catch (reason) {
      onError(message(reason));
    }
  };
  const rename = async (item: Category) => {
    const next = (
      await askText('分類名稱（所有交易會一起改名）', item.name, '改名')
    )?.trim();
    if (!next || next === item.name) return;
    try {
      await call('/categories/update', { id: item.id, name: next });
      onSaved(`已改名為「${next}」`);
    } catch (reason) {
      onError(message(reason));
    }
  };
  const setIcon = async (item: Category) => {
    const icon = await askText('圖示（一個 emoji，留白清除）', item.icon);
    if (icon === null) return;
    try {
      await call('/categories/update', { id: item.id, icon: icon.trim() });
      onSaved('已更新圖示');
    } catch (reason) {
      onError(message(reason));
    }
  };
  const remove = async (item: Category) => {
    const target = await askText(
      `刪除「${item.path}」。原本的交易要移到哪個分類？（留白＝未分類）`,
      item.parentId ? item.path.split('/')[0] : '',
      '刪除',
      true
    );
    if (target === null) return;
    try {
      await call('/categories/delete', { id: item.id, moveTo: target.trim() });
      onSaved(`已刪除「${item.path}」`);
    } catch (reason) {
      onError(message(reason));
    }
  };
  const actions = (item: Category) => (
    <span className="fin-category-actions">
      <button
        type="button"
        aria-label={`改名 ${item.path}`}
        onClick={() => void rename(item)}
      >
        <Pencil size={13} aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label={`圖示 ${item.path}`}
        onClick={() => void setIcon(item)}
      >
        {item.icon || '☺'}
      </button>
      <button
        type="button"
        className="fin-danger"
        aria-label={`刪除 ${item.path}`}
        onClick={() => void remove(item)}
      >
        <Trash2 size={13} aria-hidden="true" />
      </button>
    </span>
  );
  return (
    <div className="fin-categories">
      <div className="fin-kinds" role="tablist" aria-label="分類類型">
        {(
          [
            ['expense', '支出分類'],
            ['income', '收入分類'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={kind === key}
            onClick={() => setKind(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <form className="fin-quick" aria-label="新增分類" onSubmit={create}>
        <input
          aria-label="新分類名稱"
          placeholder="分類名稱"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <select
          aria-label="上層分類"
          value={parentId}
          onChange={(event) => setParentId(event.target.value)}
        >
          <option value="">（第一層）</option>
          {tree.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} 底下
            </option>
          ))}
        </select>
        <button type="submit" className="fin-primary">
          <Plus size={15} aria-hidden="true" /> 新增分類
        </button>
        <button type="button" onClick={() => void applyTemplate()}>
          套用建議分類
        </button>
      </form>
      {tree.length ? (
        <ul className="fin-category-tree">
          {tree.map((item) => (
            <li key={item.id}>
              <div>
                <span>
                  {item.icon && <span aria-hidden="true">{item.icon} </span>}
                  {item.name}
                </span>
                {actions(item)}
              </div>
              {item.children.length > 0 && (
                <ul>
                  {item.children.map((child) => (
                    <li key={child.id}>
                      <div>
                        <span>
                          {child.icon && (
                            <span aria-hidden="true">{child.icon} </span>
                          )}
                          {child.name}
                        </span>
                        {actions(child)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="fin-empty">
          還沒有分類。記帳時輸入的新分類也會出現在這裡。
        </p>
      )}
      <CategorySuggestions
        overview={overview}
        call={call}
        version={version}
        onSaved={onSaved}
        onError={onError}
      />
      <RulesSection
        overview={overview}
        call={call}
        onSaved={onSaved}
        onError={onError}
      />
      <PayeesSection
        call={call}
        version={version}
        onSaved={onSaved}
        onError={onError}
      />
      <TagsSection
        call={call}
        version={version}
        onSaved={onSaved}
        onError={onError}
      />
    </div>
  );
}
