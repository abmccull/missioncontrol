import { parseInline } from '../lib/markdown'

function Inline({ text }) {
  const nodes = parseInline(text)
  return nodes.map((node, idx) => {
    switch (node.type) {
      case 'text':
        return <span key={idx}>{node.value}</span>
      case 'bold':
        return <strong key={idx} className="font-semibold text-white">{node.value}</strong>
      case 'italic':
        return <em key={idx} className="italic">{node.value}</em>
      case 'code':
        return (
          <code key={idx} className="bg-[#242b3d] px-1.5 py-0.5 rounded text-xs font-mono text-cyan-400">
            {node.value}
          </code>
        )
      case 'link':
        return (
          <a
            key={idx}
            href={node.href}
            className="text-blue-400 hover:underline"
            target="_blank"
            rel="noopener noreferrer"
          >
            {node.value}
          </a>
        )
      default:
        return null
    }
  })
}

export default function Markdown({ text, compact = false }) {
  if (!text) return null

  const lines = text.split('\n')
  const elements = []
  let listItems = []

  const flushList = () => {
    if (listItems.length === 0) return
    elements.push(
      <ul key={`list-${elements.length}`} className={`list-disc list-inside space-y-1 ${compact ? 'my-1' : 'my-2'}`}>
        {listItems.map((item, idx) => (
          <li key={idx} className={compact ? 'text-xs text-gray-300' : 'text-gray-300'}>
            <Inline text={item} />
          </li>
        ))}
      </ul>
    )
    listItems = []
  }

  lines.forEach((line, idx) => {
    const trimmed = line.trim()

    if (trimmed.startsWith('### ')) {
      flushList()
      elements.push(
        <h4 key={idx} className="text-sm font-semibold text-white mt-4 mb-2">
          <Inline text={trimmed.slice(4)} />
        </h4>
      )
    } else if (trimmed.startsWith('## ')) {
      flushList()
      elements.push(
        <h3 key={idx} className={`${compact ? 'text-sm mt-3 mb-1' : 'text-base mt-4 mb-2'} font-semibold text-white`}>
          <Inline text={trimmed.slice(3)} />
        </h3>
      )
    } else if (trimmed.startsWith('# ')) {
      flushList()
      elements.push(
        <h2 key={idx} className="text-lg font-bold text-white mt-4 mb-2">
          <Inline text={trimmed.slice(2)} />
        </h2>
      )
    } else if (trimmed.startsWith('- [ ] ') || trimmed.startsWith('- [x] ')) {
      flushList()
      const checked = trimmed.startsWith('- [x] ')
      elements.push(
        <div key={idx} className="flex items-start gap-2 my-1">
          <span className={`mt-0.5 ${checked ? 'text-green-400' : 'text-gray-500'}`} aria-hidden="true">
            {checked ? '✓' : '○'}
          </span>
          <span className={checked ? 'text-gray-500 line-through' : 'text-gray-300'}>
            <Inline text={trimmed.slice(6)} />
          </span>
        </div>
      )
    } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      listItems.push(trimmed.slice(2))
    } else if (trimmed === '') {
      flushList()
      elements.push(<div key={idx} className={compact ? 'h-1' : 'h-2'} />)
    } else {
      flushList()
      elements.push(
        <p key={idx} className={`${compact ? 'text-xs my-0.5' : 'text-sm my-1'} text-gray-300 leading-relaxed`}>
          <Inline text={trimmed} />
        </p>
      )
    }
  })

  flushList()
  return elements
}
