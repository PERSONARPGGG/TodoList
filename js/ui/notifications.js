/**
 * Notification delivery + permission badge.
 */
import { i18n } from '../i18n.js';
import { $ } from './dom.js';

let permissionRequest = null;
let dueVibrationTimer = null;

const DUE_VIBRATION_PATTERN = [900, 250, 900, 650];

function startDueVibration() {
    stopDueAlert(false);
    const pulse = () => navigator.vibrate?.(DUE_VIBRATION_PATTERN);
    pulse();
    dueVibrationTimer = setInterval(pulse, 2700);
}

/** Stop the repeating mobile due-alert feedback and close its persistent notification. */
export function stopDueAlert(closeNotification = true) {
    if (dueVibrationTimer !== null) {
        clearInterval(dueVibrationTimer);
        dueVibrationTimer = null;
    }
    navigator.vibrate?.(0);
    if (closeNotification) {
        const registrationPromise = navigator.serviceWorker?.getRegistration?.();
        registrationPromise?.then(registration =>
            registration?.getNotifications?.({ tag: 'chronos-alert' })
                .then(notifications => notifications.forEach(notification => notification.close()))
        ).catch(() => {});
    }
}

/**
 * Prefer the service-worker registration (required on Android Chrome, where `new Notification`
 * throws), even on the first visit before the SW controls the page.
 */
export function showNotification(title, options) {
    const opts = { icon: 'icon.svg', badge: 'icon.svg', ...options };
    const fallback = () => {
        try {
            new Notification(title, opts);
        } catch (e) {
            console.warn('Notification failed', e);
        }
    };
    if (!navigator.serviceWorker?.getRegistration) return fallback();
    navigator.serviceWorker.getRegistration()
        .then(reg => (reg ? reg.showNotification(title, opts) : fallback()))
        .catch(fallback);
}

function isStandaloneApp() {
    return window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
}

/** Report the browser capabilities used by local notifications. */
export async function getNotificationDiagnostics() {
    const supported = 'Notification' in window;
    const host = window.location?.hostname;
    const secure = window.isSecureContext ?? (window.location?.protocol === 'https:' || host === 'localhost' || host === '127.0.0.1');
    const serviceWorkerSupported = 'serviceWorker' in navigator;
    let serviceWorkerReady = false;

    if (serviceWorkerSupported && navigator.serviceWorker.getRegistration) {
        try {
            serviceWorkerReady = !!await navigator.serviceWorker.getRegistration();
        } catch (error) {
            console.warn('Notification diagnostics failed', error);
        }
    }

    return {
        supported,
        permission: supported ? Notification.permission : 'unsupported',
        secure,
        serviceWorkerSupported,
        serviceWorkerReady,
        installed: isStandaloneApp()
    };
}

export async function sendTestNotification() {
    if (!('Notification' in window) || Notification.permission !== 'granted') return false;
    showNotification(i18n.t('notifyTestTitle'), {
        body: i18n.t('notifyTestBody'),
        tag: 'chronos-notification-test'
    });
    return true;
}

/** Deliver a due alert (minutesLeft = null) or a heads-up alert. */
export function deliverAlert(title, minutesLeft = null) {
    const pre = minutesLeft !== null && minutesLeft !== undefined;
    if ('Notification' in window && Notification.permission === 'granted') {
        showNotification(i18n.t(pre ? 'preAlertTitle' : 'alertTitle'), {
            body: pre ? i18n.fn('preAlertBody', title, minutesLeft) : i18n.fn('alertBody', title),
            requireInteraction: !pre,
            vibrate: pre ? [80] : DUE_VIBRATION_PATTERN,
            tag: pre ? 'chronos-pre-alert' : 'chronos-alert'
        });
    }
    if (pre) navigator.vibrate?.([80]);
    else startDueVibration();
}

export function deliverBriefing(briefing) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const body = briefing.count === 0
        ? i18n.t('briefingEmpty')
        : i18n.fn('briefingBody', briefing.count, briefing.tasks.slice(0, 3).map(task => task.title).join(', '));
    showNotification(i18n.t('briefingTitle'), { body, tag: 'chronos-briefing' });
}

export function renderPushBadge() {
    const badge = $('notify-badge');
    if (!badge) return;

    if (!('Notification' in window)) {
        badge.textContent = i18n.t('pushNA');
        return;
    }
    const granted = Notification.permission === 'granted';
    badge.textContent = i18n.t(granted ? 'pushOn' : 'pushOff');
    badge.parentElement.classList.toggle('text-emerald-400', granted);
}

export function requestPermission(onUnsupported = null) {
    if (!('Notification' in window)) {
        if (onUnsupported) onUnsupported(i18n.t('notifyUnsupported'));
        else console.warn(i18n.t('notifyUnsupported'));
        return;
    }

    if (Notification.permission === 'granted') {
        renderPushBadge();
        return Promise.resolve('granted');
    }

    if (Notification.permission === 'denied') {
        renderPushBadge();
        if (onUnsupported) onUnsupported(i18n.t('notifyPermissionDenied'));
        return Promise.resolve('denied');
    }

    if (permissionRequest) return permissionRequest;

    permissionRequest = Notification.requestPermission().then(permission => {
        renderPushBadge();
        if (permission === 'granted') {
            showNotification(i18n.t('notifyEngagedTitle'), { body: i18n.t('notifyEngagedBody') });
        } else if (permission === 'denied' && onUnsupported) {
            onUnsupported(i18n.t('notifyPermissionDenied'));
        }
        return permission;
    }).catch(error => {
        console.warn('Notification permission request failed', error);
        return 'error';
    }).finally(() => {
        permissionRequest = null;
    });
    return permissionRequest;
}
