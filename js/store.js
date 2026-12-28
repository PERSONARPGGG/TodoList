/**
 * Store — offline-first data facade.
 *
 * The UI talks only to this class; each domain lives in its own module:
 *   core/parser.js      natural-language quick entry (pure)
 *   core/recurrence.js  daily-routine time math (pure)
 *   data/tasks.js       tasks, ordering, rollover, stats
 *   data/links.js       network portals
 *   data/profile.js     goals + settings
 *   data/backup.js      JSON export / validated import
 *   data/storage.js     the only localStorage access point
 * STRICT ISOLATION: no DOM dependencies anywhere in this layer.
 */
import { APP_VERSION } from './config.js';
import { parseQuickInput, resolveClarification } from './core/parser.js';
import { sanitizeAliases } from './core/nlp/normalize.js';
import { TaskRepository } from './data/tasks.js';
import { LinkRepository } from './data/links.js';
import { GoalRepository, SettingsRepository } from './data/profile.js';
import { exportAll, importAll } from './data/backup.js';
import { buildIcs, parseIcs } from './data/ics.js';
import { migrateStorage } from './data/migrations.js';

export { APP_VERSION };

export class Store {
    constructor() {
        migrateStorage();
        this.repos = {
            tasks: new TaskRepository(),
            links: new LinkRepository(),
            goals: new GoalRepository(),
            settings: new SettingsRepository()
        };
        this.repos.goals.ensureDefaults();
        this.repos.links.ensureDefaults();
        this.repos.settings.ensureDefaults();
        this.repos.tasks.repairIds();
        this.repos.links.repairIds();
    }

    /* ---------- Parser ---------- */
    parseQuickInput(text, now = new Date()) { return parseQuickInput(text, now, { aliases: this.getAliases() }); }
    /** Re-parse after the user answered a clarification question. */
    resolveQuickClarification(originalText, detail, now = new Date()) { return resolveClarification(originalText, detail, now, { aliases: this.getAliases() }); }
    /** User shortcuts for quick entry: [{ from: '출근길', to: '오전 8시 30분' }] (stored in settings, backed up with them). */
    getAliases() { return sanitizeAliases(this.getSettings().aliases); }
    saveAliases(list) { const aliases = sanitizeAliases(list); this.saveSettings({ aliases }); return aliases; }
    /** Create one task per occurrence of a parsed sentence ("내일과 모레 …" → 2 tasks). */
    addParsedSchedule(parsed) {
        if (parsed.intent === 'CANCEL_TASK') return [];
        const items = parsed.items || (parsed.occurrences?.length ? parsed.occurrences : [parsed.time]).map(time => ({
            title: parsed.title, time, isDaily: parsed.isDaily, repeatDays: parsed.repeatDays || null
        }));
        return items.map(item => this.addTask({
            title: item.title,
            time: item.time,
            isDaily: item.isDaily,
            repeatDays: item.repeatDays || null,
            type: item.isDaily ? 'critical' : 'normal'
        })).filter(Boolean);
    }

    /* ---------- Tasks ---------- */
    getTasks(now = new Date()) { return this.repos.tasks.getAll(now); }
    addTask(task) { return this.repos.tasks.add(task); }
    updateTask(id, patch) { return this.repos.tasks.update(id, patch); }
    deleteTask(id) { this.repos.tasks.remove(id); }
    clearCompletedTasks() { return this.repos.tasks.removeCompleted(); }
    completeTask(id) { this.repos.tasks.complete(id); }
    uncompleteTask(id) { this.repos.tasks.uncomplete(id); }
    delayTask(id, minutes) { return this.repos.tasks.delay(id, minutes); }
    getNextTask() { return this.repos.tasks.next(); }
    getStats() { return this.repos.tasks.stats(); }

    /* ---------- Goals ---------- */
    getGoals() { return this.repos.goals.get(); }
    saveGoals(shortTerm, longTerm) { this.repos.goals.save(shortTerm, longTerm); }

    /* ---------- Links ---------- */
    getLinks() { return this.repos.links.getAll(); }
    addLink(title, category, url) { return this.repos.links.add(title, category, url); }
    updateLink(id, patch) { return this.repos.links.update(id, patch); }
    deleteLink(id) { this.repos.links.remove(id); }

    /* ---------- Settings ---------- */
    getSettings() { return this.repos.settings.get(); }
    saveSettings(patch) { this.repos.settings.update(patch); }

    /* ---------- Backup ---------- */
    exportAllData() { return exportAll(this.repos); }
    exportICS() { return buildIcs(this.getTasks()); }
    importICS(text) {
        const imported = parseIcs(text);
        const existing = this.getTasks();
        let added = 0;
        for (const task of imported) {
            const duplicate = existing.some(current => current.title === task.title
                && current.time === task.time
                && !!current.isDaily === !!task.isDaily
                && JSON.stringify(current.tags || []) === JSON.stringify(task.tags || []));
            if (duplicate) continue;
            const created = this.addTask(task);
            if (!created) continue;
            if (task.completed) this.completeTask(created.id);
            existing.push(created);
            added += 1;
        }
        return added;
    }
    importData(jsonString) { return importAll(this.repos, jsonString); }
}
