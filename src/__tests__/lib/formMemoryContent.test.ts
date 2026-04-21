import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

declare global {
  // eslint-disable-next-line no-var
  var chrome: {
    runtime: {
      onMessage: { addListener: (listener: (...args: unknown[]) => void) => void };
      sendMessage: ReturnType<typeof vi.fn>;
      getURL: (path: string) => string;
    };
    storage: {
      local: { get: ReturnType<typeof vi.fn> };
      onChanged: { addListener: (listener: (...args: unknown[]) => void) => void };
    };
  };
  // eslint-disable-next-line no-var
  var __clipnovaFormMemoryTestApi: {
    collectSubmittableFields: (form: HTMLFormElement) => Array<{ name: string; value: string; field_type: string }>;
    describePageForms: (root?: Document) => Array<{ form_name: string; field_names: string[] }>;
    pickBestFormElement: (session: { form_name?: string; fields?: Array<{ name: string }> }, root?: Document) => HTMLFormElement | null;
    applySessionToRoot: (session: { form_name?: string; fields?: Array<{ name: string; value: string }> }, root?: Document) => number;
    deriveFormName: (form: HTMLFormElement) => string;
    saveFormCapture: (
      url: string,
      formName: string,
      fields: Array<{ name: string; value: string; field_type: string }>,
    ) => Promise<{ ok: boolean; transport: string; reason: string | null; sessionId: string | null }>;
    requestSavedForms: (
      url: string,
      forms: Array<{ form_name: string; field_names: string[] }>,
    ) => Promise<{ ok: boolean; transport: string; sessions: Array<Record<string, unknown>> }>;
  };
}

const localePayload = {
  content: {
    justNow: 'Just now',
    minsAgo: '{n}m ago',
    hoursAgo: '{n}h ago',
    daysAgo: '{n}d ago',
    formSaved: 'Form saved',
    formSaveFailed: 'Could not save form',
    formBlocked: 'Blocked',
    formDisabled: 'Disabled',
    formFillReady: 'Saved form ready',
    formChooseTitle: 'Choose saved form',
    formFillSingle: 'Fill {n} saved fields',
    formFillMultiple: '{n} saved forms available for this page',
    formMatchedFields: '{n} matching fields',
    formFallbackTitle: 'Saved form',
    formScore: 'Score {n}',
    formFillAction: 'Fill',
    formFilled: 'Filled {n} fields',
    close: 'Close',
  },
};

describe('form memory content helpers', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    document.body.innerHTML = '';

    global.chrome = {
      runtime: {
        onMessage: { addListener: vi.fn() },
        sendMessage: vi.fn(() => Promise.resolve({ ok: true })),
        getURL: (path: string) => `chrome-extension://clipnova/${path}`,
      },
      storage: {
        local: {
          get: vi.fn(() => Promise.resolve({ clipnova_locale: 'en', clipnova_theme_tokens: null })),
        },
        onChanged: { addListener: vi.fn() },
      },
    };

    global.fetch = vi.fn((input: RequestInfo | URL) => {
      if (String(input).includes('/locales/')) {
        return Promise.resolve(
          new Response(JSON.stringify(localePayload), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response('{}', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }) as typeof fetch;

    if (!global.CSS) {
      // @ts-expect-error jsdom shim
      global.CSS = {};
    }
    if (!global.CSS.escape) {
      global.CSS.escape = (value: string) => value.replace(/"/g, '\\"');
    }
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    globalThis.__clipnovaFormMemoryTestApi = undefined as never;
  });

  async function loadApi() {
    // @ts-expect-error test-only import of extension content script
    await import('../../../extension/content.js');
    return globalThis.__clipnovaFormMemoryTestApi;
  }

  it('collects only safe submittable fields', async () => {
    const api = await loadApi();
    document.body.innerHTML = `
      <form id="account">
        <input name="email" value="nova@example.com" />
        <input name="password" type="password" value="secret" />
        <input name="_csrf" value="token" />
        <input id="displayName" value="Clip Nova" />
        <input type="checkbox" name="newsletter" value="weekly" checked />
        <textarea name="bio">Hello</textarea>
      </form>
    `;

    const form = document.getElementById('account') as HTMLFormElement;
    const fields = api.collectSubmittableFields(form);

    expect(fields).toEqual([
      { name: 'email', value: 'nova@example.com', field_type: 'text' },
      { name: 'displayName', value: 'Clip Nova', field_type: 'text' },
      { name: 'newsletter', value: 'weekly', field_type: 'checkbox' },
      { name: 'bio', value: 'Hello', field_type: 'textarea' },
    ]);
  });

  it('describes page forms and derives human form names', async () => {
    const api = await loadApi();
    document.body.innerHTML = `
      <form id="login-form">
        <legend>Sign in</legend>
        <input name="email" />
        <input name="password" />
      </form>
      <form aria-label="Billing details">
        <input name="card_number" />
      </form>
    `;

    const forms = api.describePageForms(document);

    expect(forms).toEqual([
      { form_name: 'login-form', field_names: ['email', 'password'] },
      { form_name: 'Billing details', field_names: ['card_number'] },
    ]);
  });

  it('fills the best matching form instead of the first matching field globally', async () => {
    const api = await loadApi();
    document.body.innerHTML = `
      <form id="newsletter">
        <legend>Newsletter</legend>
        <input name="email" value="" />
      </form>
      <form id="login-form">
        <legend>Login Form</legend>
        <input name="email" value="" />
        <input name="password" value="" />
      </form>
    `;

    const session = {
      form_name: 'Login Form',
      fields: [
        { name: 'email', value: 'nova@example.com' },
        { name: 'password', value: 's3cret' },
      ],
    };

    const filled = api.applySessionToRoot(session, document);
    const newsletterEmail = document.querySelector('#newsletter input[name="email"]') as HTMLInputElement;
    const loginEmail = document.querySelector('#login-form input[name="email"]') as HTMLInputElement;
    const loginPassword = document.querySelector('#login-form input[name="password"]') as HTMLInputElement;

    expect(filled).toBe(2);
    expect(newsletterEmail.value).toBe('');
    expect(loginEmail.value).toBe('nova@example.com');
    expect(loginPassword.value).toBe('s3cret');
  });

  it('falls back to the local bridge when websocket form save is unavailable', async () => {
    global.chrome.runtime.sendMessage = vi.fn(() => Promise.resolve({ ok: false }));
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/locales/')) {
        return Promise.resolve(
          new Response(JSON.stringify(localePayload), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.endsWith('/form-save')) {
        return Promise.resolve(
          new Response(JSON.stringify({ ok: true, session_id: 'session-1' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    }) as typeof fetch;

    const api = await loadApi();
    const result = await api.saveFormCapture('https://app.example.com/login', 'login_form', [
      { name: 'email', value: 'nova@example.com', field_type: 'text' },
    ]);

    expect(result).toMatchObject({
      ok: true,
      transport: 'http',
      reason: null,
      sessionId: 'session-1',
    });
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/form-save'),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('falls back to the local bridge when websocket form lookup is unavailable', async () => {
    global.chrome.runtime.sendMessage = vi.fn(() => Promise.resolve({ ok: false }));
    global.fetch = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/locales/')) {
        return Promise.resolve(
          new Response(JSON.stringify(localePayload), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.endsWith('/form-request')) {
        return Promise.resolve(
          new Response(JSON.stringify({
            ok: true,
            sessions: [{ id: 'session-1', form_name: 'login_form', fields: [], updated_at: Date.now() }],
          }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    }) as typeof fetch;

    const api = await loadApi();
    const result = await api.requestSavedForms('https://app.example.com/login', [
      { form_name: 'login_form', field_names: ['email'] },
    ]);

    expect(result.ok).toBe(true);
    expect(result.transport).toBe('http');
    expect(result.sessions).toHaveLength(1);
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/form-request'),
      expect.objectContaining({ method: 'POST' }),
    );
  });
});
