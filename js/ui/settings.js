/** Settings screen: notification preferences, daily briefing and local backup tools. */
import { i18n } from '../i18n.js';
import { isValidBriefingTime } from '../core/briefing.js';
import { $, setText } from './dom.js';
import { getNotificationDiagnostics, requestPermission, sendTestNotification } from './notifications.js';
import { APP_VERSION } from '../config.js';

export class SettingsView {
    constructor(ui) {
        this.ui = ui;
    }

    get store() { return this.ui.store; }

    bind() {
        $('btn-save-settings')?.addEventListener('click', () => this.save());
        $('btn-settings-notify')?.addEventListener('click', async () => {
            await requestPermission(message => this.ui.showAlert(message));
            this.renderNotificationDiagnostics();
        });
        $('btn-test-notify')?.addEventListener('click', async () => {
            const sent = await sendTestNotification();
            if (!sent) this.ui.showAlert(i18n.t('notifyTestUnavailable'));
        });

        $('btn-export-json')?.addEventListener('click', () => {
            const blob = new Blob([this.store.exportAllData()], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `chronos_backup_${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        });

        $('btn-export-ics')?.addEventListener('click', () => {
            const blob = new Blob([this.store.exportICS()], { type: 'text/calendar;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `chronos_calendar_${new Date().toISOString().slice(0, 10)}.ics`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            this.ui.playSlashEffect(i18n.t('fxCalendarExported'));
        });

        const icsInput = $('file-import-ics');
        $('btn-import-ics-trigger')?.addEventListener('click', () => icsInput?.click());
        icsInput?.addEventListener('change', event => {
            const file = event.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = e => {
                const added = this.store.importICS(e.target.result);
                if (added === 0) {
                    this.ui.showAlert(i18n.t('icsImportInvalid'));
                    return;
                }
                this.ui.alerts.reset();
                this.ui.renderAll();
                this.ui.playSlashEffect(i18n.fn('fxCalendarImported', added));
            };
            reader.readAsText(file);
            icsInput.value = '';
        });

        const fileInput = $('file-import-json');
        $('btn-import-json-trigger')?.addEventListener('click', () => fileInput?.click());
        fileInput?.addEventListener('change', event => {
            const file = event.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = e => {
                if (!this.store.importData(e.target.result)) {
                    this.ui.showAlert(i18n.t('importInvalid'));
                    return;
                }
                this.ui.alerts.reset();
                this.ui.renderAll();
                this.ui.playSlashEffect(i18n.t('fxRestored'));
            };
            reader.readAsText(file);
            fileInput.value = '';
        });
    }

    render() {
        const settings = this.store.getSettings();
        const enabled = $('input-daily-briefing');
        const time = $('input-briefing-time');
        const lead = $('input-notify-before');
        if (enabled) enabled.checked = !!settings.dailyBriefingEnabled;
        if (time) time.value = settings.dailyBriefingTime || '08:00';
        if (lead) lead.value = String(settings.notifyBeforeMinutes ?? 10);
        setText('settings-version', `v${APP_VERSION}`);
        this.renderNotificationDiagnostics();
    }

    async renderNotificationDiagnostics() {
        const output = $('notification-diagnostics');
        if (!output) return;
        const status = await getNotificationDiagnostics();
        const parts = [];
        if (!status.supported) parts.push(i18n.t('notifyDiagnosticUnsupported'));
        else if (status.permission === 'granted') parts.push(i18n.t('notifyDiagnosticPermission'));
        else if (status.permission === 'denied') parts.push(i18n.t('notifyDiagnosticBlocked'));
        else parts.push(i18n.t('notifyDiagnosticPermissionNeeded'));
        parts.push(status.secure ? i18n.t('notifyDiagnosticSecure') : i18n.t('notifyDiagnosticInsecure'));
        parts.push(status.serviceWorkerReady ? i18n.t('notifyDiagnosticWorkerReady') : i18n.t('notifyDiagnosticWorkerPending'));
        if (status.installed) parts.push(i18n.t('notifyDiagnosticInstalled'));
        output.textContent = parts.join(' · ');
    }

    save() {
        const time = $('input-briefing-time')?.value || '08:00';
        const lead = Number($('input-notify-before')?.value);
        if (!isValidBriefingTime(time) || !Number.isFinite(lead) || lead < 0 || lead > 1440) {
            this.ui.showAlert(i18n.t('settingsInvalid'));
            return false;
        }
        this.store.saveSettings({
            dailyBriefingEnabled: !!$('input-daily-briefing')?.checked,
            dailyBriefingTime: time,
            notifyBeforeMinutes: Math.floor(lead)
        });
        this.ui.playSlashEffect(i18n.t('settingsSaved'));
        return true;
    }
}
