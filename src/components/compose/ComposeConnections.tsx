import { useState, useCallback } from 'react';
import { Trash2 } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { ComposeConnection, ComposeBlock } from '../../lib/tauri';
import './ComposeConnections.css';

const CONN_COLORS: Record<string, string> = {
    flow: 'var(--accent)',
    related: '#61dafb',
    contains: '#44cc44',
    contradicts: '#ff4444',
};

const CONN_LABELS: Record<string, string> = {
    flow: '→',
    related: '↔',
    contains: '⊂',
    contradicts: '≠',
};

interface ConnectionsOverlayProps {
    connections: ComposeConnection[];
    blocks: ComposeBlock[];
    onDeleteConnection: (id: string) => void;
    onUpdateConnection: (c: ComposeConnection) => void;
}

export function ConnectionsOverlay({
    connections, blocks,
}: ConnectionsOverlayProps) {
    const [hovered, setHovered] = useState<string | null>(null);
    const sorted = blocks.slice().sort((a, b) => a.sort_order - b.sort_order);

    // Get block vertical position (index * estimated block height)
    const getBlockCenter = useCallback((blockId: string) => {
        const idx = sorted.findIndex(b => b.id === blockId);
        if (idx < 0) return { x: 0, y: 0 };
        // Estimate: each block ~80px, header ~30px offset
        const y = 30 + idx * 84 + 42;
        return { x: 0, y };
    }, [sorted]);

    if (connections.length === 0) return null;

    return (
        <div className="compose-connections">
            <svg className="compose-connections__svg" width="24" height="100%">
                <defs>
                    <marker id="arrow-flow" viewBox="0 0 10 10" refX="9" refY="5"
                        markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--accent)" />
                    </marker>
                    <marker id="arrow-related" viewBox="0 0 10 10" refX="9" refY="5"
                        markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 0 L 10 5 L 0 10 z" fill="#61dafb" />
                    </marker>
                    <marker id="arrow-contains" viewBox="0 0 10 10" refX="9" refY="5"
                        markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 0 L 10 5 L 0 10 z" fill="#44cc44" />
                    </marker>
                    <marker id="arrow-contradicts" viewBox="0 0 10 10" refX="9" refY="5"
                        markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 0 L 10 5 L 0 10 z" fill="#ff4444" />
                    </marker>
                </defs>
                {connections.map(conn => {
                    const from = getBlockCenter(conn.from_block_id);
                    const to = getBlockCenter(conn.to_block_id);
                    if (from.y === 0 && to.y === 0) return null;
                    const color = CONN_COLORS[conn.conn_type] || 'var(--accent)';
                    const midX = 12;
                    const cpOffset = Math.abs(to.y - from.y) * 0.3;
                    const d = `M ${midX} ${from.y} C ${midX - 8} ${from.y + cpOffset}, ${midX - 8} ${to.y - cpOffset}, ${midX} ${to.y}`;
                    const isHov = hovered === conn.id;
                    return (
                        <g key={conn.id}
                            onMouseEnter={() => setHovered(conn.id)}
                            onMouseLeave={() => setHovered(null)}
                            style={{ cursor: 'pointer' }}
                        >
                            <path
                                d={d}
                                stroke={color}
                                strokeWidth={isHov ? 3 : 2}
                                fill="none"
                                markerEnd={`url(#arrow-${conn.conn_type})`}
                                opacity={isHov ? 1 : 0.6}
                            />
                            {/* Label at midpoint */}
                            <text
                                x={midX + 4}
                                y={(from.y + to.y) / 2}
                                fill={color}
                                fontSize={isHov ? 11 : 9}
                                fontFamily="Space Grotesk, monospace"
                                fontWeight="800"
                            >
                                {conn.label || CONN_LABELS[conn.conn_type] || '→'}
                            </text>
                        </g>
                    );
                })}
            </svg>
        </div>
    );
}

// ── Connection Creator UI (small panel) ──
interface ConnectionCreatorProps {
    blocks: ComposeBlock[];
    connections: ComposeConnection[];
    onAdd: (fromId: string, toId: string, connType: string, label: string) => void;
    onDelete: (id: string) => void;
    onUpdate: (c: ComposeConnection) => void;
}

export function ConnectionCreator({ blocks, connections, onAdd, onDelete }: ConnectionCreatorProps) {
    const { t } = useI18n();
    const [fromId, setFromId] = useState('');
    const [toId, setToId] = useState('');
    const [connType, setConnType] = useState('flow');
    const [label, setLabel] = useState('');
    const sorted = blocks.slice().sort((a, b) => a.sort_order - b.sort_order);

    const handleAdd = () => {
        if (fromId && toId && fromId !== toId) {
            onAdd(fromId, toId, connType, label);
            setFromId('');
            setToId('');
            setLabel('');
        }
    };

    const blockLabel = (b: ComposeBlock) => {
        let preview: string;
        if (b.block_type === 'image') {
            preview = '🖼 Image';
        } else if (b.block_type === 'separator') {
            preview = '— Divider';
        } else if (b.content.startsWith('file://')) {
            preview = `📎 ${b.block_type}`;
        } else {
            preview = b.content.replace(/\n/g, ' ').slice(0, 30) || b.block_type;
        }
        return `#${sorted.indexOf(b) + 1} ${preview}`;
    };

    return (
        <div className="conn-creator">
            <div className="conn-creator__panel">
                    <div className="conn-creator__form">
                        <select value={fromId} onChange={e => setFromId(e.target.value)}>
                            <option value="">{t('compose.conn.from')}</option>
                            {sorted.map(b => <option key={b.id} value={b.id}>{blockLabel(b)}</option>)}
                        </select>
                        <span className="conn-creator__arrow">→</span>
                        <select value={toId} onChange={e => setToId(e.target.value)}>
                            <option value="">{t('compose.conn.to')}</option>
                            {sorted.map(b => <option key={b.id} value={b.id}>{blockLabel(b)}</option>)}
                        </select>
                    </div>
                    <div className="conn-creator__options">
                        {Object.entries(CONN_LABELS).map(([type, sym]) => (
                            <button
                                key={type}
                                className={connType === type ? 'active' : ''}
                                onClick={() => setConnType(type)}
                                style={{ color: CONN_COLORS[type] }}
                            >
                                {sym} {type}
                            </button>
                        ))}
                    </div>
                    <div className="conn-creator__label-row">
                        <input
                            value={label}
                            onChange={e => setLabel(e.target.value)}
                            placeholder={t('compose.conn.label')}
                        />
                        <button className="conn-creator__add-btn" onClick={handleAdd}>+</button>
                    </div>

                    {connections.length > 0 && (
                        <div className="conn-creator__list">
                            {connections.map(c => {
                                const fromB = sorted.find(b => b.id === c.from_block_id);
                                const toB = sorted.find(b => b.id === c.to_block_id);
                                return (
                                    <div key={c.id} className="conn-creator__item">
                                        <span style={{ color: CONN_COLORS[c.conn_type] }}>
                                            {CONN_LABELS[c.conn_type]}
                                        </span>
                                        <span>#{fromB ? sorted.indexOf(fromB) + 1 : '?'}</span>
                                        <span>→</span>
                                        <span>#{toB ? sorted.indexOf(toB) + 1 : '?'}</span>
                                        {c.label && <span className="conn-creator__item-label">{c.label}</span>}
                                        <button onClick={() => onDelete(c.id)}><Trash2 size={9} /></button>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
        </div>
    );
}
