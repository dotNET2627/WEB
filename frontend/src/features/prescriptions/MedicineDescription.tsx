"use client";

import { useEffect, useRef } from "react";
import { Bold, Italic, Underline, List, ListOrdered, Quote, Undo2, Redo2, RemoveFormatting, Heading2, AlignLeft, AlignCenter, AlignRight } from "lucide-react";

const tools = [
  [Bold, "In đậm", "bold"], [Italic, "In nghiêng", "italic"], [Underline, "Gạch chân", "underline"],
  [Heading2, "Tiêu đề", "formatBlock", "h2"], [ListOrdered, "Danh sách đánh số", "insertOrderedList"],
  [List, "Danh sách gạch đầu dòng", "insertUnorderedList"], [Quote, "Trích dẫn", "formatBlock", "blockquote"],
  [AlignLeft, "Căn trái", "justifyLeft"], [AlignCenter, "Căn giữa", "justifyCenter"], [AlignRight, "Căn phải", "justifyRight"],
  [RemoveFormatting, "Xóa định dạng", "removeFormat"], [Undo2, "Hoàn tác", "undo"], [Redo2, "Làm lại", "redo"],
] as const;

const allowed = new Set(["div", "br", "p", "b", "i", "strong", "em", "u", "ol", "ul", "li", "blockquote", "h2", "span"]);

// Rebuild the formatting we support, without loading embedded content or copying attributes.
function cleanContent(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const fragment = document.createDocumentFragment();
  function copy(source: Node, target: Node, depth: number) {
    if (depth > 60) return;
    for (const node of source.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        target.appendChild(document.createTextNode(node.textContent ?? ""));
      } else if (node instanceof HTMLElement && allowed.has(node.localName)) {
        const element = document.createElement(node.localName);
        const align = node.style.textAlign || node.getAttribute("align");
        if (align && ["left", "center", "right"].includes(align)) element.style.textAlign = align;
        target.appendChild(element);
        copy(node, element, depth + 1);
      }
    }
  }
  copy(template.content, fragment, 0);
  return fragment;
}

export function MedicineDescription({ initial, readOnly }: { initial: string; readOnly: boolean }) {
  const editor = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editor.current && input.current) {
      editor.current.replaceChildren(cleanContent(initial));
      input.current.value = editor.current.innerHTML;
    }
  }, [initial]);

  function sync() {
    if (!input.current || !editor.current) return;
    const container = document.createElement("div");
    container.append(cleanContent(editor.current.innerHTML));
    input.current.value = container.innerHTML;
  }

  return (
    <div>
      <span id="medicine-description" className="text-sm font-medium">Mô tả</span>
      <input ref={input} type="hidden" name="descriptionHtml" />
      <div className="mt-1 overflow-hidden rounded-lg border border-slate-300 focus-within:ring-2 focus-within:ring-teal-600">
        {!readOnly && <div role="group" aria-label="Định dạng mô tả" className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50 p-1.5">
          {tools.map(([Icon, label, command, value]) => (
            <button type="button" key={label} title={label} aria-label={label}
              className="rounded p-1.5 text-slate-700 hover:bg-teal-100 hover:text-teal-900"
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                editor.current?.focus();
                document.execCommand(command, false, value);
                sync();
              }}><Icon className="size-4" /></button>
          ))}
        </div>}
        <div ref={editor} role="textbox" tabIndex={0} aria-multiline="true" aria-labelledby="medicine-description"
          aria-readonly={readOnly} contentEditable={!readOnly} onInput={sync} onDrop={e => e.preventDefault()}
          onPaste={e => {
            e.preventDefault();
            if (!readOnly) document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
          }}
          className="min-h-36 p-3 text-sm break-words outline-none [&_ol]:list-decimal [&_ul]:list-disc [&_ol]:pl-6 [&_ul]:pl-6 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_h2]:text-lg [&_h2]:font-semibold" />
      </div>
    </div>
  );
}
