import { autocompletion, snippetCompletion } from '@codemirror/autocomplete';
import {
  indentWithTab,
  isolateHistory,
  redo,
  undo,
} from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { markdown } from '@codemirror/lang-markdown';
import { syntaxTree } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { type Diagnostic, linter, lintGutter } from '@codemirror/lint';
import { openSearchPanel } from '@codemirror/search';
import {
  Compartment,
  EditorSelection,
  EditorState,
  type Extension,
  Transaction,
} from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import { parseKnowledge } from '../../lib/knowledge-syntax';
import { COMPONENTS } from './component-registry';
import { noteTextChanges } from './note-auto-merge';
import { refreshedOffset } from './refresh-position';
import { registerSourceEditor, type SourceEditorHandle } from './source-editor';

const completions = [
  ...COMPONENTS.map((spec) =>
    snippetCompletion(spec.snippet, {
      label: spec.name,
      type: 'class',
      detail: spec.slash.description,
    })
  ),
  snippetCompletion('<FinanceView />', {
    label: 'FinanceView',
    type: 'class',
    detail: '私人收支圖表與股票觀察清單',
  }),
  snippetCompletion(
    // biome-ignore lint/suspicious/noTemplateCurlyInString: CodeMirror placeholders.
    '<VideoEmbed url="${https://www.youtube.com/watch?v=NWnbgwFU1Xg}" title="${影片標題}" />',
    { label: 'VideoEmbed', type: 'class', detail: '響應式 YouTube 影片' }
  ),
  snippetCompletion(
    // biome-ignore lint/suspicious/noTemplateCurlyInString: CodeMirror snippet placeholders are literal syntax.
    '<ImageGrid columns="2">\n  <ImageGridItem title="${左圖標題}">\n\n![${左圖說明}](${左圖網址})\n\n  </ImageGridItem>\n  <ImageGridItem title="${右圖標題}">\n\n![${右圖說明}](${右圖網址})\n\n  </ImageGridItem>\n</ImageGrid>',
    { label: 'ImageGrid', type: 'class', detail: '可在手機堆疊的圖片並排' }
  ),
  snippetCompletion(
    // biome-ignore lint/suspicious/noTemplateCurlyInString: CodeMirror snippet placeholders are literal syntax.
    '<CodeBlockTabs defaultValue="${optimal}">\n  <CodeBlockTabsList>\n    <CodeBlockTabsTrigger value="${optimal}">最佳解 (Optimal)</CodeBlockTabsTrigger>\n    <CodeBlockTabsTrigger value="${alternative}">其他解法 (Alternative)</CodeBlockTabsTrigger>\n  </CodeBlockTabsList>\n  <CodeBlockTab value="${optimal}">\n\n```cpp\n// 最佳解法\n```\n\n  </CodeBlockTab>\n  <CodeBlockTab value="${alternative}">\n\n```python\n# 其他解法\n```\n\n  </CodeBlockTab>\n</CodeBlockTabs>',
    {
      label: 'CodeBlockTabs',
      type: 'class',
      detail: '多語言或多解法程式碼切換分頁',
    }
  ),
  snippetCompletion('<TestCaseRunner />', {
    label: 'TestCaseRunner',
    type: 'class',
    detail: 'LeetCode 離線測試案例驗證與比對工具',
  }),
  snippetCompletion('<LeetCodeStats database="" />', {
    label: 'LeetCodeStats',
    type: 'class',
    detail: 'LeetCode 刷題統計與進度看板',
  }),
  snippetCompletion(
    // biome-ignore lint/suspicious/noTemplateCurlyInString: CodeMirror snippet placeholders are literal syntax.
    '<Callout type="${info}" title="${標題}">\n\n${內容}\n\n</Callout>',
    { label: 'Callout', type: 'class', detail: '提示區塊' }
  ),
  snippetCompletion(
    // biome-ignore lint/suspicious/noTemplateCurlyInString: CodeMirror snippet placeholders are literal syntax.
    '<Tabs>\n  <Tab label="${標籤}">\n\n${內容}\n\n  </Tab>\n</Tabs>',
    { label: 'Tabs', type: 'class', detail: '分頁內容' }
  ),
  snippetCompletion(
    // biome-ignore lint/suspicious/noTemplateCurlyInString: CodeMirror snippet placeholders are literal syntax.
    '<Cards>\n  <Card title="${標題}" href="${網址}" />\n</Cards>',
    { label: 'Cards', type: 'class', detail: '卡片群組' }
  ),
  snippetCompletion(
    // biome-ignore lint/suspicious/noTemplateCurlyInString: CodeMirror snippet placeholders are literal syntax.
    '<NoteImage src="${圖片網址}" alt="${說明}" />',
    {
      label: 'NoteImage',
      type: 'class',
      detail: '圖片',
    }
  ),
  snippetCompletion(
    // biome-ignore lint/suspicious/noTemplateCurlyInString: CodeMirror snippet placeholders are literal syntax.
    '<details>\n<summary>${標題}</summary>\n\n${內容}\n\n</details>',
    { label: 'details', type: 'class', detail: '可收合內容' }
  ),
];
const theme = EditorView.theme({
  '&': {
    height: '100%',
    fontSize: '14px',
    backgroundColor: '#fff',
    color: '#37352f',
  },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: "'SFMono-Regular', Consolas, monospace",
    lineHeight: '1.75',
  },
  '.cm-content': {
    padding: '20px 0',
    minHeight: '100%',
    caretColor: '#37352f',
  },
  '.cm-line': { padding: '0 16px' },
  '.cm-gutters': {
    backgroundColor: '#fafaf9',
    color: '#a19e98',
    borderRight: '1px solid #efeeeb',
  },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: '#f6f5f2' },
  '&.cm-focused': { outline: 'none' },
  '.cm-panels': { backgroundColor: '#f7f7f5', color: '#37352f' },
  '.cm-search': { padding: '8px' },
  '.cm-search input': { maxWidth: 'min(180px, 40vw)' },
});

export const MdxSourceEditor = forwardRef<
  SourceEditorHandle,
  {
    value: string;
    readOnly?: boolean;
    format: 'md' | 'mdx';
    onChange: (value: string) => void;
    onSave: () => void;
    /** Pages offered after typing `[[`; inserts `[title](page:id)`. */
    pageLinks?: {
      id: string;
      title: string;
      detail?: string;
      boost?: number;
    }[];
  }
>(
  (
    { value, readOnly = false, format, onChange, onSave, pageLinks = [] },
    ref
  ) => {
    const host = useRef<HTMLDivElement>(null);
    const canvas = useRef<HTMLDivElement>(null);
    const view = useRef<EditorView | null>(null);
    const callbacks = useRef({ onChange, onSave, format, pageLinks });
    callbacks.current = { onChange, onSave, format, pageLinks };
    const initial = useRef(value);
    // Texts this editor reported via onChange that React may still render later.
    const emitted = useRef<string[]>([]);
    const applyingExternal = useRef(false);
    const lineEnding = useRef(value.includes('\r\n') ? '\r\n' : '\n');
    const sourceText = useCallback(
      (state: EditorState) =>
        state.doc.toString().replace(/\n/g, lineEnding.current),
      []
    );
    const sourceOffset = useCallback(
      (state: EditorState, position: number) =>
        position +
        (lineEnding.current === '\r\n'
          ? state.doc.lineAt(position).number - 1
          : 0),
      []
    );
    const initialReadOnly = useRef(readOnly);
    const extensions = useRef<Extension[]>([]);
    const editable = useRef(new Compartment());
    const handle = useRef<SourceEditorHandle>({
      type: 'mdx',
      captureView() {
        const editor = view.current;
        if (!editor) return;
        return {
          value: sourceText(editor.state),
          ranges: editor.state.selection.ranges.map(({ anchor, head }) => ({
            anchor: sourceOffset(editor.state, anchor),
            head: sourceOffset(editor.state, head),
          })),
          mainIndex: editor.state.selection.mainIndex,
          focused: editor.hasFocus,
          caretTop: editor.hasFocus
            ? editor.coordsAtPos(editor.state.selection.main.head)?.top
            : undefined,
          scrollTop: editor.scrollDOM.scrollTop,
          scrollLeft: editor.scrollDOM.scrollLeft,
        };
      },
      restoreView(snapshot) {
        const editor = view.current;
        if (!editor) return;
        const current = sourceText(editor.state);
        const offset = (value: number) =>
          current
            .slice(0, refreshedOffset(snapshot.value, current, value))
            .replace(/\r\n/g, '\n').length;
        editor.dispatch({
          selection: EditorSelection.create(
            snapshot.ranges.map(({ anchor, head }) =>
              EditorSelection.range(offset(anchor), offset(head))
            ),
            snapshot.mainIndex
          ),
        });
        if (snapshot.focused) editor.contentDOM.focus({ preventScroll: true });
        editor.scrollDOM.scrollTop = snapshot.scrollTop;
        editor.scrollDOM.scrollLeft = snapshot.scrollLeft;
        if (snapshot.caretTop !== undefined) {
          const top = editor.coordsAtPos(editor.state.selection.main.head)?.top;
          if (top !== undefined)
            editor.scrollDOM.scrollTop += top - snapshot.caretTop;
        }
      },
      get value() {
        return view.current ? sourceText(view.current.state) : '';
      },
      get selectionStart() {
        return view.current
          ? sourceOffset(
              view.current.state,
              view.current.state.selection.main.from
            )
          : 0;
      },
      get selectionEnd() {
        return view.current
          ? sourceOffset(
              view.current.state,
              view.current.state.selection.main.to
            )
          : 0;
      },
      get readOnly() {
        return view.current?.state.readOnly ?? true;
      },
      get disabled() {
        return this.readOnly;
      },
      get isConnected() {
        return Boolean(view.current?.dom.isConnected);
      },
      focus() {
        view.current?.focus();
      },
      select() {
        this.setSelectionRange(0, this.value.length);
      },
      setSelectionRange(start, end) {
        const editor = view.current;
        if (!editor) return;
        const size = editor.state.doc.length;
        start = this.value.slice(0, start).replace(/\r\n/g, '\n').length;
        end = this.value.slice(0, end).replace(/\r\n/g, '\n').length;
        editor.dispatch({
          selection: EditorSelection.range(
            Math.min(start, size),
            Math.min(end, size)
          ),
          scrollIntoView: true,
        });
        editor.requestMeasure();
      },
      replace(from, to, text, anchor = from + text.length, head = anchor) {
        const editor = view.current;
        if (!editor || editor.state.readOnly) return;
        editor.dispatch({
          changes: {
            from: this.value.slice(0, from).replace(/\r\n/g, '\n').length,
            to: this.value.slice(0, to).replace(/\r\n/g, '\n').length,
            insert: text.replace(/\r\n/g, '\n'),
          },
          selection: EditorSelection.range(
            (this.value.slice(0, from) + text + this.value.slice(to))
              .slice(0, anchor)
              .replace(/\r\n/g, '\n').length,
            (this.value.slice(0, from) + text + this.value.slice(to))
              .slice(0, head)
              .replace(/\r\n/g, '\n').length
          ),
          scrollIntoView: true,
          annotations: isolateHistory.of('full'),
        });
      },
    });
    useImperativeHandle(ref, () => handle.current, []);
    useEffect(() => {
      if (!host.current || !canvas.current) return;
      extensions.current = [
        basicSetup,
        theme,
        EditorView.lineWrapping,
        markdown({
          codeLanguages: languages,
          htmlTagLanguage: javascript({ jsx: true }),
        }),
        editable.current.of(EditorState.readOnly.of(initialReadOnly.current)),
        EditorView.contentAttributes.of({
          'aria-label': 'MDX 原始碼',
          'aria-multiline': 'true',
          spellcheck: 'false',
        }),
        keymap.of([
          {
            key: 'Mod-s',
            run: () => {
              callbacks.current.onSave();
              return true;
            },
          },
          indentWithTab,
        ]),
        autocompletion({
          override: [
            (context) => {
              const word = context.matchBefore(/<?[A-Za-z][\w.]*$/);
              if (!word || (!context.explicit && !word.text.startsWith('<')))
                return null;
              return {
                from: word.from,
                options: completions.map((option) => ({
                  ...option,
                  label: word.text.startsWith('<')
                    ? `<${option.label}`
                    : option.label,
                })),
              };
            },
            (context) => {
              const typed = context.matchBefore(
                /(?:\[\[|【【)[^\]】\n]{0,80}$/
              );
              if (!typed) return null;
              // Brackets inside code stay literal.
              for (
                let node: ReturnType<
                  ReturnType<typeof syntaxTree>['resolveInner']
                > | null = syntaxTree(context.state).resolveInner(
                  context.pos,
                  -1
                );
                node;
                node = node.parent
              )
                if (/Code|CodeText|CodeBlock/.test(node.name)) return null;
              return {
                from: typed.from,
                options: callbacks.current.pageLinks.map((page) => {
                  const title =
                    page.title.replace(/[[\]]/g, '') || '未命名筆記';
                  return {
                    label: `${typed.text.slice(0, 2)}${title}`,
                    displayLabel: title,
                    detail: page.detail,
                    boost: page.boost,
                    type: 'text',
                    apply: (
                      editor: EditorView,
                      _completion: unknown,
                      from: number,
                      to: number
                    ) => {
                      const insert = `[${title}](page:${page.id})`;
                      // Bracket auto-closing may have added `]]` after the caret.
                      const closing = editor.state.sliceDoc(to, to + 2);
                      const end =
                        closing === ']]' || closing === '】】' ? to + 2 : to;
                      editor.dispatch({
                        changes: { from, to: end, insert },
                        selection: { anchor: from + insert.length },
                      });
                    },
                  };
                }),
              };
            },
          ],
        }),
        lintGutter(),
        linter(
          (editor) => {
            try {
              parseKnowledge(
                editor.state.doc.toString(),
                callbacks.current.format
              );
              return [];
            } catch (error) {
              const problem = error as {
                line?: number;
                column?: number;
                message?: string;
              };
              const line = editor.state.doc.line(
                Math.min(Math.max(problem.line || 1, 1), editor.state.doc.lines)
              );
              const from = Math.min(
                line.to,
                line.from + Math.max(0, (problem.column || 1) - 1)
              );
              return [
                {
                  from,
                  to: Math.min(from + 1, editor.state.doc.length),
                  severity: 'error',
                  message: problem.message || 'MDX 語法錯誤',
                },
              ] satisfies Diagnostic[];
            }
          },
          { delay: 650 }
        ),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !applyingExternal.current) {
            const text = sourceText(update.state);
            emitted.current = [...emitted.current.slice(-49), text];
            callbacks.current.onChange(text);
          }
          if (update.docChanged || update.selectionSet) {
            if (host.current) {
              host.current.dataset.selectionStart = String(
                sourceOffset(update.state, update.state.selection.main.from)
              );
              host.current.dataset.documentLength = String(
                sourceText(update.state).length
              );
            }
            document.dispatchEvent(new Event('mdx-selectionchange'));
          }
        }),
        EditorView.domEventHandlers({
          keydown: (event) => {
            event.stopPropagation();
            return false;
          },
        }),
      ];
      const editor = new EditorView({
        parent: canvas.current,
        state: EditorState.create({
          doc: initial.current,
          extensions: extensions.current,
        }),
      });
      view.current = editor;
      host.current.dataset.documentLength = String(
        sourceText(editor.state).length
      );
      const unregister = registerSourceEditor(host.current, handle.current);
      return () => {
        unregister();
        editor.destroy();
        view.current = null;
      };
    }, [sourceText, sourceOffset]);
    useEffect(() => {
      const editor = view.current;
      const current = editor ? sourceText(editor.state) : value;
      if (current === value) emitted.current = [];
      // An older text we emitted ourselves is a late render, not new content;
      // resetting here would drop newer keystrokes and move the caret to 0.
      else if (emitted.current.includes(value)) return;
      if (editor && current !== value) {
        emitted.current = [];
        lineEnding.current = value.includes('\r\n') ? '\r\n' : '\n';
        // Page switches remount this component. Within a page, map local undo
        // through remote changes without making those changes undoable locally.
        applyingExternal.current = true;
        try {
          editor.dispatch({
            changes: noteTextChanges(
              editor.state.doc.toString(),
              value.replace(/\r\n/g, '\n')
            ),
            annotations: Transaction.addToHistory.of(false),
            effects: editable.current.reconfigure(
              EditorState.readOnly.of(readOnly)
            ),
          });
        } finally {
          applyingExternal.current = false;
        }
        if (host.current)
          host.current.dataset.documentLength = String(value.length);
      }
    }, [value, readOnly, sourceText]);
    useEffect(() => {
      view.current?.dispatch({
        effects: editable.current.reconfigure(
          EditorState.readOnly.of(readOnly)
        ),
      });
    }, [readOnly]);
    return (
      <div className="cms-mdx-source" ref={host}>
        <div className="cms-mdx-toolbar" role="group" aria-label="MDX 編輯工具">
          <strong>MDX</strong>
          <button
            type="button"
            onClick={() => view.current && openSearchPanel(view.current)}
          >
            搜尋／取代
          </button>
          <button
            type="button"
            disabled={readOnly}
            onClick={() => view.current && undo(view.current)}
          >
            復原
          </button>
          <button
            type="button"
            disabled={readOnly}
            onClick={() => view.current && redo(view.current)}
          >
            重做
          </button>
          <span>Tab 縮排 · Ctrl／⌘ Space 補全</span>
        </div>
        <div className="cms-codemirror" ref={canvas} />
      </div>
    );
  }
);
