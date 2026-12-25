import AsyncStorage from '@react-native-async-storage/async-storage';
import { StorageAccessFramework } from 'expo-file-system/legacy';
import { Alert } from 'react-native';
import { isMatchingFile } from '../utils/FileHelper.mjs';

const BACKUP_FILE_NAME = 'chireaders_backup.json';
const BACKUP_FOLDER_KEY = 'backup_folder_uri';

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const isValidBackupData = (value) => {
    if (!isPlainObject(value)) return false;

    const hasKnownKey = 'favorites' in value || 'readChapters' in value || 'settings' in value;
    if (!hasKnownKey) return false;

    return (!('favorites' in value) || Array.isArray(value.favorites)) &&
        (!('readChapters' in value) || isPlainObject(value.readChapters)) &&
        (!('settings' in value) || isPlainObject(value.settings));
};

/*
 * BackupService handles automatic backup to a user-selected folder using SAF.
 */
// Certains fournisseurs Android réécrivent le début du fichier sans le tronquer.
// Le remplissage doit couvrir les octets UTF-8, y compris les titres multilingues.
function byteLength(text) {
    let count = 0;
    for (const char of text) {
        const code = char.codePointAt(0);
        count += code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4;
    }
    return count;
}

async function writeVerified(uri, content, existing) {
    const previous = existing ? await StorageAccessFramework.readAsStringAsync(uri) : '';
    const padding = Math.max(0, byteLength(previous) - byteLength(content));
    await StorageAccessFramework.writeAsStringAsync(uri, content + ' '.repeat(padding));
    const saved = await StorageAccessFramework.readAsStringAsync(uri);
    if (saved.trimEnd() !== content.trimEnd()) throw new Error('Écriture incomplète');
}

// Les versions précédentes pouvaient laisser une fin de fichier obsolète.
// Accepter uniquement un premier objet complet, jamais un JSON tronqué.
export function parseBackup(text) {
    const input = text.trimStart();
    if (!input.startsWith('{')) return null;
    let depth = 0;
    let quoted = false;
    for (let i = 0; i < input.length; i++) {
        const char = input[i];
        if (quoted && char === '\\') { i++; continue; }
        if (char === '"') quoted = !quoted;
        if (quoted) continue;
        if (char === '{') depth++;
        if (char === '}') depth--;
        if (depth === 0) {
            try {
                const data = JSON.parse(input.slice(0, i + 1));
                return isValidBackupData(data) ? data : null;
            } catch {
                return null;
            }
        }
    }
    return null;
}

let backupQueue = Promise.resolve();
const BackupService = {

    /**
     * Request permission to access a folder.
     * Returns the URI of the selected folder or null if cancelled/failed.
     */
    async requestBackupFolder() {
        console.log("requestBackupFolder: starting");
        try {
            // Delay to avoid conflict with initial notification prompt
            await new Promise(resolve => setTimeout(resolve, 1000));

            console.log("requestBackupFolder: calling SAF");
            const permissions = await StorageAccessFramework.requestDirectoryPermissionsAsync();
            console.log("requestBackupFolder: SAF result:", JSON.stringify(permissions));

            if (permissions.granted) {
                const uri = permissions.directoryUri;
                await AsyncStorage.setItem(BACKUP_FOLDER_KEY, uri);
                console.log("Backup folder selected:", uri);
                return uri;
            } else {
                console.log("Directory permissions denied or cancelled");
            }
        } catch (error) {
            console.error("Error requesting backup folder:", error);
            Alert.alert("Debug Error", error.message);
        }
        return null;
    },

    /**
     * Get the currently configured backup folder URI.
     */
    async getBackupFolder() {
        return await AsyncStorage.getItem(BACKUP_FOLDER_KEY);
    },

    /**
     * Clear the backup folder setting (disable auto-backup).
     */
    async clearBackupFolder() {
        await AsyncStorage.removeItem(BACKUP_FOLDER_KEY);
    },

    /**
     * Save data to the backup file in the configured folder.
     * @param {Object} data - The full state object to save (favorites, readChapters, settings).
     */
    autoBackup(data) {
        backupQueue = backupQueue.then(() =>
            this.saveFile(BACKUP_FILE_NAME, JSON.stringify(data, null, 2))
        );
        return backupQueue;
    },

    async restoreFromBackup(folderUri = null) {
        try {
            await backupQueue;
            const uri = folderUri || await this.getBackupFolder();
            if (!uri) return null;
            const files = await StorageAccessFramework.readDirectoryAsync(uri);
            const file = files.find(item => isMatchingFile(item, BACKUP_FILE_NAME));
            if (!file) return null;
            return parseBackup(await StorageAccessFramework.readAsStringAsync(file));
        } catch (error) {
            console.error('Restore failed:', error);
            return null;
        }
    },

    /**
     * Save content to a specific file in the backup folder.
     * @param {string} filename - Name of the file.
     * @param {string} content - Content to save.
     */
    async saveFile(filename, content) {
        try {
            const folderUri = await this.getBackupFolder();
            if (!folderUri) return false;

            // Check if file exists
            const files = await StorageAccessFramework.readDirectoryAsync(folderUri);
            const existingFile = files.find(uri => isMatchingFile(uri, filename));

            if (existingFile) {
                await writeVerified(existingFile, content, true);
                console.log(`File ${filename} updated successfully.`);
            } else {
                const newFileUri = await StorageAccessFramework.createFileAsync(folderUri, filename, 'application/json');
                await writeVerified(newFileUri, content, false);
                console.log(`File ${filename} created successfully.`);
            }
            return true;
        } catch (error) {
            console.error(`Failed to save file ${filename}:`, error);
            return false;
        }
    },

    /**
     * Read content from a specific file in the backup folder.
     * @param {string} filename - Name of the file.
     * @returns {string|null} Content of the file or null if not found/error.
     */
    async readFile(filename) {
        try {
            const folderUri = await this.getBackupFolder();
            if (!folderUri) return null;

            const files = await StorageAccessFramework.readDirectoryAsync(folderUri);
            const fileUri = files.find(uri => isMatchingFile(uri, filename));

            if (fileUri) {
                return await StorageAccessFramework.readAsStringAsync(fileUri);
            }
            return null;
        } catch (error) {
            console.error(`Failed to read file ${filename}:`, error);
            return null;
        }
    },

    /**
     * Save library cache to file.
     * @param {Array} data - Library data to save.
     */
    async saveLibraryCache(data) {
        const content = JSON.stringify(data);
        return await this.saveFile('chireaders_library_cache.json', content);
    },

    /**
     * Load library cache from file.
     * @returns {Array|null} Library data or null.
     */
    async loadLibraryCache() {
        const content = await this.readFile('chireaders_library_cache.json');
        if (content) {
            try {
                const parsed = JSON.parse(content);
                if (Array.isArray(parsed)) {
                    return parsed;
                }
                console.error("[Security] Invalid library cache schema");
                return null;
            } catch (e) {
                console.error("Failed to parse library cache", e);
                return null;
            }
        }
        return null;
    }
};

export default BackupService;
