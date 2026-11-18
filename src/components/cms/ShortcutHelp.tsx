import { Keyboard, X } from 'lucide-react';
import { useEffect, useRef } from 'react';

const MAC =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = MAC ? '⌘' : 'Ctrl';
const ALT = MAC ? '⌥' : 'Alt';
const SHIFT = MAC ? '⇧' : 'Shift';

/** Every shortcut the notes app has, grouped like Notion's help. */
export const SHORTCUTS: [string, [string, string][]][] = [
  [
    '一般',
    [
      [`${MOD} K`, '快速搜尋與動作（輸入 > 只看動作）'],
      [`${MOD} ${SHIFT} D`, '今天的每日筆記'],
      [`${MOD} ${ALT} N`, '快速記錄到收件匣'],
      [`${MOD} S`, '立即儲存'],
      [`${MOD} ?`, '這份快捷鍵說明'],
    ],
  ],
  [
    '✦ AI',
    [
      [`${MOD} J`, '行內 AI：選取文字、目前區塊或空行'],
      ['空白鍵（空行行首）', '行內 AI（可在設定 › AI 關閉）'],
      ['/ai', '從指令選單開啟行內 AI'],
      ['Esc', '捨棄 AI 預覽，筆記不變'],
    ],
  ],
  [
    '頁面',
    [
      [`${MOD} F`, '在此頁尋找'],
      [`${MOD} ${SHIFT} H`, '尋找並取代'],
      [`${MOD} 點擊連結`, '開啟連結的頁面'],
      [`${ALT} 點擊連結`, '在側邊預覽連結的頁面'],
    ],
  ],
  [
    '輸入',
    [
      ['/', '插入區塊或指令'],
      ['[[ 或 【【', '連結到頁面'],
      ['@', '提及日期或頁面'],
      [':名稱', '插入 emoji'],
      ['# 、- 、1. 、[] 、> ', '轉成標題、清單、待辦、引言'],
    ],
  ],
  [
    '文字格式',
    [
      [`${MOD} B`, '粗體'],
      [`${MOD} I`, '斜體'],
      [`${MOD} U`, '底線'],
      [`${MOD} ${SHIFT} S`, '刪除線'],
      [`${MOD} E`, '行內程式碼'],
      [`${MOD} K（選取文字時）`, '連結'],
    ],
  ],
  [
    '區塊',
    [
      [`${MOD} /`, '轉換成…'],
      [`${MOD} D`, '複製區塊'],
      [`${MOD} ${SHIFT} ↑／↓`, '上移／下移區塊'],
      ['拖曳 ⋮⋮', '移動區塊；Shift 點擊可多選'],
    ],
  ],
];

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="cms-shortcut-help"
      aria-label="鍵盤快捷鍵"
      onClose={onClose}
      onCancel={onClose}
    >
      <header>
        <Keyboard size={18} aria-hidden="true" />
        <strong>鍵盤快捷鍵</strong>
        <button type="button" aria-label="關閉" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      <div className="cms-shortcut-groups">
        {SHORTCUTS.map(([group, items]) => (
          <section key={group} aria-label={group}>
            <h3>{group}</h3>
            <dl>
              {items.map(([keys, label]) => (
                <div key={keys}>
                  <dt>
                    <kbd>{keys}</kbd>
                  </dt>
                  <dd>{label}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </dialog>
  );
}
