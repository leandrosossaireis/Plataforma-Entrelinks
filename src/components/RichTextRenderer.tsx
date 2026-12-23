import React from 'react';

interface RichTextRendererProps {
  content: string;
}

function renderInline(text: string): React.ReactNode[] {
  // Processa **negrito**, *itálico*, `código` e [link](url)
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-slate-100">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic text-slate-200">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-xs text-cyan-300 border border-slate-700/70"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={idx}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-cyan-400 underline underline-offset-2 hover:text-cyan-300"
        >
          {linkMatch[1]}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const RichTextRenderer: React.FC<RichTextRendererProps> = ({ content }) => {
  if (!content.trim()) return null;

  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const elements: React.ReactNode[] = [];
  let listBuffer: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listBuffer.length > 0) {
      elements.push(
        <ul key={`${keyPrefix}-ul`} className="my-3 space-y-2 pl-5 list-disc text-slate-300">
          {listBuffer.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
      listBuffer = [];
    }
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();

    if (line.startsWith('- ') || line.startsWith('* ')) {
      listBuffer.push(line.slice(2));
      return;
    }

    flushList(`l-${index}`);

    if (!line) {
      return;
    }

    if (line.startsWith('### ')) {
      elements.push(
        <h4 key={index} className="mt-5 mb-2 text-base font-semibold text-slate-100">
          {renderInline(line.slice(4))}
        </h4>
      );
    } else if (line.startsWith('## ')) {
      elements.push(
        <h3 key={index} className="mt-6 mb-2.5 text-lg font-bold text-white tracking-tight">
          {renderInline(line.slice(3))}
        </h3>
      );
    } else if (line.startsWith('# ')) {
      elements.push(
        <h2 key={index} className="mt-6 mb-3 text-xl font-bold text-white tracking-tight">
          {renderInline(line.slice(2))}
        </h2>
      );
    } else if (line.startsWith('> ')) {
      elements.push(
        <blockquote
          key={index}
          className="my-4 border-l-2 border-cyan-500 bg-cyan-950/20 px-4 py-3 text-sm text-cyan-100/90 rounded-r-lg"
        >
          {renderInline(line.slice(2))}
        </blockquote>
      );
    } else {
      elements.push(
        <p key={index} className="my-2.5 leading-relaxed text-slate-300">
          {renderInline(line)}
        </p>
      );
    }
  });

  flushList('final');

  return <div className="text-sm sm:text-base">{elements}</div>;
};
