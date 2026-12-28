import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../js/store.js';
import { UI } from '../js/ui.js';
import { i18n } from '../js/i18n.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8');
// Body only; <script> tags inserted via innerHTML never execute (Tailwind CDN / SW / main.js ignored).
const bodyHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];

// jsdom has no real innerText; read whichever the code wrote.
const text = (el) => `${el?.textContent ?? ''} ${el?.innerText ?? ''}`;

let store, ui, app;

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-13T14:00:00+09:00'));
    localStorage.clear();
    document.body.innerHTML = bodyHTML;
    i18n.setLang('EN');
    store = new Store();
    app = { store };
    ui = new UI(app);
    app.ui = ui;
    window.app = app;
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('UI rendering safety', () => {
    it('shows only the schedule view on initial render', () => {
        expect(document.getElementById('view-schedule').classList.contains('hidden')).toBe(false);
        expect(document.getElementById('view-info').classList.contains('hidden')).toBe(true);
        expect(document.getElementById('view-settings').classList.contains('hidden')).toBe(true);
        expect(document.getElementById('view-urls').classList.contains('hidden')).toBe(true);
    });

    it('task title with <img onerror> is not rendered as an element', () => {
        store.addTask({ title: '<img src=x onerror=alert(1)>', time: new Date('2026-11-13T16:00:00+09:00').toISOString() });
        ui.renderTasks();
        const list = document.getElementById('task-list');
        expect(list.querySelector('img')).toBeNull();
        expect(list.textContent).toContain('<img src=x onerror=alert(1)>');
    });

    it('imported javascript: link url is never rendered as a javascript: href', () => {
        store.importData(JSON.stringify({
            links: [{ id: 'evil', title: 'evil', category: 'DEV', url: 'javascript:alert(1)' }],
        }));
        ui.currentLinkCategory = 'ALL';
        ui.renderLinks();
        const anchors = [...document.querySelectorAll('#link-list a[href]')];
        expect(anchors.length).toBeGreaterThan(0);
        for (const a of anchors) {
            expect(a.getAttribute('href').trim().toLowerCase().startsWith('javascript:')).toBe(false);
        }
    });

    it('filters tasks by title without changing stored data', () => {
        store.addTask({ title: 'Prepare release notes', time: new Date('2026-11-13T16:00:00+09:00').toISOString() });
        store.addTask({ title: 'Book dentist appointment', time: new Date('2026-11-13T17:00:00+09:00').toISOString() });
        ui.renderTasks();

        const search = document.getElementById('input-task-search');
        search.value = 'release';
        search.dispatchEvent(new Event('input', { bubbles: true }));

        expect(document.querySelectorAll('#task-list li.task-card-persona')).toHaveLength(1);
        expect(document.getElementById('task-list').textContent).toContain('Prepare release notes');
        expect(document.getElementById('task-list').textContent).not.toContain('Book dentist appointment');
        expect(store.getTasks()).toHaveLength(2);
    });

    it('renders escaped task tags and searches them', () => {
        store.addTask({ title: 'Release checklist', tags: ['work', '<unsafe>'], time: new Date('2026-11-13T16:00:00+09:00').toISOString() });
        ui.renderTasks();
        const list = document.getElementById('task-list');
        expect(list.textContent).toContain('#work');
        expect(list.querySelector('script')).toBeNull();

        const search = document.getElementById('input-task-search');
        search.value = 'work';
        search.dispatchEvent(new Event('input', { bubbles: true }));
        expect(list.querySelectorAll('li.task-card-persona')).toHaveLength(1);
    });

    it('filters tasks with a dynamic tag chip', () => {
        store.addTask({ title: 'Write report', tags: ['work'], time: new Date('2026-11-13T16:00:00+09:00').toISOString() });
        store.addTask({ title: 'Buy groceries', tags: ['personal'], time: new Date('2026-11-13T17:00:00+09:00').toISOString() });
        ui.renderTasks();

        document.querySelector('[data-task-tag="work"]').click();

        expect(document.querySelectorAll('#task-list li.task-card-persona')).toHaveLength(1);
        expect(document.getElementById('task-list').textContent).toContain('Write report');
        expect(document.getElementById('task-list').textContent).not.toContain('Buy groceries');
    });

    it('exposes the network portal view through navigation', () => {
        expect(document.querySelectorAll('.nav-btn')).toHaveLength(4);
        expect(document.querySelectorAll('.swipe-dot')).toHaveLength(4);

        ui.switchTabByIndex(3);

        expect(document.getElementById('view-urls').classList.contains('hidden')).toBe(false);
        expect(document.getElementById('view-settings').classList.contains('hidden')).toBe(true);
        expect(document.querySelector('.nav-btn[data-index="3"]').getAttribute('aria-current')).toBe('page');
    });

    it('translates the network navigation label', () => {
        i18n.setLang('KR');
        ui.applyTranslations();
        expect(document.getElementById('nav-text-network').textContent).toBe('링크 모음');
    });

    it('searches network portals by title, URL, and category', () => {
        store.addLink('OpenAI', 'AI', 'https://openai.com');
        store.addLink('Repository', 'DEV', 'https://github.com/example');
        ui.renderLinks();

        const search = document.getElementById('input-link-search');
        search.value = 'github';
        search.dispatchEvent(new Event('input', { bubbles: true }));

        expect(document.querySelectorAll('#link-list a[href]')).toHaveLength(1);
        expect(document.getElementById('link-list').textContent).toContain('Repository');
        expect(document.getElementById('link-list').textContent).not.toContain('OpenAI');
    });

    it('shows validation feedback instead of silently ignoring incomplete forms', () => {
        const alert = vi.spyOn(ui, 'showAlert');
        document.getElementById('btn-add').click();
        document.getElementById('btn-save').click();
        expect(alert).toHaveBeenCalledWith('Enter a task name and target time.');
    });
});

describe('countdown alert', () => {
    it('overdue task triggers alert only once across repeated ticks', () => {
        store.addTask({ title: 'overdue', time: new Date('2026-11-13T13:00:00+09:00').toISOString() });
        const spy = vi.spyOn(ui, 'triggerAlert').mockImplementation(() => {});
        // Simulate main.js ticks: fresh getNextTask() every second.
        for (let i = 0; i < 5; i++) ui.updateCountdown(store.getNextTask());
        expect(spy).toHaveBeenCalledTimes(1);
    });

    it('alert-once also holds across a new Store/UI instance (reload)', () => {
        store.addTask({ title: 'overdue', time: new Date('2026-11-13T13:00:00+09:00').toISOString() });
        const spy1 = vi.spyOn(ui, 'triggerAlert').mockImplementation(() => {});
        ui.updateCountdown(store.getNextTask());
        expect(spy1).toHaveBeenCalledTimes(1);

        const store2 = new Store();
        const ui2 = new UI({ store: store2 });
        const spy2 = vi.spyOn(ui2, 'triggerAlert').mockImplementation(() => {});
        ui2.updateCountdown(store2.getNextTask());
        expect(spy2).toHaveBeenCalledTimes(0);
    });
});

describe('i18n', () => {
    it('KR calendar month title shows "2026년 11월"', () => {
        i18n.setLang('KR');
        ui.applyTranslations();
        ui.calYear = 2026;
        ui.calMonth = 10;
        ui.renderCalendar();
        expect(text(document.getElementById('cal-month-title'))).toContain('2026년 11월');
    });
});

describe('Conversational quick entry', () => {
    const submit = (text) => {
        document.getElementById('input-quick-cmd').value = text;
        document.getElementById('form-quick-cmd').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    };
    const taskCount = () => store.getTasks().length;

    it('creates one task per date in a single sentence', () => {
        submit('내일과 모레 오후 1시에 알람 맞춰줘');
        expect(taskCount()).toBe(2);
    });

    it('labels weekday-limited repeats with their days', () => {
        submit('매주 월요일과 금요일 오전 9시 회의');
        expect(taskCount()).toBe(1);
        ui.renderTasks();
        const list = document.getElementById('task-list').textContent;
        expect(list).toMatch(/Mon/);
        expect(list).toMatch(/Fri/);
    });

    it('asks a reason-specific question for an impossible date and creates nothing', () => {
        submit('2월 30일 회의');
        expect(taskCount()).toBe(0);
        expect(document.getElementById('quick-clarification-message').textContent).toMatch(/does not exist/i);
    });

    it('keeps the recurrence when the answer only adds the day', () => {
        submit('매주 회의');
        expect(taskCount()).toBe(0);
        document.getElementById('input-quick-clarification').value = '월요일 오후 5시';
        document.getElementById('btn-confirm-quick-clarification').click();
        expect(store.getTasks()[0]).toMatchObject({ title: '회의', isDaily: true, repeatDays: [1] });
    });
});
