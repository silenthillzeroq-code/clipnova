import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type { ComposeBlock, ComposeConnection, ComposeDocument } from '../lib/tauri';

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
            const docs = await invoke<ComposeDocument[]>('get_compose_documents');
            set({ documents: docs });
        } catch (e) { console.error('fetchDocuments:', e); }
    },

    createDocument: async (title: string) => {
        const doc = await invoke<ComposeDocument>('create_compose_document', { title });
        set(s => ({ documents: [doc, ...s.documents] }));
        return doc;
    },

    openDocument: async (id: string) => {
        try {
            const doc = await invoke<ComposeDocument>('get_compose_document', { id });
            const blocks = await invoke<ComposeBlock[]>('get_compose_blocks', { documentId: id });
            const connections = await invoke<ComposeConnection[]>('get_compose_connections', { documentId: id });
            set({ activeDocument: doc, blocks, connections });
        } catch (e) { console.error('openDocument:', e); }
    },

    closeDocument: () => set({ activeDocument: null, blocks: [], connections: [] }),

    deleteDocument: async (id: string) => {
        await invoke('delete_compose_document', { id });
        set(s => ({ documents: s.documents.filter(d => d.id !== id) }));
        if (get().activeDocument?.id === id) set({ activeDocument: null, blocks: [], connections: [] });
    },

    updateDocumentTitle: async (id: string, title: string) => {
        await invoke('update_compose_document_title', { id, title });
        set(s => ({
            documents: s.documents.map(d => d.id === id ? { ...d, title } : d),
            activeDocument: s.activeDocument?.id === id ? { ...s.activeDocument, title } : s.activeDocument,
        }));
    },

    addBlock: async (block: Partial<ComposeBlock>) => {
        const b = await invoke<ComposeBlock>('add_compose_block', { block });
        set(s => ({ blocks: [...s.blocks, b] }));
        return b;
    },

    updateBlock: async (blockOrId: ComposeBlock | Partial<ComposeBlock> | string, updates?: Partial<ComposeBlock>) => {
        if (typeof blockOrId === 'string') {
            await invoke('update_compose_block', { id: blockOrId, updates });
            set(s => ({ blocks: s.blocks.map(b => b.id === blockOrId ? { ...b, ...updates } : b) }));
        } else {
            const block = blockOrId as ComposeBlock;
            await invoke('update_compose_block', { id: block.id, updates: block });
            set(s => ({ blocks: s.blocks.map(b => b.id === block.id ? { ...b, ...block } : b) }));
        }
    },

    deleteBlock: async (id: string) => {
        await invoke('delete_compose_block', { id });
        set(s => ({
            blocks: s.blocks.filter(b => b.id !== id),
            connections: s.connections.filter(c => c.from_block_id !== id && c.to_block_id !== id),
        }));
    },

    addConnection: async (connOrFrom: Partial<ComposeConnection> | string, to?: string, type?: string, label?: string) => {
        const conn: Partial<ComposeConnection> = typeof connOrFrom === 'string'
            ? { from_block_id: connOrFrom, to_block_id: to!, conn_type: type ?? '', label: label ?? '' }
            : connOrFrom;
        const c = await invoke<ComposeConnection>('add_compose_connection', { connection: conn });
        set(s => ({ connections: [...s.connections, c] }));
        return c;
    },

    updateConnection: async (idOrConn: string | ComposeConnection, updates?: Partial<ComposeConnection>) => {
        if (typeof idOrConn === 'string') {
            await invoke('update_compose_connection', { id: idOrConn, updates });
            set(s => ({ connections: s.connections.map(c => c.id === idOrConn ? { ...c, ...updates } : c) }));
        } else {
            const conn = idOrConn;
            await invoke('update_compose_connection', { id: conn.id, updates: conn });
            set(s => ({ connections: s.connections.map(c => c.id === conn.id ? conn : c) }));
        }
    },

    deleteConnection: async (id: string) => {
        await invoke('delete_compose_connection', { id });
        set(s => ({ connections: s.connections.filter(c => c.id !== id) }));
    },
}));
