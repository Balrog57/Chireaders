import AsyncStorage from '@react-native-async-storage/async-storage';
import * as BackgroundFetch from 'expo-background-fetch';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import ChiReadsScraper from './ChiReadsScraper';

const TASK_NAME = 'CHECK_NEW_CHAPTERS';

const parseFavorites = (json) => {
    if (!json) return [];

    try {
        const parsed = JSON.parse(json);
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        console.error('[BackgroundFetch] Invalid favorites JSON:', error);
        return [];
    }
};

// Configure notification channel ONLY if not in Expo Go (SDK 53+ drops remote push support in dev)
if (Constants.appOwnership !== 'expo') {
    Notifications.setNotificationHandler({
        handleNotification: async () => ({
            shouldShowBanner: true,
            shouldShowList: true,
            shouldPlaySound: true,
            shouldSetBadge: true,
        }),
    });
}

// Garder le suivi de fond séparé des favoris modifiés par l'interface.
async function scanFavorite(fav) {
    const details = await ChiReadsScraper.getNovelDetails(fav.url);
    const chapters = details?.chapters;
    const latest = chapters?.[chapters.length - 1];
    if (!latest?.url) return false;

    const key = 'chapterCheck:' + fav.url;
    const stored = JSON.parse(await AsyncStorage.getItem(key) || 'null');
    const current = parseFavorites(await AsyncStorage.getItem('favorites'))
        .find(item => item.url === fav.url);
    if (!current || current.notificationsEnabled === false ||
        current.dateAdded !== fav.dateAdded ||
        current.latestKnownChapterUrl !== fav.latestKnownChapterUrl) return false;

    const baseline = current.latestKnownChapterUrl || null;
    const sameFavorite = stored && stored.dateAdded === current.dateAdded && stored.baseline === baseline;
    const previous = sameFavorite ? stored.url : baseline;
    if (previous === latest.url) return false;

    // Un premier relevé ou un chapitre retiré du site ne prouve pas une publication.
    const isNew = !!previous && chapters.some(chapter => chapter.url === previous);
    if (isNew) {
        await Notifications.scheduleNotificationAsync({
            content: {
                title: 'Nouveau chapitre : ' + current.title,
                body: 'Le chapitre "' + latest.title + '" est disponible !',
                data: { url: current.url, title: current.title },
            },
            trigger: null,
        });
    }
    await AsyncStorage.setItem(key, JSON.stringify({
        dateAdded: current.dateAdded, baseline, url: latest.url,
    }));
    return isNew;
}

async function checkChapters() {
    const result = BackgroundFetch.BackgroundFetchResult;
    try {
        const favorites = parseFavorites(await AsyncStorage.getItem('favorites'));
        const pending = new Map();
        for (const fav of favorites) {
            if (fav?.url && fav.notificationsEnabled !== false) pending.set(fav.url, fav);
        }
        if (!pending.size || !(await Notifications.getPermissionsAsync()).granted) return result.NoData;
        let sent = false;
        const queue = [...pending.values()];
        // Limiter les téléchargements simultanés sur les grandes bibliothèques.
        const worker = async () => {
            while (queue.length) {
                const fav = queue.shift();
                try {
                    if (await scanFavorite(fav)) sent = true;
                } catch (error) {
                    console.error('[BackgroundFetch] Error checking', fav.title, error);
                }
            }
        };
        await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));
        return sent ? result.NewData : result.NoData;
    } catch (error) {
        console.error('[BackgroundFetch] Task failed:', error);
        return result.Failed;
    }
}

let activeScan;
TaskManager.defineTask(TASK_NAME, () => {
    if (!activeScan) activeScan = checkChapters().finally(() => { activeScan = null; });
    return activeScan;
});

/**
 * Register the background fetch task
 */
export async function registerBackgroundFetchAsync() {
    try {
        const isRegistered = await TaskManager.isTaskRegisteredAsync(TASK_NAME);
        if (!isRegistered) {
            await BackgroundFetch.registerTaskAsync(TASK_NAME, {
                minimumInterval: 3600, // Une heure, selon la planification Android
                stopOnTerminate: false, // Android only
                startOnBoot: true, // Android only
            });
            console.log('[BackgroundFetch] Task registered');
        } else {
            console.log('[BackgroundFetch] Task already registered');
        }
    } catch (err) {
        console.log('[BackgroundFetch] Register failed:', err);
    }
}

/**
 * Unregister (if needed)
 */
export async function unregisterBackgroundFetchAsync() {
    try {
        await BackgroundFetch.unregisterTaskAsync(TASK_NAME);
        console.log('[BackgroundFetch] Task unregistered');
    } catch (err) {
        console.log('[BackgroundFetch] Unregister failed:', err);
    }
}
