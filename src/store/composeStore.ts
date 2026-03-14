import { create } from 'zustand';
import {
    listComposeDocuments, createComposeDocument, getComposeDocument,
    updateComposeDocument, deleteComposeDocument as apiDeleteDoc,
    addComposeBlock as apiAddBlock, getComposeBlocks, updateComposeBlock as apiUpdateBlock,
    deleteComposeBlock as apiDeleteBlock,
    addComposeConnection as apiAddConn, getComposeConnections, updateComposeConnection as apiUpdateConn,
    deleteComposeConnection as apiDeleteConn,
    type ComposeBlock, type ComposeConnection, type ComposeDocument,
} from '../lib/tauri';

export type { ComposeBlock, ComposeConnection, ComposeDocument };

interface ComposeState {
    documents: ComposeDocument[];
    activeDocument: ComposeDocument | null;
    blocks: ComposeBlock[];
    connections: ComposeConnection[];
    fetchDocuments: () => Promise<void>;
    createDocument: (title: string) => Promise<ComposeDocument>;
    openDocument: (id: string) => Promise<void>;
    closeDocument: () => void;
    deleteDocument: (id: string) => Promise<void>;
    updateDocumentTitle: (id: string, title: string) => Promise<void>;
    addBlock: (block: Partial<ComposeBlock>) => Promise<ComposeBlock>;
    updateBlock: (block: ComposeBlock | Partial<ComposeBlock>, updates?: Partial<ComposeBlock>) => Promise<void>;
    deleteBlock: (id: string) => Promise<void>;
    addConnection: (connOrFrom: Partial<ComposeConnection> | string, to?: string, type?: string, label?: string) => Promise<ComposeConnection>;
    updateConnection: (idOrConn: string | ComposeConnection, updates?: Partial<ComposeConnection>) => Promise<void>;
    deleteConnection: (id: string) => Promise<void>;
}

export const useComposeStore = create<ComposeState>((set, get) => ({
    documents: [],
    activeDocument: null,
    blocks: [],
    connections: [],

    fetchDocuments: async () => {
        try {
            const docs = await listComposeDocuments();
            set({ documents: docs });
        } catch (e) { console.error('fetchDocuments:', e); }
    },

    createDocument: async (title: string) => {
        const doc = await createComposeDocument(title);
        set(s => ({ documents: [doc, ...s.documents] }));
        return doc;
    },

    openDocument: async (id: string) => {
        try {
            const doc = await getComposeDocument(id);
            const blocks = await getComposeBlocks(id);
            const connections = await getComposeConnections(id);
            set({ activeDocument: doc, blocks, connections });
        } catch (e) { console.error('openDocument:', e); }
    },

    closeDocument: () => set({ activeDocument: null, blocks: [], connections: [] }),

    deleteDocument: async (id: string) => {
        await apiDeleteDoc(id);
        set(s => ({ documents: s.documents.filter(d => d.id !== id) }));
        if (get().activeDocument?.id === id) set({ activeDocument: null, blocks: [], connections: [] });
    },

    updateDocumentTitle: async (id: string, title: string) => {
        await updateComposeDocument(id, title);
        set(s => ({
            documents: s.documents.map(d => d.id === id ? { ...d, title } : d),
            activeDocument: s.activeDocument?.id === id ? { ...s.activeDocument, title } : s.activeDocument,
        }));
    },

    addBlock: async (partial: Partial<ComposeBlock>) => {
        const docId = partial.document_id || get().activeDocument?.id;
        if (!docId) throw new Error('No active document');
        const b = await apiAddBlock({
            documentId: docId,
            blockType: partial.block_type || 'text',
            content: partial.content,
            meta: partial.meta,
            x: partial.x,
            y: partial.y,
            width: partial.width,
            height: partial.height,
            sortOrder: partial.sort_order,
            sourceClipId: partial.source_clip_id ?? undefined,
        });
        set(s => ({ blocks: [...s.blocks, b] }));
        return b;
    },

    updateBlock: async (blockOrId: ComposeBlock | Partial<ComposeBlock> | string, updates?: Partial<ComposeBlock>) => {
        let fullBlock: ComposeBlock;
        if (typeof blockOrId === 'string') {
            const existing = get().blocks.find(b => b.id === blockOrId);
            if (!existing) return;
            fullBlock = { ...existing, ...updates };
        } else {
            const existing = get().blocks.find(b => b.id === (blockOrId as ComposeBlock).id);
            fullBlock = existing ? { ...existing, ...blockOrId } : blockOrId as ComposeBlock;
        }
        await apiUpdateBlock(fullBlock);
        set(s => ({ blocks: s.blocks.map(b => b.id === fullBlock.id ? fullBlock : b) }));
    },

    deleteBlock: async (id: string) => {
        await apiDeleteBlock(id);
        set(s => ({
            blocks: s.blocks.filter(b => b.id !== id),
            connections: s.connections.filter(c => c.from_block_id !== id && c.to_block_id !== id),
        }));
    },

    addConnection: async (connOrFrom: Partial<ComposeConnection> | string, to?: string, type?: string, label?: string) => {
        const docId = get().activeDocument?.id;
        if (!docId) throw new Error('No active document');
        let fromId: string, toId: string, connType: string, connLabel: string;
        if (typeof connOrFrom === 'string') {
            fromId = connOrFrom; toId = to!; connType = type ?? 'flow'; connLabel = label ?? '';
        } else {
            fromId = connOrFrom.from_block_id!; toId = connOrFrom.to_block_id!;
            connType = connOrFrom.conn_type ?? 'flow'; connLabel = connOrFrom.label ?? '';
        }
        const c = await apiAddConn({ documentId: docId, fromBlockId: fromId, toBlockId: toId, connType, label: connLabel });
        set(s => ({ connections: [...s.connections, c] }));
        return c;
    },

    updateConnection: async (idOrConn: string | ComposeConnection, updates?: Partial<ComposeConnection>) => {
        let fullConn: ComposeConnection;
        if (typeof idOrConn === 'string') {
            const existing = get().connections.find(c => c.id === idOrConn);
            if (!existing) return;
            fullConn = { ...existing, ...updates };
        } else {
            fullConn = idOrConn;
        }
        await apiUpdateConn(fullConn);
        set(s => ({ connections: s.connections.map(c => c.id === fullConn.id ? fullConn : c) }));
    },

    deleteConnection: async (id: string) => {
        await apiDeleteConn(id);
        set(s => ({ connections: s.connections.filter(c => c.id !== id) }));
    },
}));
