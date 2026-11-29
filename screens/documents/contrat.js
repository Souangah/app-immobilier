import React, { useContext } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Linking } from "react-native";
import { Ionicons } from '@expo/vector-icons';
import { GlobalContext } from "../../config/globaluser";

const BLEU = '#275edd';
const BLEU_FONCE = '#1b43a8';

// Mes documents : consultation / téléchargement
const DOCUMENTS = [
    { route: 'BailPDF',    icon: 'document-text', color: BLEU,      bg: '#EFF6FF', title: 'Mon bail',       sub: 'Contrat + annexes', badge: 'PDF' },
    { route: 'EtatLieux',  icon: 'camera',        color: '#8B5CF6', bg: '#F5F3FF', title: 'État des lieux', sub: 'Entrée / Sortie',   badge: 'Photos' },
];

// Mes démarches : actions à effectuer
const DEMARCHES = [
    { route: 'Preavis',        icon: 'exit',     color: '#EF4444', bg: '#FEF2F2', title: 'Signaler un départ',       sub: 'Déposer mon préavis en ligne',  badge: 'Préavis' },
    { route: 'RechercheBiens', icon: 'search',   color: '#F59E0B', bg: '#FFFBEB', title: 'Recherche de biens',        sub: 'Locaux vacants et pré-vacants', badge: '12 dispo', link: 'https://groupesidney.com/immobilier/accueil' },
];

export default function Contrat({ navigation }) {
    const { user } = useContext(GlobalContext);

    const handleDemarche = (d) => {
        // Si la démarche a un lien externe, on ouvre le lien
        if (d.link) {
            Linking.openURL(d.link);
            return;
        }
        // Sinon, navigation interne
        navigation.navigate(d.route);
    };

    return (
        <View style={styles.container}>
            {/* Le header (salutation + logement) est fourni par la barre d'onglets */}
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

                {/* ===== 1. RÉSUMÉ DU CONTRAT ===== */}
                <View style={styles.summary}>
                    {/* Formes décoratives */}
                    <View style={styles.cercleGrand} />
                    <View style={styles.cercleMoyen} />

                    <View style={styles.summaryIcon}>
                        <Ionicons name="shield-checkmark" size={24} color="white" />
                    </View>
                    <View
                        style={{
                            flex: 1
                        }}
                    >
                        <Text style={styles.summaryTitle}>Mon contrat</Text>
                        <Text style={styles.summarySub}>{user?.matricule ? `Réf. ${user.matricule}` : 'Contrat de location'}</Text>
                    </View>
                    <View style={styles.activeBadge}>
                        <View style={styles.activeDot} />
                        <Text style={styles.activeText}>Actif</Text>
                    </View>
                </View>

                {/* ===== 2. MES DOCUMENTS (grille 2 colonnes) ===== */}
                <View style={styles.sectionHead}>
                    <View style={styles.sectionBar} />
                    <Text style={styles.sectionTitle}>Mes documents</Text>
                </View>
                <View style={styles.grid}>
                    {DOCUMENTS.map(d => (
                        <TouchableOpacity key={d.route} style={styles.tile} activeOpacity={0.8} onPress={() => navigation.navigate(d.route)}>
                            <View style={styles.tileTop}>
                                <View
                                    style={[
                                        styles.iconBox,
                                        {
                                            backgroundColor: d.bg
                                        }
                                    ]}
                                >
                                    <Ionicons name={d.icon} size={24} color={d.color} />
                                </View>
                                <View
                                    style={[
                                        styles.badge,
                                        {
                                            backgroundColor: d.bg
                                        }
                                    ]}
                                >
                                    <Text
                                        style={[
                                            styles.badgeText,
                                            {
                                                color: d.color
                                            }
                                        ]}
                                    >
                                        {d.badge}
                                    </Text>
                                </View>
                            </View>
                            <Text style={styles.tileTitle}>{d.title}</Text>
                            <Text style={styles.tileSub}>{d.sub}</Text>
                            <View style={styles.tileFoot}>
                                <Text
                                    style={[
                                        styles.tileLink,
                                        {
                                            color: d.color
                                        }
                                    ]}
                                >
                                    Consulter
                                </Text>
                                <View
                                    style={[
                                        styles.tileArrow,
                                        {
                                            backgroundColor: d.bg
                                        }
                                    ]}
                                >
                                    <Ionicons name="arrow-forward" size={13} color={d.color} />
                                </View>
                            </View>
                        </TouchableOpacity>
                    ))}
                </View>

                {/* ===== 3. MES DÉMARCHES (liste) ===== */}
                <View style={styles.sectionHead}>
                    <View style={styles.sectionBar} />
                    <Text style={styles.sectionTitle}>Mes démarches</Text>
                </View>
                <View style={styles.list}>
                    {DEMARCHES.map((d, i) => (
                        <TouchableOpacity
                            key={d.route}
                            style={[
                                styles.row,
                                i < DEMARCHES.length - 1 && styles.rowBorder
                            ]}
                            activeOpacity={0.7}
                            onPress={() => handleDemarche(d)}
                        >
                            <View
                                style={[
                                    styles.iconBoxSm,
                                    {
                                        backgroundColor: d.bg
                                    }
                                ]}
                            >
                                <Ionicons name={d.icon} size={20} color={d.color} />
                            </View>
                            <View
                                style={{
                                    flex: 1,
                                    marginLeft: 12
                                }}
                            >
                                <Text style={styles.rowTitle}>{d.title}</Text>
                                <Text style={styles.rowSub}>{d.sub}</Text>
                            </View>
                            <View
                                style={[
                                    styles.badge,
                                    {
                                        backgroundColor: d.bg,
                                        marginRight: 8
                                    }
                                ]}
                            >
                                <Text
                                    style={[
                                        styles.badgeText,
                                        {
                                            color: d.color
                                        }
                                    ]}
                                >
                                    {d.badge}
                                </Text>
                            </View>
                            <View style={styles.chevron}>
                                <Ionicons name="chevron-forward" size={15} color="#64748B" />
                            </View>
                        </TouchableOpacity>
                    ))}
                </View>

                {/* ===== 4. NOTE ===== */}
                <View style={styles.info}>
                    <View style={styles.infoRail} />
                    <Ionicons name="information-circle" size={18} color={BLEU} />
                    <Text style={styles.infoText}>Tous vos documents sont disponibles 24h/24. Pour tout départ, un préavis de 3 mois est requis.</Text>
                </View>
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({

    container: {
        flex: 1,
        backgroundColor: '#F4F7FB'
    },

    content: {
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 30
    },

    /* Résumé */
    summary: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        backgroundColor: BLEU,
        borderRadius: 22,
        padding: 16,
        overflow: 'hidden',
        elevation: 4,
        shadowColor: BLEU,
        shadowOffset: {
            width: 0,
            height: 6
        },
        shadowOpacity: 0.25,
        shadowRadius: 12
    },

    cercleGrand: {
        position: 'absolute',
        right: -30,
        top: -50,
        width: 130,
        height: 130,
        borderRadius: 65,
        backgroundColor: BLEU_FONCE,
        opacity: 0.55
    },

    cercleMoyen: {
        position: 'absolute',
        right: 50,
        bottom: -45,
        width: 90,
        height: 90,
        borderRadius: 45,
        backgroundColor: 'rgba(255,255,255,0.1)'
    },

    summaryIcon: {
        width: 46,
        height: 46,
        borderRadius: 15,
        backgroundColor: 'rgba(255,255,255,0.2)',
        justifyContent: 'center',
        alignItems: 'center'
    },

    summaryTitle: {
        fontSize: 16,
        fontWeight: '900',
        color: 'white'
    },

    summarySub: {
        fontSize: 11.5,
        color: 'rgba(255,255,255,0.8)',
        marginTop: 3,
        fontWeight: '600'
    },

    activeBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: 'white',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 12
    },

    activeDot: {
        width: 7,
        height: 7,
        borderRadius: 4,
        backgroundColor: '#22C55E'
    },

    activeText: {
        fontSize: 10.5,
        fontWeight: '800',
        color: '#16A34A'
    },

    /* Titres de section */
    sectionHead: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginTop: 24,
        marginBottom: 10
    },

    sectionBar: {
        width: 4,
        height: 16,
        borderRadius: 2,
        backgroundColor: BLEU
    },

    sectionTitle: {
        fontSize: 15,
        fontWeight: '900',
        color: '#0F172A'
    },

    /* Grille documents */
    grid: {
        flexDirection: 'row',
        gap: 12
    },

    tile: {
        flex: 1,
        backgroundColor: 'white',
        borderRadius: 20,
        padding: 14,
        borderWidth: 1,
        borderColor: '#EAF0F7',
        elevation: 2,
        shadowColor: '#0F172A',
        shadowOffset: {
            width: 0,
            height: 3
        },
        shadowOpacity: 0.06,
        shadowRadius: 8
    },

    tileTop: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start'
    },

    iconBox: {
        width: 48,
        height: 48,
        borderRadius: 15,
        justifyContent: 'center',
        alignItems: 'center'
    },

    tileTitle: {
        fontSize: 14,
        fontWeight: '900',
        color: '#0F172A',
        marginTop: 14
    },

    tileSub: {
        fontSize: 11,
        color: '#64748B',
        marginTop: 3
    },

    tileFoot: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 14,
        paddingTop: 10,
        borderTopWidth: 1,
        borderTopColor: '#F1F5F9'
    },

    tileLink: {
        fontSize: 11.5,
        fontWeight: '800'
    },

    tileArrow: {
        width: 24,
        height: 24,
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center'
    },

    /* Liste démarches */
    list: {
        backgroundColor: 'white',
        borderRadius: 20,
        borderWidth: 1,
        borderColor: '#EAF0F7',
        elevation: 2,
        shadowColor: '#0F172A',
        shadowOffset: {
            width: 0,
            height: 3
        },
        shadowOpacity: 0.06,
        shadowRadius: 8,
        overflow: 'hidden'
    },

    row: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 14
    },

    rowBorder: {
        borderBottomWidth: 1,
        borderBottomColor: '#F1F5F9'
    },

    iconBoxSm: {
        width: 42,
        height: 42,
        borderRadius: 13,
        justifyContent: 'center',
        alignItems: 'center'
    },

    rowTitle: {
        fontSize: 13,
        fontWeight: '800',
        color: '#0F172A'
    },

    rowSub: {
        fontSize: 11,
        color: '#64748B',
        marginTop: 2
    },

    chevron: {
        width: 26,
        height: 26,
        borderRadius: 13,
        backgroundColor: '#F1F5F9',
        justifyContent: 'center',
        alignItems: 'center'
    },

    badge: {
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 9
    },

    badgeText: {
        fontSize: 9.5,
        fontWeight: '800'
    },

    /* Note */
    info: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: 'white',
        borderRadius: 14,
        borderWidth: 1,
        borderColor: '#DCE7FB',
        paddingVertical: 12,
        paddingHorizontal: 14,
        marginTop: 22,
        overflow: 'hidden'
    },

    infoRail: {
        position: 'absolute',
        left: 0,
        top: 0,
        bottom: 0,
        width: 4,
        backgroundColor: BLEU
    },

    infoText: {
        flex: 1,
        fontSize: 11,
        color: '#475569',
        lineHeight: 16
    }

});