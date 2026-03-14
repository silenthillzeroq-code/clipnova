import { describe, it, expect } from 'vitest';
import enJson from '../i18n/locales/en.json';
import ruJson from '../i18n/locales/ru.json';

// =============================================================
// i18n — Translation completeness
// =============================================================
describe('i18n Translation Completeness', () => {
    const enKeys = Object.keys(enJson).sort();
    const ruKeys = Object.keys(ruJson).sort();

    it('EN and RU have the same number of keys', () => {
        if (enKeys.length !== ruKeys.length) {
            const missingInRu = enKeys.filter(k => !ruKeys.includes(k));
            const missingInEn = ruKeys.filter(k => !enKeys.includes(k));
            if (missingInRu.length > 0) console.log('Missing in RU:', missingInRu);
            if (missingInEn.length > 0) console.log('Missing in EN:', missingInEn);
        }
        expect(enKeys.length).toBe(ruKeys.length);
    });

    it('all EN keys exist in RU', () => {
        const missing = enKeys.filter(k => !ruKeys.includes(k));
        expect(missing).toEqual([]);
    });

    it('all RU keys exist in EN', () => {
        const missing = ruKeys.filter(k => !enKeys.includes(k));
        expect(missing).toEqual([]);
    });

    it('no EN values are empty strings', () => {
        const empties = enKeys.filter(k => (enJson as Record<string, string>)[k] === '');
        expect(empties).toEqual([]);
    });

    it('no RU values are empty strings', () => {
        const empties = ruKeys.filter(k => (ruJson as Record<string, string>)[k] === '');
        expect(empties).toEqual([]);
    });

    it('no RU values are identical to EN (likely untranslated)', () => {
        const suspicious: string[] = [];
        for (const key of enKeys) {
            const en = (enJson as Record<string, string>)[key];
            const ru = (ruJson as Record<string, string>)[key];
            // Skip keys that are naturally the same (URLs, brand names, keyboard shortcuts)
            if (!ru || !en) continue;
            if (/^(https?:|Ctrl|Alt|Shift|Esc|Enter|Space|v\d)/.test(en)) continue;
            if (en.length <= 2) continue; // Skip single-char or two-char values
            // Skip technical terms that are naturally the same across languages
            if (/^(UUID|Base64|Lorem|MD5|SHA|JSON|Regex|HEX|RGB|HSL|URL|Unix)/i.test(en)) continue;
            if (en === ru && en.length > 5) {
                suspicious.push(key);
            }
        }
        if (suspicious.length > 0) {
            console.log('Possibly untranslated (EN === RU):', suspicious);
        }
        // We allow some, but flag if too many
        expect(suspicious.length).toBeLessThan(15);
    });

    // Check that specific critical keys exist
    const criticalKeys = [
        'sidebar.missionControl', 'sidebar.timeline', 'sidebar.search',
        'sidebar.tools', 'sidebar.settings', 'sidebar.workflow',
        'actions.copy', 'actions.delete', 'actions.save', 'actions.edit',
        'clipDetail.editImage', 'clipDetail.saveHint', 'clipDetail.saving',
        'imageEditor.draw', 'imageEditor.text', 'imageEditor.blur',
        'imageEditor.rotate', 'imageEditor.undo',
    ];

    for (const key of criticalKeys) {
        it(`has critical key: ${key} in EN`, () => {
            expect(enKeys).toContain(key);
        });
        it(`has critical key: ${key} in RU`, () => {
            expect(ruKeys).toContain(key);
        });
    }
});
