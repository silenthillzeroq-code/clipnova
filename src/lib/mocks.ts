export interface MockClip {
    id: string;
    content: string;
    content_type: 'text' | 'image' | 'link' | 'code' | 'file';
    created_at: number;
    pinned: boolean;
    favorited: boolean;
    privacy_flag: boolean;
    source: {
        app_name: string;
        url?: string;
        page_title?: string;
        og_description?: string;
    };
    ai_category?: string;
    ai_summary?: string;
    tags: string[];
    code_language?: string;
    file_name?: string;
    file_size?: string;
}

const now = Date.now();
const h = (hours: number) => now - hours * 3600 * 1000;

export const mockClips: MockClip[] = [
    // Text clips
    {
        id: '1', content: 'The quick brown fox jumps over the lazy dog. This is a classic pangram used in typography.',
        content_type: 'text', created_at: h(0.5), pinned: true, favorited: false, privacy_flag: false,
        source: { app_name: 'Chrome', url: 'https://en.wikipedia.org', page_title: 'Pangrams' },
        ai_category: 'Reference', ai_summary: 'Classic pangram sentence', tags: ['typography'],
    },
    {
        id: '2', content: 'npm install framer-motion zustand lucide-react',
        content_type: 'text', created_at: h(1), pinned: false, favorited: true, privacy_flag: false,
        source: { app_name: 'VS Code' },
        ai_category: 'Command', ai_summary: 'NPM install command', tags: ['dev', 'npm'],
    },
    {
        id: '3', content: 'Meeting notes: Discussed the new clipboard manager features. Key decisions — use Tauri for cross-platform support, SQLite for local storage, and Gemini Flash for AI categorization. Next sprint: implement Phase 0 visual design.',
        content_type: 'text', created_at: h(2), pinned: true, favorited: false, privacy_flag: false,
        source: { app_name: 'Notion' },
        ai_category: 'Notes', ai_summary: 'Sprint planning meeting notes', tags: ['meeting', 'planning'],
    },
    {
        id: '4', content: '+380 67 123 45 67',
        content_type: 'text', created_at: h(3), pinned: false, favorited: false, privacy_flag: false,
        source: { app_name: 'Telegram' },
        ai_category: 'Contact', ai_summary: 'Phone number', tags: ['contact'],
    },
    {
        id: '5', content: '192.168.1.100:3000/api/v1/users?limit=50&offset=0',
        content_type: 'text', created_at: h(4), pinned: false, favorited: false, privacy_flag: false,
        source: { app_name: 'Insomnia' },
        ai_category: 'API', ai_summary: 'API endpoint URL', tags: ['dev', 'api'],
    },
    {
        id: '6', content: 'Великие умы обсуждают идеи. Средние умы обсуждают события. Маленькие умы обсуждают людей.',
        content_type: 'text', created_at: h(5), pinned: false, favorited: true, privacy_flag: false,
        source: { app_name: 'Chrome', url: 'https://quotes.net' },
        ai_category: 'Quote', ai_summary: 'Famous quote about mindsets', tags: ['quote'],
    },
    {
        id: '7', content: 'sk-proj-abc123def456ghi789...',
        content_type: 'text', created_at: h(6), pinned: false, favorited: false, privacy_flag: true,
        source: { app_name: 'Chrome', url: 'https://platform.openai.com' },
        ai_category: 'Sensitive', ai_summary: 'API key detected', tags: ['sensitive'],
    },

    // Image clips
    {
        id: '8', content: '🖼️ Screenshot of dashboard design',
        content_type: 'image', created_at: h(1.5), pinned: true, favorited: false, privacy_flag: false,
        source: { app_name: 'Figma', url: 'https://figma.com/file/abc123' },
        ai_category: 'Design', ai_summary: 'Dashboard wireframe screenshot', tags: ['design', 'ui'],
    },
    {
        id: '9', content: '🖼️ Product photo — wireless headphones',
        content_type: 'image', created_at: h(3.5), pinned: false, favorited: false, privacy_flag: false,
        source: { app_name: 'Chrome', url: 'https://amazon.com/dp/B09XS7JWHH', page_title: 'Sony WH-1000XM5' },
        ai_category: 'Product', ai_summary: 'Product image from Amazon', tags: ['shopping'],
    },
    {
        id: '10', content: '🖼️ Meme — developer humor',
        content_type: 'image', created_at: h(8), pinned: false, favorited: true, privacy_flag: false,
        source: { app_name: 'Discord' },
        ai_category: 'Entertainment', ai_summary: 'Funny developer meme', tags: ['meme'],
    },
    {
        id: '11', content: '🖼️ Architecture diagram',
        content_type: 'image', created_at: h(12), pinned: false, favorited: false, privacy_flag: false,
        source: { app_name: 'Draw.io' },
        ai_category: 'Diagram', ai_summary: 'System architecture diagram', tags: ['architecture'],
    },
    {
        id: '12', content: '🖼️ Cat photo',
        content_type: 'image', created_at: h(24), pinned: false, favorited: false, privacy_flag: false,
        source: { app_name: 'Telegram' },
        ai_category: 'Photo', ai_summary: 'Cute cat photo', tags: ['fun'],
    },

    // Link clips
    {
        id: '13', content: 'https://tauri.app/start/',
        content_type: 'link', created_at: h(0.2), pinned: true, favorited: false, privacy_flag: false,
        source: { app_name: 'Chrome', url: 'https://tauri.app/start/', page_title: 'Getting Started — Tauri', og_description: 'Build smaller, faster, and more secure desktop and mobile applications with a web frontend.' },
        ai_category: 'Documentation', tags: ['dev', 'tauri'],
    },
    {
        id: '14', content: 'https://github.com/pmndrs/zustand',
        content_type: 'link', created_at: h(2.5), pinned: false, favorited: false, privacy_flag: false,
        source: { app_name: 'Chrome', url: 'https://github.com/pmndrs/zustand', page_title: 'Zustand — Bear necessities for state management', og_description: 'Small, fast, scalable bearbones state management' },
        ai_category: 'Repository', tags: ['dev', 'react'],
    },
    {
        id: '15', content: 'https://ui.shadcn.com/docs/components/button',
        content_type: 'link', created_at: h(5), pinned: false, favorited: true, privacy_flag: false,
        source: { app_name: 'Firefox', url: 'https://ui.shadcn.com/docs/components/button', page_title: 'Button — shadcn/ui', og_description: 'Beautifully designed components for your apps' },
        ai_category: 'UI Library', tags: ['dev', 'ui'],
    },
    {
        id: '16', content: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        content_type: 'link', created_at: h(10), pinned: false, favorited: false, privacy_flag: false,
        source: { app_name: 'Chrome', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', page_title: 'Rick Astley — Never Gonna Give You Up', og_description: 'The official video for Rick Astley' },
        ai_category: 'Video', tags: ['music'],
    },
    {
        id: '17', content: 'https://news.ycombinator.com',
        content_type: 'link', created_at: h(14), pinned: false, favorited: false, privacy_flag: false,
        source: { app_name: 'Chrome', url: 'https://news.ycombinator.com', page_title: 'Hacker News' },
        ai_category: 'News', tags: ['tech'],
    },

    // Code clips
    {
        id: '18',
        content: `const useClipboard = () => {
  const [clips, setClips] = useState<Clip[]>([]);
  
  useEffect(() => {
    const unlisten = listen('clip:new', (event) => {
      setClips(prev => [event.payload, ...prev]);
    });
    return () => { unlisten.then(fn => fn()); };
  }, []);

  return { clips };
};`,
        content_type: 'code', created_at: h(0.8), pinned: false, favorited: false, privacy_flag: false,
        source: { app_name: 'VS Code' },
        ai_category: 'React Hook', ai_summary: 'Clipboard subscription hook', tags: ['react', 'typescript'],
        code_language: 'typescript',
    },
    {
        id: '19',
        content: `def fibonacci(n: int) -> list[int]:
    """Generate Fibonacci sequence up to n numbers."""
    fib = [0, 1]
    for i in range(2, n):
        fib.append(fib[i-1] + fib[i-2])
    return fib[:n]`,
        content_type: 'code', created_at: h(6), pinned: false, favorited: false, privacy_flag: false,
        source: { app_name: 'PyCharm' },
        ai_category: 'Algorithm', ai_summary: 'Fibonacci sequence generator', tags: ['python', 'algorithm'],
        code_language: 'python',
    },
    {
        id: '20',
        content: `SELECT c.content, c.content_type, s.app_name, s.page_title
FROM clips c
JOIN sources s ON s.clip_id = c.id
WHERE c.deleted = 0
ORDER BY c.created_at DESC
LIMIT 20;`,
        content_type: 'code', created_at: h(9), pinned: false, favorited: false, privacy_flag: false,
        source: { app_name: 'DataGrip' },
        ai_category: 'Query', ai_summary: 'Recent clips with source info', tags: ['sql'],
        code_language: 'sql',
    },
    {
        id: '21',
        content: `fn monitor_clipboard(app: &AppHandle) -> Result<(), Error> {
    let mut clipboard = Clipboard::new()?;
    loop {
        if let Ok(text) = clipboard.get_text() {
            app.emit("clip:new", text)?;
        }
        std::thread::sleep(Duration::from_millis(500));
    }
}`,
        content_type: 'code', created_at: h(15), pinned: false, favorited: false, privacy_flag: false,
        source: { app_name: 'VS Code' },
        ai_category: 'Backend', ai_summary: 'Rust clipboard monitor function', tags: ['rust'],
        code_language: 'rust',
    },

    // File clips
    {
        id: '22', content: 'project-report-2024.pdf',
        content_type: 'file', created_at: h(4), pinned: false, favorited: false, privacy_flag: false,
        source: { app_name: 'Explorer' },
        ai_category: 'Document', tags: ['document'],
        file_name: 'project-report-2024.pdf', file_size: '2.4 MB',
    },
    {
        id: '23', content: 'backup-database.zip',
        content_type: 'file', created_at: h(20), pinned: false, favorited: false, privacy_flag: false,
        source: { app_name: 'Explorer' },
        ai_category: 'Archive', tags: ['backup'],
        file_name: 'backup-database.zip', file_size: '156 MB',
    },
    {
        id: '24', content: 'user-analytics.csv',
        content_type: 'file', created_at: h(36), pinned: false, favorited: false, privacy_flag: false,
        source: { app_name: 'Chrome', url: 'https://analytics.google.com' },
        ai_category: 'Data', tags: ['analytics'],
        file_name: 'user-analytics.csv', file_size: '850 KB',
    },
    {
        id: '25', content: 'presentation-final-v3.pptx',
        content_type: 'file', created_at: h(48), pinned: true, favorited: false, privacy_flag: false,
        source: { app_name: 'PowerPoint' },
        ai_category: 'Presentation', tags: ['work'],
        file_name: 'presentation-final-v3.pptx', file_size: '12.8 MB',
    },
];

export const mockCollections = [
    { id: 'col-1', name: 'Work Projects', icon: '💼', color: '#3B82F6', clipIds: ['1', '3', '18', '22'] },
    { id: 'col-2', name: 'Dev Resources', icon: '🔧', color: '#22C55E', clipIds: ['13', '14', '15', '18', '19'] },
];
