import { Ionicons } from '@expo/vector-icons';
import React, { useContext, useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import packageJson from '../../package.json';
import { StorageContext } from '../context/StorageContext';
import { useTheme } from '../context/ThemeContext';
import BackupService from '../services/BackupService';
import UpdateService from '../services/UpdateService';

const SettingsScreen = ({ navigation }) => {
    const { theme, isDarkMode, toggleTheme } = useTheme();
    const { settings, updateSettings, reloadData } = useContext(StorageContext);

    // Backup State
    const [backupFolder, setBackupFolder] = useState(null);
    const [isRestoring, setIsRestoring] = useState(false);

    // Update State
    const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);

    useEffect(() => {
        checkBackupStatus();
    }, []);

    const handleCheckUpdate = async () => {
        setIsCheckingUpdate(true);
        try {
            const updateInfo = await UpdateService.checkForUpdates();
            if (updateInfo.hasUpdate) {
                Alert.alert(
                    "Mise à jour disponible",
                    `Une nouvelle version (${updateInfo.latestVersion}) est disponible sur GitHub.\n\n${updateInfo.body || ""}`,
                    [
                        { text: "Plus tard", style: "cancel" },
                        { text: "Télécharger", onPress: () => UpdateService.openDownloadPage(updateInfo.downloadUrl) }
                    ]
                );
            } else {
                Alert.alert("À jour", "Vous utilisez déjà la dernière version.");
            }
        } catch (e) {
            Alert.alert("Erreur", "Impossible de vérifier les mises à jour.");
        } finally {
            setIsCheckingUpdate(false);
        }
    };

    const checkBackupStatus = async () => {
        const folder = await BackupService.getBackupFolder();
        setBackupFolder(folder);
    };

    const handleConfigureBackup = async () => {
        console.log("handleConfigureBackup: Button clicked");
        try {
            if (!BackupService) {
                Alert.alert("Erreur", "Le service de sauvegarde n'est pas chargé.");
                return;
            }
            const uri = await BackupService.requestBackupFolder();
            if (uri) {
                setBackupFolder(uri);

                // Check if a backup exists in this folder to offer immediate restore
                const existingData = await BackupService.restoreFromBackup(uri);
                if (existingData) {
                    Alert.alert(
                        "Sauvegarde trouvée",
                        "Une sauvegarde existante a été trouvée dans ce dossier. Voulez-vous restaurer vos données maintenant ?",
                        [
                            { text: "Plus tard", style: "cancel" },
                            {
                                text: "Restaurer",
                                onPress: async () => {
                                    setIsRestoring(true);
                                    try {
                                        await reloadData(existingData);
                                        Alert.alert("Succès", "Données restaurées !");
                                    } catch (err) {
                                        Alert.alert("Erreur", "Échec de la restauration.");
                                    } finally {
                                        setIsRestoring(false);
                                    }
                                }
                            }
                        ]
                    );
                } else {
                    Alert.alert("Succès", "Dossier de sauvegarde configuré. Vos données seront sauvegardées automatiquement.");
                }
            } else {
                Alert.alert("Information", "Aucun dossier n'a été sélectionné.");
            }
        } catch (e) {
            console.error("SettingsScreen: Backup config error", e);
            Alert.alert("Erreur", "Impossible de configurer le dossier.");
        }
    };

    const handleDisableBackup = async () => {
        await BackupService.clearBackupFolder();
        setBackupFolder(null);
    };

    const handleRestore = async () => {
        if (!backupFolder) {
            Alert.alert("Info", "Veuillez d'abord configurer un dossier.");
            return;
        }

        Alert.alert(
            "Restaurer les données",
            "Cela écrasera vos données actuelles avec celles de la dernière sauvegarde. Êtes-vous sûr ?",
            [
                { text: "Annuler", style: "cancel" },
                {
                    text: "Restaurer",
                    style: "destructive",
                    onPress: async () => {
                        setIsRestoring(true);
                        try {
                            const data = await BackupService.restoreFromBackup(backupFolder);
                            if (data) {
                                await reloadData(data); // We need to implement reloadData in Context
                                Alert.alert("Succès", "Données restaurées avec succès !");
                            } else {
                                Alert.alert("Erreur", "Sauvegarde introuvable, illisible ou incomplète. Les données actuelles sont conservées.");
                            }
                        } catch (e) {
                            console.error(e);
                            Alert.alert("Erreur", "La restauration a échoué.");
                        } finally {
                            setIsRestoring(false);
                        }
                    }
                }
            ]
        );
    };

    // Helper Styles
    const containerStyle = [styles.container, { backgroundColor: theme.background }];
    const headerStyle = [styles.header, { backgroundColor: theme.card, borderBottomColor: theme.border }];
    const textStyle = { color: theme.text };
    const sectionTitleStyle = [styles.sectionTitle, { color: theme.tint }];
    const itemStyle = [styles.item, { backgroundColor: theme.card, borderColor: theme.border }];

    return (
        <SafeAreaView style={containerStyle}>
            <View style={headerStyle}>
                <TouchableOpacity 
                    onPress={() => navigation.goBack()} 
                    style={styles.backButton}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityLabel="Retour"
                    accessibilityRole="button"
                    accessibilityHint="Retourne à l'écran précédent"
                >
                    <Ionicons name="arrow-back" size={24} color={theme.text} />
                </TouchableOpacity>
                <Text style={[styles.headerTitle, textStyle]}>Paramètres</Text>
            </View>

            <ScrollView contentContainerStyle={styles.content}>



                {/* Section Mise à jour */}
                <Text style={sectionTitleStyle}>Mise à jour</Text>
                <View style={itemStyle}>
                    <View style={styles.itemRow}>
                        <View style={styles.itemInfo}>
                            <Text style={[styles.itemTitle, textStyle]}>Version du logiciel</Text>
                            <Text style={[styles.itemSubtitle, { color: theme.textSecondary }]}>
                                Version actuelle: {packageJson.version}
                            </Text>
                        </View>
                        <TouchableOpacity
                            style={[styles.button, { backgroundColor: theme.tint }]}
                            onPress={handleCheckUpdate}
                            disabled={isCheckingUpdate}
                            accessibilityRole="button"
                            accessibilityLabel={isCheckingUpdate ? "Verification des mises a jour en cours" : "Verifier les mises a jour"}
                            accessibilityHint="Recherche une nouvelle version sur GitHub"
                            accessibilityState={{ disabled: isCheckingUpdate }}
                        >
                            {isCheckingUpdate ? (
                                <ActivityIndicator color="#fff" size="small" />
                            ) : (
                                <Text style={styles.buttonText}>Vérifier</Text>
                            )}
                        </TouchableOpacity>
                    </View>
                </View>

                {/* Section Backup */}
                <Text style={sectionTitleStyle}>Sauvegarde & Synchronisation</Text>

                <View style={[itemStyle, { flexDirection: 'column', alignItems: 'flex-start' }]}>
                    <Text style={[styles.itemTitle, textStyle, { marginBottom: 10 }]}>Sauvegarde Automatique</Text>

                    {backupFolder ? (
                        <>
                            <Text style={[styles.itemSubtitle, { color: 'green', marginBottom: 10 }]}>
                                ✅ Activé
                            </Text>
                            <Text style={[styles.pathText, { color: theme.textSecondary }]} numberOfLines={1} ellipsizeMode="middle">
                                {decodeURIComponent(backupFolder)}
                            </Text>

                            <View style={styles.buttonRow}>
                                <TouchableOpacity
                                    style={[styles.button, { backgroundColor: '#e91e63' }]}
                                    onPress={handleDisableBackup}
                                    accessibilityRole="button"
                                    accessibilityLabel="Desactiver la sauvegarde automatique"
                                    accessibilityHint="Supprime le dossier de sauvegarde configure"
                                >
                                    <Text style={styles.buttonText}>Désactiver</Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={[styles.button, { backgroundColor: theme.tint }]}
                                    onPress={handleRestore}
                                    disabled={isRestoring}
                                    accessibilityRole="button"
                                    accessibilityLabel={isRestoring ? "Restauration en cours" : "Forcer la restauration de la sauvegarde"}
                                    accessibilityHint="Restaure les donnees depuis le dossier de sauvegarde configure"
                                    accessibilityState={{ disabled: isRestoring }}
                                >
                                    {isRestoring ? (
                                        <ActivityIndicator color="#fff" size="small" />
                                    ) : (
                                        <Text style={styles.buttonText}>Forcer Restauration</Text>
                                    )}
                                </TouchableOpacity>
                            </View>
                        </>
                    ) : (
                        <>
                            <Text style={[styles.itemSubtitle, { color: theme.textSecondary, marginBottom: 15 }]}>
                                Configurez un dossier pour sauvegarder automatiquement vos favoris et votre progression.
                            </Text>
                            <TouchableOpacity
                                style={[styles.button, { backgroundColor: theme.tint, alignSelf: 'stretch' }]}
                                onPress={handleConfigureBackup}
                                accessibilityRole="button"
                                accessibilityLabel="Choisir un dossier de sauvegarde"
                                accessibilityHint="Ouvre le selecteur de dossier pour configurer la sauvegarde automatique"
                            >
                                <Text style={styles.buttonText}>Choisir un dossier de sauvegarde</Text>
                            </TouchableOpacity>
                        </>
                    )}
                </View>

                <Text style={[styles.version, { color: theme.textSecondary }]}>
                    Version {packageJson.version}
                </Text>

            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    header: {
        height: 60,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 15,
        borderBottomWidth: 1,
    },
    backButton: {
        marginRight: 15,
    },
    headerTitle: {
        fontSize: 20,
        fontWeight: 'bold',
    },
    content: {
        padding: 20,
    },
    sectionTitle: {
        fontSize: 14,
        fontWeight: 'bold',
        marginBottom: 10,
        marginTop: 10,
        textTransform: 'uppercase',
        letterSpacing: 1,
    },
    item: {
        borderRadius: 10,
        padding: 15,
        marginBottom: 20,
        borderWidth: 1,
    },
    itemRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    itemInfo: {
        flex: 1,
    },
    itemTitle: {
        fontSize: 16,
        fontWeight: '600',
    },
    itemSubtitle: {
        fontSize: 12,
        marginTop: 2,
    },
    pathText: {
        fontSize: 10,
        marginBottom: 15,
        fontStyle: 'italic',
        width: '100%',
    },
    buttonRow: {
        flexDirection: 'row',
        gap: 10,
        marginTop: 5,
    },
    button: {
        paddingVertical: 10,
        paddingHorizontal: 15,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    buttonText: {
        color: '#fff',
        fontWeight: 'bold',
        fontSize: 14,
    },
    version: {
        textAlign: 'center',
        marginTop: 30,
        fontSize: 12,
    }
});

export default SettingsScreen;
