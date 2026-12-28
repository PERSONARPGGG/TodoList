/** Versioned local-data migrations, kept independent from the UI. */
import { DATA_SCHEMA_VERSION, STORAGE_KEYS } from '../config.js';
import { normalizeTask } from './tasks.js';
import { normalizeLink } from './links.js';
import { readJSON, readString, writeJSON, writeString } from './storage.js';
import { uid } from '../utils.js';

function normalizeCollection(key, normalize) {
    const raw = readJSON(key, null);
    if (!Array.isArray(raw)) return;

    const seen = new Set();
    const migrated = [];
    for (const row of raw) {
        if (!row || typeof row !== 'object') continue;
        let id = row.id === undefined || row.id === null ? '' : String(row.id);
        if (!id || seen.has(id)) id = uid();
        seen.add(id);
        const item = normalize(row, id);
        if (item) migrated.push(item);
    }
    writeJSON(key, migrated);
}

export function migrateStorage() {
    const current = Number.parseInt(readString(STORAGE_KEYS.schemaVersion) || '0', 10) || 0;
    if (current >= DATA_SCHEMA_VERSION) return;

    if (current < 1) {
        normalizeCollection(STORAGE_KEYS.tasks, normalizeTask);
        normalizeCollection(STORAGE_KEYS.links, normalizeLink);
    }

    writeString(STORAGE_KEYS.schemaVersion, String(DATA_SCHEMA_VERSION));
}
