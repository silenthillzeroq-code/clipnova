import { useEffect, useRef } from 'react';

interface MermaidBlockProps {
    code: string;
}

export function MermaidBlock({ code }: MermaidBlockProps) {
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!containerRef.current || !code) return;
        let cancelled = false;
        import('mermaid').then(({ default: mermaid }) => {
            if (cancelled) return;
            mermaid.initialize({ startOnLoad: false, theme: 'dark' });
            const id = `mermaid-${Math.random().toString(36).slice(2)}`;
            mermaid.render(id, code).then(({ svg }) => {
                if (!cancelled && containerRef.current) {
                    containerRef.current.innerHTML = svg;
                }
            }).catch(() => {
                if (!cancelled && containerRef.current) {
                    containerRef.current.textContent = 'Mermaid render error';
                }
            });
        }).catch(() => {
            if (!cancelled && containerRef.current) {
                containerRef.current.textContent = code;
            }
        });
        return () => { cancelled = true; };
    }, [code]);

    return <div ref={containerRef} className="mermaid-block" />;
}
