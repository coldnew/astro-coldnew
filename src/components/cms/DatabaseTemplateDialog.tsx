import { Edit2, FileText, Plus, Star, Trash2, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  DatabaseRowTemplate,
  Property,
  Schema,
  Value,
} from '../../lib/database-model';

export type DatabaseTemplateDialogProps = {
  isOpen: boolean;
  databaseId: string;
  databaseTitle: string;
  schema: Schema;
  onClose: () => void;
  onSave: (templates: DatabaseRowTemplate[]) => Promise<void>;
};

export function DatabaseTemplateDialog({
  isOpen,
  databaseId: _databaseId,
  databaseTitle,
  schema,
  onClose,
  onSave,
}: DatabaseTemplateDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // Mode: list view or editing a single template
  const [mode, setMode] = useState<'list' | 'edit'>('list');
  const [templates, setTemplates] = useState<DatabaseRowTemplate[]>(() =>
    (schema.templates ?? []).map((t) => ({
      ...t,
      properties: t.properties ? { ...t.properties } : {},
    }))
  );
  const [activeTemplate, setActiveTemplate] =
    useState<DatabaseRowTemplate | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Form fields for active template
  const [formName, setFormName] = useState('');
  const [formIcon, setFormIcon] = useState('📄');
  const [formTitlePattern, setFormTitlePattern] = useState('');
  const [formIsDefault, setFormIsDefault] = useState(false);
  const [formProperties, setFormProperties] = useState<Record<string, Value>>(
    {}
  );
  const [formMarkdown, setFormMarkdown] = useState('');

  const wasOpenRef = useRef(false);

  // Sync initial templates on open
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
      if (!wasOpenRef.current) {
        setTemplates(
          (schema.templates ?? []).map((t) => ({
            ...t,
            properties: t.properties ? { ...t.properties } : {},
          }))
        );
        setMode('list');
        setActiveTemplate(null);
        setError('');
        setBusy(false);
      }
      wasOpenRef.current = true;
    } else {
      if (dialog.open) {
        dialog.close();
      }
      wasOpenRef.current = false;
    }
  }, [isOpen, schema.templates]);

  const startCreateTemplate = () => {
    const newTemplate: DatabaseRowTemplate = {
      id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: '',
      icon: '📄',
      templateTitle: '',
      isDefault: templates.length === 0,
      properties: {},
      markdown: '',
    };
    setActiveTemplate(newTemplate);
    setFormName('');
    setFormIcon('📄');
    setFormTitlePattern('');
    setFormIsDefault(templates.length === 0);
    setFormProperties({});
    setFormMarkdown('');
    setError('');
    setMode('edit');
  };

  const startEditTemplate = (tpl: DatabaseRowTemplate) => {
    setActiveTemplate(tpl);
    setFormName(tpl.name);
    setFormIcon(tpl.icon || '📄');
    setFormTitlePattern(tpl.templateTitle || '');
    setFormIsDefault(!!tpl.isDefault);
    setFormProperties(tpl.properties ? { ...tpl.properties } : {});
    setFormMarkdown(tpl.markdown || '');
    setError('');
    setMode('edit');
  };

  const handleSaveActiveTemplate = (e: React.SyntheticEvent) => {
    e.preventDefault();
    const trimmedName = formName.trim();
    if (!trimmedName) {
      setError('範本名稱為必填');
      return;
    }

    if (!activeTemplate) return;

    const updated: DatabaseRowTemplate = {
      ...activeTemplate,
      name: trimmedName,
      icon: formIcon.trim() || '📄',
      templateTitle: formTitlePattern.trim() || undefined,
      isDefault: formIsDefault,
      properties:
        Object.keys(formProperties).length > 0 ? formProperties : undefined,
      markdown: formMarkdown || undefined,
    };

    setTemplates((prev) => {
      let nextList = prev.map((item) =>
        item.id === updated.id ? updated : item
      );
      if (!prev.some((item) => item.id === updated.id)) {
        nextList.push(updated);
      }
      if (updated.isDefault) {
        nextList = nextList.map((item) => ({
          ...item,
          isDefault: item.id === updated.id,
        }));
      }
      return nextList;
    });

    setMode('list');
    setActiveTemplate(null);
    setError('');
  };

  const handleDeleteTemplate = (id: string) => {
    setTemplates((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSetDefault = (id: string) => {
    setTemplates((prev) =>
      prev.map((item) => ({
        ...item,
        isDefault: item.id === id,
      }))
    );
  };

  const handleSaveAll = async () => {
    setBusy(true);
    setError('');
    try {
      await onSave(templates);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  // Computed values cannot be preset; relations point at rows by ID, which
  // a template shared by every new row has no sensible default for.
  const editableProperties = schema.properties.filter(
    (p) => p.type !== 'rollup' && p.type !== 'formula' && p.type !== 'relation'
  );

  const backToList = () => {
    setMode('list');
    setActiveTemplate(null);
    setError('');
  };

  const content = (
    <dialog
      ref={dialogRef}
      className="cms-db-template-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => {
        // Esc while editing one template returns to the list, like its
        // close button, instead of dropping every unsaved change.
        if (mode === 'edit') {
          event.preventDefault();
          backToList();
        }
      }}
    >
      <div className="cms-db-template-header">
        <h2 id={titleId}>
          {mode === 'edit'
            ? activeTemplate &&
              templates.some((t) => t.id === activeTemplate.id)
              ? `編輯列範本：${activeTemplate.name}`
              : '新增列範本'
            : `資料庫列範本 — ${databaseTitle}`}
        </h2>
        <button
          type="button"
          onClick={() => {
            if (mode === 'edit') {
              setMode('list');
              setActiveTemplate(null);
              setError('');
            } else {
              onClose();
            }
          }}
          aria-label="關閉"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="cms-db-template-body">
        {error && (
          <p className="cms-error" role="alert">
            {error}
          </p>
        )}

        {mode === 'list' ? (
          <>
            <div className="cms-db-template-toolbar">
              <span className="cms-db-template-count">
                共 {templates.length} 個範本
              </span>
              <button
                type="button"
                className="cms-db-template-new-btn"
                onClick={startCreateTemplate}
              >
                <Plus size={14} aria-hidden="true" />
                <span>新增範本</span>
              </button>
            </div>

            {templates.length === 0 ? (
              <div className="cms-db-template-empty-box">
                <FileText
                  size={32}
                  className="cms-db-template-empty-icon"
                  aria-hidden="true"
                />
                <p>目前尚無自訂列範本</p>
                <small>
                  新增範本後，點擊「+
                  新增」按鈕下拉選單即可快速套用並自動填入預設屬性與內文骨架。
                </small>
              </div>
            ) : (
              <div className="cms-db-template-list" role="list">
                {templates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="cms-db-template-card"
                    role="listitem"
                  >
                    <div className="cms-db-template-card-main">
                      <span className="cms-db-template-card-icon">
                        {tpl.icon || '📄'}
                      </span>
                      <div className="cms-db-template-card-info">
                        <div className="cms-db-template-card-name-row">
                          <span className="cms-db-template-card-name">
                            {tpl.name}
                          </span>
                          {tpl.isDefault && (
                            <span className="cms-db-template-badge">
                              <Star size={11} aria-hidden="true" /> 預設
                            </span>
                          )}
                        </div>
                        {tpl.templateTitle && (
                          <span className="cms-db-template-card-pattern">
                            標題模式：<code>{tpl.templateTitle}</code>
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="cms-db-template-card-actions">
                      {!tpl.isDefault && (
                        <button
                          type="button"
                          className="cms-db-template-action-btn"
                          title="設為預設範本"
                          onClick={() => handleSetDefault(tpl.id)}
                        >
                          設為預設
                        </button>
                      )}
                      <button
                        type="button"
                        className="cms-db-template-action-btn"
                        title="編輯範本"
                        aria-label={`編輯 ${tpl.name}`}
                        onClick={() => startEditTemplate(tpl)}
                      >
                        <Edit2 size={13} aria-hidden="true" /> 編輯
                      </button>
                      <button
                        type="button"
                        className="cms-db-template-action-btn danger"
                        title="刪除範本"
                        aria-label={`刪除 ${tpl.name}`}
                        onClick={() => handleDeleteTemplate(tpl.id)}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="cms-db-template-footer">
              <button
                type="button"
                className="cms-db-template-cancel-btn"
                onClick={onClose}
              >
                取消
              </button>
              <button
                type="button"
                className="cms-db-template-save-btn"
                disabled={busy}
                onClick={handleSaveAll}
              >
                {busy ? '儲存中…' : '儲存變更'}
              </button>
            </div>
          </>
        ) : (
          <form
            onSubmit={handleSaveActiveTemplate}
            className="cms-db-template-form"
          >
            <div className="cms-db-template-form-row">
              <label className="cms-db-template-field-label">
                圖示
                <input
                  type="text"
                  className="cms-db-template-icon-input"
                  value={formIcon}
                  // Room for emoji made of several code points (👨‍💻).
                  maxLength={16}
                  onChange={(e) => setFormIcon(e.target.value)}
                />
              </label>
              <label className="cms-db-template-field-label flex-1">
                範本名稱 <span className="cms-db-required">*</span>
                <input
                  type="text"
                  className="cms-db-template-text-input"
                  placeholder="例如：問題回報、會議紀錄、規格書"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  required
                />
              </label>
            </div>

            <label className="cms-db-template-field-label">
              動態標題模式
              <input
                type="text"
                className="cms-db-template-text-input"
                placeholder="例如：[問題] {date} - 或 會議紀錄 ({date})"
                value={formTitlePattern}
                onChange={(e) => setFormTitlePattern(e.target.value)}
              />
              <span className="cms-db-template-hint">
                新列建立時自動將 <code>{'{date}'}</code>{' '}
                替換為當日日期（YYYY-MM-DD）。若留空則為預設未命名。
              </span>
            </label>

            <label className="cms-db-template-checkbox-label">
              <input
                type="checkbox"
                checked={formIsDefault}
                onChange={(e) => setFormIsDefault(e.target.checked)}
              />
              <span>設為預設範本（點擊「+ 新增」按鈕時優先採用）</span>
            </label>

            {editableProperties.length > 0 && (
              <div className="cms-db-template-properties-section">
                <span className="cms-db-template-section-label">
                  預設屬性值
                </span>
                <div className="cms-db-template-props-grid">
                  {editableProperties.map((prop) => (
                    <label
                      key={prop.name}
                      className="cms-db-template-prop-item"
                      htmlFor={`${titleId}-${prop.name}`}
                    >
                      <span className="cms-db-template-prop-name">
                        {prop.name}
                      </span>
                      <TemplateValueInput
                        id={`${titleId}-${prop.name}`}
                        property={prop}
                        value={formProperties[prop.name]}
                        onChange={(val) =>
                          setFormProperties((prev) => {
                            const next = { ...prev };
                            if (val === '' || val === false) {
                              delete next[prop.name];
                            } else {
                              next[prop.name] = val;
                            }
                            return next;
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}

            <label className="cms-db-template-field-label">
              正文 Markdown 骨架
              <textarea
                className="cms-db-template-textarea"
                rows={5}
                placeholder="## 背景&#10;&#10;## 重現步驟&#10;&#10;## 預期行為"
                value={formMarkdown}
                onChange={(e) => setFormMarkdown(e.target.value)}
              />
              <span className="cms-db-template-hint">
                支援 Markdown 格式與{' '}
                <code>{'<TemplateValue name="date" />'}</code> 動態日期變數。
              </span>
            </label>

            <div className="cms-db-template-form-actions">
              <button
                type="button"
                className="cms-db-template-cancel-btn"
                onClick={() => {
                  setMode('list');
                  setActiveTemplate(null);
                  setError('');
                }}
              >
                返回列表
              </button>
              <button type="submit" className="cms-db-template-save-btn">
                確認範本內容
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );

  return typeof document !== 'undefined'
    ? createPortal(content, document.body)
    : content;
}

/** A template's preset value, edited with the control that fits its type. */
export function TemplateValueInput({
  id,
  property,
  value,
  onChange,
}: {
  id?: string;
  property: Property;
  value: Value | undefined;
  onChange: (value: Value) => void;
}) {
  const text = Array.isArray(value) ? value.join(', ') : String(value ?? '');
  if (property.type === 'checkbox')
    return (
      <input
        id={id}
        type="checkbox"
        className="cms-db-template-prop-input"
        checked={value === true}
        onChange={(e) => onChange(e.target.checked)}
      />
    );
  if (property.type === 'select' || property.type === 'status') {
    const options = property.options ?? [];
    return (
      <select
        id={id}
        className="cms-db-template-prop-input"
        value={text}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">（不預設）</option>
        {text && !options.includes(text) && (
          <option value={text}>{text}</option>
        )}
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  }
  const type =
    property.type === 'number'
      ? 'number'
      : property.type === 'date'
        ? 'date'
        : property.type === 'url'
          ? 'url'
          : property.type === 'email'
            ? 'email'
            : 'text';
  return (
    <input
      type={type}
      id={id}
      className="cms-db-template-prop-input"
      placeholder={
        property.type === 'multi_select'
          ? '以逗號分隔多個值'
          : `預設 ${property.name}`
      }
      value={text}
      // Multi-select text stays as typed; the server splits it on commas.
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
